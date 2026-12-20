import { today } from '../lib/dates.js';

export const STATUSES = ['expired', 'due', 'ok'];

/*
 * Status depends on the current date, so it is never stored: a saved value would be wrong by the
 * next morning. The two functions below express the same rule, once for a loaded item and once as
 * a database filter, and status.test.js checks that they agree.
 *
 *   expired  the expiry date has passed
 *   due      still valid, but inside the notice period
 *   ok       the notice period has not started
 */
export function statusOf({ expiresOn, renewBy }, now = today()) {
  if (expiresOn < now) return 'expired';
  if (renewBy <= now) return 'due';
  return 'ok';
}

export function statusFilter(status, now = today()) {
  switch (status) {
    case 'expired':
      return { expiresOn: { $lt: now } };
    case 'due':
      return { expiresOn: { $gte: now }, renewBy: { $lte: now } };
    case 'ok':
      return { expiresOn: { $gte: now }, renewBy: { $gt: now } };
    default:
      throw new Error(`Unknown status: ${status}`);
  }
}
