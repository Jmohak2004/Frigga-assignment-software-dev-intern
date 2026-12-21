import net from 'node:net';
import tls from 'node:tls';
import request from 'supertest';
import { generate } from 'selfsigned';
import { afterEach, describe, expect, it } from 'vitest';
import { readCertificate } from '../src/certificates/certificate.service.js';
import { isPublicAddress } from '../src/certificates/publicAddress.js';
import { signedInAgent, testApp, useDatabase } from './helpers.js';

const servers = [];
afterEach(() => servers.splice(0).forEach((server) => server.close()));

async function listen(server) {
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    resolve: async () => ['127.0.0.1'],
    isAllowed: () => true,
  };
}

async function tlsServer(notAfterDate, issuer = [{ name: 'organizationName', value: 'Test CA' }]) {
  const pems = await generate([{ name: 'commonName', value: 'shop.example.com' }, ...issuer], {
    notBeforeDate: new Date('2020-01-01'),
    notAfterDate,
    keySize: 2048,
  });
  const server = tls.createServer({ key: pems.private, cert: pems.cert });
  server.on('tlsClientError', () => {});
  return listen(server);
}

describe('isPublicAddress', () => {
  it.each(['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700::1111'])('allows %s', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::',
    '::ffff:10.0.0.1',
    'fd00::1',
    'fe80::1',
    '64:ff9b::a00:1',
    '2002:7f00:1::',
    'localhost',
  ])('blocks %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
});

describe('readCertificate', () => {
  it('reads the expiry date and issuer, and reports an untrusted chain', async () => {
    const network = await tlsServer(new Date('2031-05-06T12:00:00Z'));
    expect(await readCertificate('shop.example.com', network)).toEqual({
      hostname: 'shop.example.com',
      expiresOn: '2031-05-06',
      issuer: 'Test CA',
      trusted: false,
      trustError: 'DEPTH_ZERO_SELF_SIGNED_CERT',
    });
  });

  it('still reads a certificate that has expired', async () => {
    const network = await tlsServer(new Date('2021-01-01T00:00:00Z'));
    const result = await readCertificate('shop.example.com', network);
    expect(result).toMatchObject({ expiresOn: '2021-01-01', trusted: false });
  });

  it('lists every organisation named in the issuer', async () => {
    const network = await tlsServer(new Date('2031-01-01'), [
      { name: 'organizationName', value: 'Test CA' },
      { name: 'organizationName', value: 'Second Org' },
    ]);
    const result = await readCertificate('shop.example.com', network);
    expect(result.issuer).toBe('Test CA, Second Org');
  });

  it('tries the next address when the first cannot be reached', async () => {
    const network = await tlsServer(new Date('2031-01-01'));
    const resolve = async () => ['::1', '127.0.0.1'];
    const result = await readCertificate('shop.example.com', { ...network, resolve });
    expect(result.expiresOn).toBe('2031-01-01');
  });

  it('gives up on a DNS server that never answers', async () => {
    const resolve = () => new Promise(() => {});
    const started = Date.now();
    await expect(
      readCertificate('slow.example.com', { resolve, timeoutMs: 100 }),
    ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/in time/) });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('only says a name does not exist when DNS said so', async () => {
    const failWith = (code) => async () => {
      throw Object.assign(new Error(code), { code });
    };
    await expect(
      readCertificate('gone.example.com', { resolve: failWith('ENOTFOUND') }),
    ).rejects.toThrow('could not be found in DNS');
    await expect(
      readCertificate('flaky.example.com', { resolve: failWith('EAI_AGAIN') }),
    ).rejects.toThrow('Try again in a moment');
  });

  it('refuses a name if any of its addresses is private', async () => {
    const resolve = async () => ['8.8.8.8', '169.254.169.254'];
    await expect(readCertificate('sneaky.example.com', { resolve })).rejects.toMatchObject({
      status: 400,
      fields: { hostname: expect.any(String) },
    });
  });

  it('explains DNS failures, refused connections and silent servers', async () => {
    const resolve = async () => {
      throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
    };
    await expect(readCertificate('gone.example.com', { resolve })).rejects.toThrow(/DNS/);

    const closed = await listen(net.createServer());
    await new Promise((done) => servers.pop().close(done));
    await expect(readCertificate('down.example.com', closed)).rejects.toThrow(/TLS connection/);

    const silent = await listen(net.createServer(() => {}));
    await expect(
      readCertificate('slow.example.com', { ...silent, timeoutMs: 100 }),
    ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/in time/) });
  });
});

describe('POST /api/certificates/lookups', () => {
  useDatabase();
  const certificate = { hostname: 'example.com', expiresOn: '2030-01-01' };
  const certificateReader = async () => certificate;
  const path = '/api/certificates/lookups';

  it('returns the certificate to signed-in users only', async () => {
    const app = testApp({ certificateReader });
    await request(app).post(path).send({ hostname: 'example.com' }).expect(401);
    const agent = await signedInAgent(app);
    await agent.post(path).send({ hostname: 'Example.com ' }).expect(200, { certificate });
  });

  it('never attempts a lookup for IP addresses, ports or URLs', async () => {
    const agent = await signedInAgent(testApp({ certificateReader }));
    for (const hostname of ['127.0.0.1', 'example.com:22', 'https://example.com', 'localhost']) {
      await agent.post(path).send({ hostname }).expect(400);
    }
  });

  it('limits lookups per user', async () => {
    const limits = { authPerQuarterHour: 100, lookupsPerQuarterHour: 1 };
    const app = testApp({ certificateReader, limits });
    const asha = await signedInAgent(app);
    const ben = await signedInAgent(app, 'ben@example.com');
    await asha.post(path).send({ hostname: 'example.com' }).expect(200);
    await asha.post(path).send({ hostname: 'example.com' }).expect(429);
    await ben.post(path).send({ hostname: 'example.com' }).expect(200);
  });
});
