import { Timestamp } from 'firebase/firestore';
import { expect, test } from 'vitest';
import {
  closureHistoryStart,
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

test('past closures go back to the start day, at most a year', () => {
  expect(yearBefore('2026-12-24')).toBe('2025-12-24');
  expect(yearBefore('2028-02-29')).toBe('2027-02-28');
  expect(closureHistoryStart('2026-12-24', '2026-03-01')).toBe('2026-03-01');
  expect(closureHistoryStart('2026-12-24', '2025-12-24')).toBe('2025-12-24');
  expect(closureHistoryStart('2026-12-24', '2024-06-01')).toBe('2025-12-24');
  expect(closureHistoryStart('2026-12-24')).toBe('2025-12-24');
  expect(closureHistoryStart('2026-12-24', '2027-01-05')).toBe('2026-12-24');
});
