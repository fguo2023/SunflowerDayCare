import { expect, test } from 'vitest';
import {
  isAbsenceTime,
  isExpectedToday,
} from '../../src/features/attendance/absenceWindow';

// 2026-12-18 is Pacific standard time (UTC-8).
const at = (time: string) => new Date(`2026-12-18T${time}:00-08:00`).getTime();
const hours = { openingTime: '08:00', closingTime: '18:00' };

test('a student without a check-in is absent only during school hours', () => {
  expect(isAbsenceTime({ hours }, at('07:59'))).toBe(false);
  expect(isAbsenceTime({ hours }, at('08:00'))).toBe(true);
  expect(isAbsenceTime({ hours }, at('17:59'))).toBe(true);
  expect(isAbsenceTime({ hours }, at('18:00'))).toBe(false);
});

test('after a save-and-reset since opening, everyone is not checked in', () => {
  expect(isAbsenceTime({ hours, resetAt: at('12:00') }, at('13:00'))).toBe(
    false,
  );
  // A reset before opening does not hide that day's absences.
  expect(isAbsenceTime({ hours, resetAt: at('06:30') }, at('09:00'))).toBe(
    true,
  );
});

test('without configured hours the board keeps showing absent', () => {
  expect(isAbsenceTime(undefined, at('06:00'))).toBe(true);
  expect(
    isAbsenceTime({ hours: { openingTime: '', closingTime: '' } }, at('06:00')),
  ).toBe(true);
});

test('regular students are expected on weekdays without being added, never on an ordinary weekend', () => {
  const hours = { openingTime: '07:30', closingTime: '18:00' };
  const programs = new Map([
    ['regular', { regular: true, weekend: false }],
    ['weekend', { regular: false, weekend: true }],
  ]);
  const on = (day: string) => ({ day, hours, programs });
  // Thursday: every regular student, no weekend-only student.
  expect(isExpectedToday(on('2026-12-24'), 'regular')).toBe(true);
  expect(isExpectedToday(on('2026-12-24'), 'weekend')).toBe(false);
  // A student with no enrollment record counts as regular.
  expect(isExpectedToday(on('2026-12-24'), 'unlisted')).toBe(true);
  // An ordinary Saturday and Sunday (no weekend program): nobody.
  expect(isExpectedToday(on('2026-12-26'), 'regular')).toBe(false);
  expect(isExpectedToday(on('2026-12-27'), 'unlisted')).toBe(false);
  // A weekend program day without a list expects its weekend students only.
  const programDay = {
    day: '2026-12-26',
    hours: { ...hours, programName: '周末班', programKind: 'weekend' as const },
    programs,
    enrolled: new Set<string>(),
  };
  expect(isExpectedToday(programDay, 'weekend')).toBe(true);
  expect(isExpectedToday(programDay, 'regular')).toBe(false);
  // Everyone unticked and saved: the empty list decides, nobody comes.
  expect(isExpectedToday({ ...programDay, listSaved: true }, 'weekend')).toBe(
    false,
  );
  expect(
    isExpectedToday(
      { ...programDay, enrolled: new Set(['regular']), listSaved: true },
      'regular',
    ),
  ).toBe(true);
  // A closure day expects only the students listed for it.
  const closed = {
    day: '2026-12-25',
    hours: { ...hours, closed: '圣诞节' },
    programs,
    enrolled: new Set(['weekend']),
  };
  expect(isExpectedToday(closed, 'regular')).toBe(false);
  expect(isExpectedToday(closed, 'weekend')).toBe(true);
});
