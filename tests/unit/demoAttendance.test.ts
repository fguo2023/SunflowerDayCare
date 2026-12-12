import { expect, test } from 'vitest';
import {
  autoClockOutDelay,
  clockInChild,
  clockOutChild,
  clockOutDueChildren,
  confirmAttendanceHandoff,
  nextAutoClockOut,
} from '../../src/features/attendance/demoAttendance';

test('cannot confirm a handoff or clock out without a clock-in', () => {
  const records = {};
  expect(confirmAttendanceHandoff(records, 'avery', 1000)).toBe(records);
  expect(clockOutChild(records, 'avery', 1000)).toBe(records);
});

test('a clock-in alone cannot create an automatic clock-out', () => {
  const records = clockInChild({}, 'avery', 1_000);
  expect(nextAutoClockOut(records)).toBeUndefined();
  expect(clockOutDueChildren(records, 8 * autoClockOutDelay)).toBe(records);
});

test('closes at one hour after confirmed handoff even if processed late', () => {
  const handoff = 2 * autoClockOutDelay;
  const records = confirmAttendanceHandoff(
    clockInChild({}, 'avery', 1_000),
    'avery',
    handoff,
  );
  const deadline = handoff + autoClockOutDelay;
  expect(nextAutoClockOut(records)).toBe(deadline);
  expect(clockOutDueChildren(records, deadline - 1)).toBe(records);
  expect(
    clockOutDueChildren(records, deadline + 1_000).avery?.clockOut,
  ).toEqual({
    at: deadline,
    method: 'automatic',
  });
});

test('records the attendance timestamps without an operator and starts fresh on the next clock-in', () => {
  const records = confirmAttendanceHandoff(
    clockInChild({}, 'avery', 1_000),
    'avery',
    2_000,
  );
  const manual = clockOutChild(records, 'avery', 3_000);
  expect(manual.avery).toEqual({
    clockInAt: 1_000,
    handoffAt: 2_000,
    clockOut: { at: 3_000, method: 'manual' },
  });
  expect(clockOutDueChildren(manual, 2 * autoClockOutDelay)).toBe(manual);
  expect(clockInChild(manual, 'avery', 2 * autoClockOutDelay).avery).toEqual({
    clockInAt: 2 * autoClockOutDelay,
  });
});

test('repeated clock-in and handoff do not extend an active record', () => {
  const records = confirmAttendanceHandoff(
    clockInChild({}, 'avery', 1_000),
    'avery',
    2_000,
  );
  expect(clockInChild(records, 'avery', 3_000)).toBe(records);
  expect(confirmAttendanceHandoff(records, 'avery', 3_000)).toBe(records);
});

test('opens a separate deadline for each child who was handed over', () => {
  const inBoth = clockInChild(clockInChild({}, 'avery', 1_000), 'robin', 2_000);
  const first = confirmAttendanceHandoff(inBoth, 'avery', 3_000);
  const records = confirmAttendanceHandoff(first, 'robin', 5_000);
  const settled = clockOutDueChildren(records, 3_000 + autoClockOutDelay);
  expect(settled.avery?.clockOut?.method).toBe('automatic');
  expect(settled.robin?.clockOut).toBeUndefined();
  expect(nextAutoClockOut(settled)).toBe(5_000 + autoClockOutDelay);
});
