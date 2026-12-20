import { describe, expect, it } from 'vitest';
import { describeDaysLeft } from '../src/lib/format.js';

describe('describeDaysLeft', () => {
  it.each([
    [0, 'Expires today'],
    [1, '1 day left'],
    [30, '30 days left'],
    [-1, 'Expired 1 day ago'],
    [-12, 'Expired 12 days ago'],
  ])('%i', (daysLeft, text) => {
    expect(describeDaysLeft(daysLeft)).toBe(text);
  });
});
