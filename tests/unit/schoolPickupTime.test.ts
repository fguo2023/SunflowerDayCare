import { expect, test } from 'vitest';
import {
  formatPickupCountdown,
  pickupSecondsRemaining,
  resolveSchoolPickupTime,
} from '../../src/features/pickup/schoolPickupTime';

test('resolves the selected time on the current school date', () => {
  const now = new Date('2026-12-12T02:00:00Z');
  const expectedAt = resolveSchoolPickupTime(
    { hour: '4', minute: '27', period: 'PM' },
    now,
  );
  expect(expectedAt?.toISOString()).toBe('2026-12-12T00:27:00.000Z');
  expect(pickupSecondsRemaining(expectedAt!, now.getTime())).toBe(0);
});

test('rejects a local time skipped during the spring clock change', () => {
  const now = new Date('2026-03-08T16:00:00Z');
  expect(
    resolveSchoolPickupTime({ hour: '2', minute: '30', period: 'AM' }, now),
  ).toBeNull();
});

test('uses the next occurrence when the clock repeats a time', () => {
  const now = new Date('2026-11-01T08:45:00Z');
  const expectedAt = resolveSchoolPickupTime(
    { hour: '1', minute: '30', period: 'AM' },
    now,
  );
  expect(expectedAt?.toISOString()).toBe('2026-11-01T09:30:00.000Z');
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
