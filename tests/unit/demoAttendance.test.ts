import { expect, test } from 'vitest';
import {
  awaitingClockOut,
  canConfirmPickup,
  clockInChild,
  clockOutChild,
  confirmPickup,
  keepParentCollection,
  reportParentCollection,
} from '../../src/features/attendance/demoAttendance';
import {
  loadAttendanceForDay,
  loadStoredAttendance,
  storeAttendanceChange,
} from '../../src/features/attendance/demoAttendanceStorage';
import { demoDayResetKey } from '../../src/features/attendance/demoDayReset';

test('saves preset student attendance per school date and ignores unrelated or invalid data', () => {
  const entries = new Map<string, string>();
  const storage = {
    get length() {
      return entries.size;
    },
    key: (index: number) => Array.from(entries.keys())[index] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
  };
  const clockIn = { revision: 1, record: { clockInAt: 1_000 } };
  const clockOut = {
    revision: 2,
    record: {
      clockInAt: 1_000,
      clockOut: { at: 2_000, method: 'manual' as const },
    },
  };
  storeAttendanceChange(storage, '2026-12-11', 'avery', clockIn);
  storeAttendanceChange(storage, '2026-12-11', 'blair', clockIn);
  storeAttendanceChange(storage, '2026-12-11', 'avery', clockOut);
  storeAttendanceChange(storage, '2026-12-12', 'avery', clockIn);
  storeAttendanceChange(storage, '2026-12-12', 'custom', clockIn);
  const prefix = 'sunflower-connect-demo-attendance:v1:';
  storage.setItem(
    `${prefix}2026-12-12:blair`,
    '{"revision":1,"record":{"clockInAt":"invalid"}}',
  );
  storage.setItem('unrelated', JSON.stringify(clockIn));
  const archive = loadStoredAttendance(storage, new Set(['avery', 'blair']));

  expect(archive).toEqual({
    '2026-12-11': { avery: clockOut, blair: clockIn },
    '2026-12-12': { avery: clockIn },
  });
  expect(archive['2026-12-13']).toBeUndefined();

  const day = '2026-12-12';
  const version = 3_000;
  const sameDay = { revision: 1, record: { clockInAt: 4_000 } };
  storage.setItem(demoDayResetKey(day), String(version));
  expect(loadStoredAttendance(storage, new Set(['avery', 'blair']))).toEqual({
    '2026-12-11': { avery: clockOut, blair: clockIn },
  });
  storeAttendanceChange(storage, day, 'avery', sameDay, version);
  storeAttendanceChange(storage, day, 'avery', clockOut);
  expect(
    loadAttendanceForDay(storage, day, new Set(['avery']), version),
  ).toEqual({
    avery: sameDay,
  });
  expect(loadStoredAttendance(storage, new Set(['avery', 'blair']))).toEqual({
    '2026-12-11': { avery: clockOut, blair: clockIn },
    '2026-12-12': { avery: sameDay },
  });
});

test('a report from another tab combines with the current visit and stays behind when the child returns', () => {
  const checkedIn = { clockInAt: 1_000 };
  const reported = { parentCollectedAt: 1_000 };
  expect(keepParentCollection(checkedIn, reported)).toEqual({
    ...checkedIn,
    ...reported,
  });
  const newVisit = { clockInAt: 3_000 };
  expect(keepParentCollection(newVisit, reported)).toBe(newVisit);
  expect(keepParentCollection(newVisit, { ...checkedIn, ...reported })).toBe(
    newVisit,
  );
});

test('a pickup estimate enters the awaiting clock-out status when the countdown ends', () => {
  const { avery } = clockInChild({}, 'avery', 1_000);
  const expectedAt = new Date(3_000);
  expect(awaitingClockOut(avery, false, undefined, 4_000)).toBe(false);
  expect(awaitingClockOut(avery, false, expectedAt, 2_999)).toBe(false);
  expect(awaitingClockOut(avery, false, expectedAt, 3_000)).toBe(true);
  expect(awaitingClockOut(avery, true, expectedAt, 2_999)).toBe(true);
  expect(avery?.clockOut).toBeUndefined();
});

test('a pickup plan permits teacher confirmation before the awaiting clock-out status', () => {
  const { avery } = clockInChild({}, 'avery', 1_000);
  expect(canConfirmPickup(avery)).toBe(true);
  expect(awaitingClockOut(avery, false, new Date(10_000), 2_000)).toBe(false);
  expect(canConfirmPickup(undefined)).toBe(false);
});

test('a teacher can confirm handoff for a checked-in child without a parent pickup', () => {
  const checkedIn = clockInChild({}, 'avery', 1_000);
  const options = { hasPickup: false, makeUpCheckIn: false };
  expect(confirmPickup(checkedIn, 'blair', 2_000, options)).toBe(checkedIn);
  expect(awaitingClockOut(checkedIn.avery, false, undefined, 2_000)).toBe(
    false,
  );

  const signedOut = confirmPickup(checkedIn, 'avery', 2_000, options);
  expect(signedOut.avery).toEqual({
    clockInAt: 1_000,
    handoffAt: 2_000,
    clockOut: { at: 2_000, method: 'manual' },
  });
  expect(confirmPickup(signedOut, 'avery', 3_000, options)).toBe(signedOut);
});

test('makes up a missed check-in and clocks out atomically after teacher confirmation', () => {
  const records = clockInChild({}, 'blair', 1_000);
  const options = { hasPickup: true, makeUpCheckIn: true };
  expect(
    confirmPickup(records, 'avery', 2_000, { ...options, hasPickup: false }),
  ).toBe(records);
  expect(
    confirmPickup(records, 'avery', 2_000, {
      ...options,
      makeUpCheckIn: false,
    }),
  ).toBe(records);
  const confirmed = confirmPickup(records, 'avery', 2_000, options);
  expect(confirmed.avery).toEqual({
    clockInAt: 2_000,
    handoffAt: 2_000,
    clockOut: { at: 2_000, method: 'manual' },
  });
  expect(confirmed.blair).toBe(records.blair);
  expect(confirmPickup(confirmed, 'avery', 3_000, options)).toBe(confirmed);
  expect(confirmPickup(records, 'blair', 2_000, options).blair?.clockInAt).toBe(
    1_000,
  );
});

test('the parent report stays separate from attendance and survives a late make-up check-in', () => {
  const reported = reportParentCollection({}, 'avery', 2_000);
  expect(reported.avery).toEqual({ parentCollectedAt: 2_000 });
  expect(awaitingClockOut(reported.avery, false, undefined, 3_000)).toBe(false);
  expect(clockOutChild(reported, 'avery', 3_000)).toBe(reported);
  expect(reportParentCollection(reported, 'avery', 3_000)).toBe(reported);
  const madeUp = clockInChild(reported, 'avery', 3_000);
  expect(awaitingClockOut(madeUp.avery, false, undefined, 4_000)).toBe(true);
  expect(madeUp.avery).toEqual({ clockInAt: 3_000, parentCollectedAt: 2_000 });
});

test('only the staff confirmation writes the clock-out, and a new visit starts fresh', () => {
  const reported = reportParentCollection(
    clockInChild({}, 'avery', 1_000),
    'avery',
    2_000,
  );
  const signedOut = clockOutChild(reported, 'avery', 7_200_000);
  expect(signedOut.avery).toEqual({
    clockInAt: 1_000,
    parentCollectedAt: 2_000,
    handoffAt: 7_200_000,
    clockOut: { at: 7_200_000, method: 'manual' },
  });
  expect(awaitingClockOut(signedOut.avery, true, undefined, 7_300_000)).toBe(
    false,
  );
  expect(reportParentCollection(signedOut, 'avery', 7_300_000)).toBe(signedOut);
  expect(clockOutChild(signedOut, 'avery', 7_300_000)).toBe(signedOut);
  expect(clockInChild(signedOut, 'avery', 7_300_000).avery).toEqual({
    clockInAt: 7_300_000,
    firstClockInAt: 1_000,
    lastClockOutAt: 7_200_000,
  });
});
