import { expect, test } from 'vitest';
import { isExpectedToday } from '../../src/features/attendance/absenceWindow';
import { parseEnrollment } from '../../src/features/attendance/studentPrograms';

const regular = { openingTime: '08:00', closingTime: '17:00' };
const weekendDay = {
  ...regular,
  programName: 'Sample weekend',
  programKind: 'weekend' as const,
};
const programs = new Map([
  ['camper', { regular: false, weekend: false }],
  ['weekender', { regular: false, weekend: true }],
  ['both', { regular: true, weekend: true }],
]);

test('regular days show the students enrolled in the regular program', () => {
  const window = { hours: regular, programs };
  expect(isExpectedToday(window, 'kid')).toBe(true);
  expect(isExpectedToday(window, 'both')).toBe(true);
  expect(isExpectedToday(window, 'camper')).toBe(false);
  expect(isExpectedToday(window, 'weekender')).toBe(false);
});

test('weekend and holiday days show only the students on that day’s list', () => {
  const window = {
    hours: weekendDay,
    programs,
    enrolled: new Set(['camper', 'kid']),
  };
  expect(isExpectedToday(window, 'camper')).toBe(true);
  expect(isExpectedToday(window, 'kid')).toBe(true);
  // Enrolled in the weekend program but not ticked for today.
  expect(isExpectedToday(window, 'weekender')).toBe(false);
});

test('everyone stays visible until the lists load', () => {
  expect(isExpectedToday(undefined, 'kid')).toBe(true);
  expect(isExpectedToday({ hours: weekendDay }, 'kid')).toBe(true);
});

test('older holiday-only records read as neither regular nor weekend', () => {
  expect(parseEnrollment({ holidayOnly: true })).toEqual({
    regular: false,
    weekend: false,
  });
  expect(parseEnrollment(undefined)).toEqual({ regular: true, weekend: false });
});
