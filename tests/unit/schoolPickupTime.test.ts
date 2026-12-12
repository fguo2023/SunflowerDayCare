import { expect, test } from 'vitest';
import {
  formatPickupCountdown,
  nextSchoolMidnight,
  schoolDayAt,
  pickupEstimateFromMinutes,
  pickupMinutesRemaining,
  pickupSecondsRemaining,
} from '../../src/features/pickup/schoolPickupTime';

test.each([
  ['2026-12-13T07:59:59.999Z', '2026-12-13T08:00:00.000Z'],
  ['2026-03-08T08:00:00.000Z', '2026-03-09T07:00:00.000Z'],
  ['2026-11-01T07:00:00.000Z', '2026-11-02T08:00:00.000Z'],
])(
  'opens the next school day at Los Angeles midnight from %s',
  (now, midnight) => {
    const boundary = nextSchoolMidnight(Date.parse(now));
    expect(boundary).toBe(Date.parse(midnight));
    expect(schoolDayAt(boundary - 1)).toBe(schoolDayAt(Date.parse(now)));
    expect(schoolDayAt(boundary)).not.toBe(schoolDayAt(boundary - 1));
  },
);

test('gives date inputs the school calendar date in ISO order', () => {
  expect(schoolDayAt(Date.parse('2026-12-13T07:59:59Z'))).toBe('2026-12-12');
  expect(schoolDayAt(Date.parse('2026-12-13T08:00:00Z'))).toBe('2026-12-13');
});

test('adds the selected duration from the moment the parent starts the estimate', () => {
  const now = Date.parse('2026-12-12T07:55:23Z');
  const expectedAt = pickupEstimateFromMinutes(10, now);
  expect(expectedAt.toISOString()).toBe('2026-12-12T08:05:23.000Z');
  expect(pickupSecondsRemaining(expectedAt, now)).toBe(600);
});

test('keeps the full countdown across a school clock change', () => {
  const now = Date.parse('2026-03-08T09:55:00Z');
  const expectedAt = pickupEstimateFromMinutes(15, now);
  expect(expectedAt.toISOString()).toBe('2026-03-08T10:10:00.000Z');
  expect(pickupSecondsRemaining(expectedAt, now)).toBe(900);
});

test('rounds the parent countdown to remaining minutes and stops at zero', () => {
  const now = Date.parse('2026-12-11T23:20:00Z');
  const expectedAt = pickupEstimateFromMinutes(15, now);
  expect(pickupMinutesRemaining(expectedAt, now + 59_999)).toBe(15);
  expect(pickupMinutesRemaining(expectedAt, now + 60_000)).toBe(14);
  expect(pickupMinutesRemaining(expectedAt, now + 899_999)).toBe(1);
  expect(pickupMinutesRemaining(expectedAt, now + 900_000)).toBe(0);
});

test('counts down to zero and formats hour-long ETAs', () => {
  const expectedAt = new Date('2026-12-12T00:27:00Z');
  const target = expectedAt.getTime();
  expect(
    formatPickupCountdown(
      pickupSecondsRemaining(expectedAt, target - 3_728_999),
    ),
  ).toBe('1:02:09');
  expect(
    formatPickupCountdown(pickupSecondsRemaining(expectedAt, target - 1)),
  ).toBe('00:01');
  expect(
    formatPickupCountdown(pickupSecondsRemaining(expectedAt, target)),
  ).toBe('00:00');
  expect(
    formatPickupCountdown(pickupSecondsRemaining(expectedAt, target + 60_000)),
  ).toBe('00:00');
});
