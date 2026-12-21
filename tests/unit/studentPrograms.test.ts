import { expect, test } from 'vitest';
import {
  isAbsenceTime,
  isExpectedToday,
} from '../../src/features/attendance/absenceWindow';
import {
  parseEnrollment,
  programWindowEnd,
  programWindowMaxDays,
} from '../../src/features/attendance/studentPrograms';

test('day lists open two calendar months ahead, never past the rules’ 62 days', () => {
  expect(programWindowEnd('2026-12-20')).toBe('2027-02-20');
  expect(programWindowEnd('2026-12-31')).toBe('2027-02-28');
  expect(programWindowEnd('2027-12-31')).toBe('2028-02-29');
  expect(programWindowEnd('2027-08-31')).toBe('2027-10-31');
  const days = (from: string) =>
    (Date.parse(programWindowEnd(from)) - Date.parse(from)) / 86_400_000;
  for (
    let at = Date.UTC(2026, 0, 1);
    at < Date.UTC(2028, 0, 1);
    at += 86_400_000
  )
    expect(days(new Date(at).toISOString().slice(0, 10))).toBeLessThanOrEqual(
      programWindowMaxDays,
    );
});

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

test('a weekend day without a list expects its weekend students', () => {
  const window = { hours: weekendDay, programs, enrolled: new Set<string>() };
  expect(isExpectedToday(window, 'weekender')).toBe(true);
  expect(isExpectedToday(window, 'both')).toBe(true);
  expect(isExpectedToday(window, 'kid')).toBe(false);
  expect(isExpectedToday(window, 'camper')).toBe(false);
});

test('once a weekend day has a list, the list decides', () => {
  const window = {
    hours: weekendDay,
    programs,
    enrolled: new Set(['kid', 'both']),
  };
  // A regular student added for the day comes.
  expect(isExpectedToday(window, 'kid')).toBe(true);
  expect(isExpectedToday(window, 'both')).toBe(true);
  // A weekend student left out of the list does not.
  expect(isExpectedToday(window, 'weekender')).toBe(false);
});

test('holiday days show only the students on that day’s list', () => {
  const window = {
    hours: {
      ...regular,
      programName: 'Sample camp',
      programKind: 'holiday' as const,
    },
    programs,
    enrolled: new Set(['kid']),
  };
  expect(isExpectedToday(window, 'kid')).toBe(true);
  expect(isExpectedToday(window, 'weekender')).toBe(false);
  expect(isExpectedToday(window, 'camper')).toBe(false);
});

test('closure days show only the students listed to come', () => {
  const closed = { ...regular, closed: 'Sample holiday' };
  const window = { hours: closed, programs, enrolled: new Set(['both']) };
  expect(isExpectedToday(window, 'both')).toBe(true);
  expect(isExpectedToday(window, 'kid')).toBe(false);
  expect(isExpectedToday(window, 'weekender')).toBe(false);
  // Nobody listed: nobody is absent. Someone listed: absence follows the
  // regular hours.
  const noon = Date.parse('2026-12-24T20:00:00Z');
  expect(
    isAbsenceTime({ hours: closed, enrolled: new Set<string>() }, noon),
  ).toBe(false);
  expect(isAbsenceTime(window, noon)).toBe(true);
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
