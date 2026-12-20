import { expect, test } from 'vitest';
import { isAbsenceTime } from '../../src/features/attendance/absenceWindow';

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
