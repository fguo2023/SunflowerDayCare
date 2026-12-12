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
  expect(canConfirmPickup(avery, true)).toBe(true);
  expect(awaitingClockOut(avery, false, new Date(10_000), 2_000)).toBe(false);
  expect(canConfirmPickup(avery, false)).toBe(false);
  expect(canConfirmPickup(undefined, true)).toBe(false);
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
  });
});
