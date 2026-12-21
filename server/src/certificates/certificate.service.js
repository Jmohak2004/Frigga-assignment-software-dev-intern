import { Resolver } from 'node:dns/promises';
import tls from 'node:tls';
import { toIsoDate } from '../lib/dates.js';
import { badRequest, HttpError } from '../lib/httpError.js';
import { isPublicAddress } from './publicAddress.js';

// One budget for the whole check, DNS included, so no lookup can hold a request open.
const TIMEOUT_MS = 5000;
// A host can publish many addresses. Trying a few covers a dead IPv6 route without letting one
// lookup turn into a long sequence of connection attempts.
const MAX_ADDRESSES = 3;
const NOT_FOUND = new Set(['ENOTFOUND', 'ENODATA']);

const lookupFailed = (message) => new HttpError(502, 'CERTIFICATE_LOOKUP_FAILED', message);

/**
 * Reads the certificate a public host is serving right now.
 *
 * The hostname comes from a user, so this is a request-forgery risk. Three things contain it:
 * every address the name resolves to must be public, the connection goes to an address that was
 * checked (a second DNS answer cannot redirect it), and the port is always 443.
 *
 * @param {string} hostname
 * @param {object} [network] Replaced in tests, which run a TLS server on localhost.
 */
export async function readCertificate(hostname, network = {}) {
  const { resolve = resolveAll, isAllowed = isPublicAddress, port = 443 } = network;
  const deadline = Date.now() + (network.timeoutMs ?? TIMEOUT_MS);
  const tooSlow = () => lookupFailed(`${hostname} did not respond in time.`);

  const addresses = await beforeDeadline(resolve(hostname), deadline, tooSlow).catch((err) => {
    if (err instanceof HttpError) throw err;
    throw lookupFailed(
      NOT_FOUND.has(err.code)
        ? `${hostname} could not be found in DNS.`
        : `Could not look up ${hostname} in DNS. Try again in a moment.`,
    );
  });
  if (addresses.length === 0 || !addresses.every(isAllowed)) {
    throw badRequest('Some fields need attention.', {
      hostname: 'Only hosts on the public internet can be checked.',
    });
  }

  let lastError;
  for (const address of addresses.slice(0, MAX_ADDRESSES)) {
    try {
      const timeoutMs = deadline - Date.now();
      const { certificate, trustError } = await handshake({ address, hostname, port, timeoutMs });
      return {
        hostname,
        expiresOn: toIsoDate(new Date(certificate.valid_to)),
        issuer: issuerName(certificate.issuer),
        trusted: trustError === null,
        trustError,
      };
    } catch (err) {
      lastError = err;
      if (Date.now() >= deadline) break;
    }
  }
  throw lastError;
}

/** Looks up both address families with the DNS client, which has its own timeout. */
async function resolveAll(hostname) {
  // Unlike dns.lookup, this does not occupy one of the four threads Node shares with file access.
  const resolver = new Resolver({ timeout: 1500, tries: 2 });
  const [v4, v6] = await Promise.allSettled([
    resolver.resolve4(hostname),
    resolver.resolve6(hostname),
  ]);
  if (v4.status === 'rejected' && v6.status === 'rejected') throw v4.reason;
  // IPv4 first: many networks still have no IPv6 route.
  return [v4, v6].flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
}

function beforeDeadline(promise, deadline, makeError) {
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => reject(makeError()), Math.max(0, deadline - Date.now()));
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
}

// Certificates may repeat a field, in which case Node returns an array.
function issuerName(issuer = {}) {
  const name = issuer.O ?? issuer.CN;
  if (!name) return 'Unknown';
  return Array.isArray(name) ? name.join(', ') : name;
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
      clearTimeout(timer);
      socket.destroy();
      settle(value);
    };
    const timer = setTimeout(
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
