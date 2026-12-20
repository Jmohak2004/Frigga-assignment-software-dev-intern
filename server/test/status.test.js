import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, fromIsoDate, toIsoDate } from '../src/lib/dates.js';
import { Item } from '../src/items/item.model.js';
import { STATUSES, statusFilter, statusOf } from '../src/items/status.js';
import mongoose from 'mongoose';
import { useDatabase } from './helpers.js';

const now = fromIsoDate('2027-03-01');
const itemWith = (daysLeft, noticeDays) => {
  const expiresOn = addDays(now, daysLeft);
  return { expiresOn, noticeDays, renewBy: addDays(expiresOn, -noticeDays) };
};

// Either side of each boundary, with and without a notice period.
const cases = [
  [-1, 30, 'expired'],
  [0, 30, 'due'],
  [30, 30, 'due'],
  [31, 30, 'ok'],
  [-1, 0, 'expired'],
  [0, 0, 'due'],
  [1, 0, 'ok'],
];

describe('statusOf', () => {
  it.each(cases)('%i days left with %i days notice is %s', (daysLeft, noticeDays, expected) => {
    expect(statusOf(itemWith(daysLeft, noticeDays), now)).toBe(expected);
  });
});

describe('statusFilter', () => {
  useDatabase();

  it('selects exactly the items that statusOf puts in each status', async () => {
    const userId = new mongoose.Types.ObjectId();
    await Item.insertMany(
      cases.map(([daysLeft, noticeDays], i) => ({
        ...itemWith(daysLeft, noticeDays),
        userId,
        name: `item ${i}`,
        type: 'other',
        environment: 'production',
      })),
    );

    for (const status of STATUSES) {
      const found = await Item.find(statusFilter(status, now)).sort({ name: 1 });
      const expected = cases.flatMap(([, , s], i) => (s === status ? [`item ${i}`] : []));
      expect(found.map((item) => item.name)).toEqual(expected);
    }
  });
});

describe('dates', () => {
  it('counts calendar days across leap days and clock changes', () => {
    expect(daysBetween(fromIsoDate('2028-02-28'), fromIsoDate('2028-03-01'))).toBe(2);
    expect(daysBetween(fromIsoDate('2027-03-27'), fromIsoDate('2027-03-29'))).toBe(2);
    expect(toIsoDate(addDays(fromIsoDate('2027-12-31'), 1))).toBe('2028-01-01');
  });
});
