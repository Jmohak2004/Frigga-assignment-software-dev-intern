// Expiry dates are calendar days in UTC. Formatting them in UTC keeps the day from shifting.
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export const formatDay = (isoDate) => dayFormat.format(new Date(isoDate));

const plural = (count) => `${count} ${count === 1 ? 'day' : 'days'}`;

export function describeDaysLeft(daysLeft) {
  if (daysLeft === 0) return 'Expires today';
  return daysLeft > 0 ? `${plural(daysLeft)} left` : `Expired ${plural(-daysLeft)} ago`;
}
