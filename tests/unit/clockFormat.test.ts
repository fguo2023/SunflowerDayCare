import { expect, test } from 'vitest';
import { formatClockTime } from '../../src/app/clockFormat';

test('formats midnight and afternoon consistently in 12- and 24-hour modes', () => {
  const options = { timeZone: 'America/Los_Angeles' };
  const midnight = new Date('2026-12-15T08:05:00Z');
  const afternoon = new Date('2026-12-15T23:05:00Z');
  expect(formatClockTime(midnight, '12h', options)).toBe('12:05 AM');
  expect(formatClockTime(midnight, '24h', options)).toBe('00:05');
  expect(formatClockTime(afternoon, '12h', options)).toBe('3:05 PM');
  expect(formatClockTime(afternoon, '24h', options)).toBe('15:05');
});
