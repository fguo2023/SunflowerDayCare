import { Timestamp } from 'firebase/firestore';
import { expect, test } from 'vitest';
import {
  closureWindow,
  monthsAfter,
  schoolStartDay,
  yearBefore,
} from '../../src/features/admin/schoolStart';

test('the start day is startedOn, else the creation day in Los Angeles', () => {
  expect(schoolStartDay({ startedOn: '2025-12-24' })).toBe('2025-12-24');
  expect(
    schoolStartDay({
      startedOn: 'not a day',
      createdAt: Timestamp.fromMillis(Date.parse('2026-03-02T05:00:00Z')),
    }),
  ).toBe('2026-03-01');
  expect(schoolStartDay({})).toBeUndefined();
  expect(schoolStartDay(undefined)).toBeUndefined();
});

test('closures show the term, from its opening day to its end day', () => {
  expect(yearBefore('2026-12-24')).toBe('2025-12-24');
  expect(yearBefore('2028-02-29')).toBe('2027-02-28');
  expect(monthsAfter('2027-01-08', 6)).toBe('2027-07-08');
  expect(monthsAfter('2026-08-31', 6)).toBe('2027-02-28');
  expect(monthsAfter('2027-12-31', 2)).toBe('2028-02-29');
  const term = { startDate: '2026-12-28', endDate: '2027-12-28' };
  // The owner's example; the days until the opening day stay listed.
  expect(closureWindow('2026-12-24', term, '2025-06-01')).toEqual({
    historyStart: '2026-12-24',
    windowEnd: '2027-12-28',
  });
  // A term that opened in the past starts on its opening day.
  expect(
    closureWindow('2027-03-01', { ...term, startDate: '2026-09-01' }),
  ).toEqual({ historyStart: '2026-09-01', windowEnd: '2027-12-28' });
  // Never before the school's start day or a finished clearing.
  expect(
    closureWindow(
      '2027-03-01',
      { ...term, startDate: '2026-09-01' },
      '2026-10-01',
    ).historyStart,
  ).toBe('2026-10-01');
  expect(
    closureWindow(
      '2027-03-01',
      { ...term, startDate: '2026-09-01' },
      undefined,
      '2027-01-01',
    ).historyStart,
  ).toBe('2027-01-01');
  // After the term has ended, the window still reaches today.
  expect(closureWindow('2028-01-05', term).windowEnd).toBe('2028-01-05');
});
