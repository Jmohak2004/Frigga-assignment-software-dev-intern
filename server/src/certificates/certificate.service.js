import { lookup } from 'node:dns/promises';
import tls from 'node:tls';
import { toIsoDate } from '../lib/dates.js';
import { badRequest, HttpError } from '../lib/httpError.js';
import { isPublicAddress } from './publicAddress.js';

const TIMEOUT_MS = 5000;

const lookupFailed = (message) => new HttpError(502, 'CERTIFICATE_LOOKUP_FAILED', message);

/**
 * Reads the certificate a public host is serving right now.
 *
 * The hostname comes from a user, so this is a request-forgery risk. Three things contain it:
 * every address the name resolves to must be public, the connection goes to the address that was
 * checked (a second DNS answer cannot redirect it), and the port is always 443.
 *
 * @param {string} hostname
 * @param {object} [network] Replaced in tests, which run a TLS server on localhost.
 */
export async function readCertificate(hostname, network = {}) {
  const { resolve = resolveAll, isAllowed = isPublicAddress, port = 443 } = network;
  const timeoutMs = network.timeoutMs ?? TIMEOUT_MS;

  const addresses = await resolve(hostname).catch(() => {
    throw lookupFailed(`${hostname} could not be found in DNS.`);
  });
  if (addresses.length === 0 || !addresses.every(isAllowed)) {
    throw badRequest('Some fields need attention.', {
      hostname: 'Only hosts on the public internet can be checked.',
    });
  }

  const { certificate, trustError } = await handshake({
    address: addresses[0],
    hostname,
    port,
    timeoutMs,
  });
  return {
    hostname,
    expiresOn: toIsoDate(new Date(certificate.valid_to)),
    issuer: certificate.issuer?.O ?? certificate.issuer?.CN ?? 'Unknown',
    trusted: trustError === null,
    trustError,
  };
}

async function resolveAll(hostname) {
  // IPv4 first: many networks still have no IPv6 route.
  const results = await lookup(hostname, { all: true, order: 'ipv4first' });
  return results.map((result) => result.address);
}

function handshake({ address, hostname, port, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host: address,
      port,
      servername: hostname,
      // Expired and misconfigured certificates are the ones worth reporting, so complete the
      // handshake regardless. Nothing is sent, and trust problems are part of the result.
      rejectUnauthorized: false,
    });

    const finish = (settle, value) => {
      clearTimeout(deadline);
      socket.destroy();
      settle(value);
    };
    const deadline = setTimeout(
      () => finish(reject, lookupFailed(`${hostname} did not respond in time.`)),
      timeoutMs,
    );

    socket.once('secureConnect', () => {
      const certificate = socket.getPeerCertificate();
      if (!certificate?.valid_to) {
        return finish(reject, lookupFailed(`${hostname} did not present a certificate.`));
      }
      const error = socket.authorizationError;
      finish(resolve, { certificate, trustError: error ? String(error.code ?? error) : null });
    });
    // Stays attached after settling, so a late socket error cannot crash the process.
    socket.on('error', () =>
      finish(reject, lookupFailed(`Could not make a TLS connection to ${hostname}.`)),
    );
  });
}
