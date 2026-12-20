const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Expiry dates are calendar days, not instants. They are stored as midnight UTC and cross the API
 * as YYYY-MM-DD, so no time zone can shift them by a day.
 */
export function today() {
  return fromIsoDate(toIsoDate(new Date()));
}

export function fromIsoDate(isoDate) {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

export function daysBetween(from, to) {
  return Math.round((to - from) / DAY_MS);
}
