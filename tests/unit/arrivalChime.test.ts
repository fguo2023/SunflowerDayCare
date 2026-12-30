import { expect, test } from 'vitest';
import {
  arrivalChimeNotes,
  arrivalChimeSeconds,
  playArrivalChime,
} from '../../src/features/pickup/arrivalChime';

test('the arrival tune is the two-phrase school bell, about three seconds long', () => {
  const stops: number[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
  });
  const context = {
    currentTime: 0,
    destination: {},
    createGain: () => ({ gain: param(), connect: (next: unknown) => next }),
    createOscillator: () => ({
      type: 'sine',
      frequency: param(),
      connect: (next: unknown) => next,
      start: () => undefined,
      stop: (at: number) => stops.push(at),
    }),
  } as unknown as AudioContext;

  playArrivalChime(context);

  expect(arrivalChimeNotes).toHaveLength(8);
  // Each note sounds with its bell overtone.
  expect(stops).toHaveLength(16);
  expect(arrivalChimeSeconds).toBeGreaterThan(2.5);
  expect(arrivalChimeSeconds).toBeLessThan(3.5);
  expect(Math.max(...stops)).toBeLessThanOrEqual(arrivalChimeSeconds + 0.02);
  // E C D G, G D E C.
  expect(
    arrivalChimeNotes.map(({ frequency }) => Math.round(frequency)),
  ).toEqual([1319, 1047, 1175, 784, 784, 1175, 1319, 1047]);
});

test('drop-off arrivals ring a short rising morning tune, distinct from the bell', async () => {
  const { dropoffChimeNotes, dropoffChimeSeconds } =
    await import('../../src/features/pickup/arrivalChime');
  const frequencies = dropoffChimeNotes.map(({ frequency }) =>
    Math.round(frequency),
  );
  // G C E G C, always rising.
  expect(frequencies).toEqual([784, 1047, 1319, 1568, 2093]);
  expect([...frequencies].sort((a, b) => a - b)).toEqual(frequencies);
  expect(dropoffChimeSeconds).toBeGreaterThan(1);
  expect(dropoffChimeSeconds).toBeLessThan(2);
});

test('the drop-off tracker chimes only for new arrivals after a baseline', async () => {
  const { createDropoffChimeTracker } =
    await import('../../src/features/pickup/arrivalChime');
  const tracker = createDropoffChimeTracker();
  const here: { arrived?: true } = { arrived: true };
  const sent: { arrived?: true } = {};
  // The first snapshot is a baseline: who is already here never chimes.
  expect(tracker.update(new Map([['a', here]]))).toEqual([]);
  // A time alone never chimes; a new arrival does, once.
  expect(
    tracker.update(
      new Map([
        ['a', here],
        ['b', sent],
      ]),
    ),
  ).toEqual([]);
  expect(
    tracker.update(
      new Map([
        ['a', here],
        ['b', here],
      ]),
    ),
  ).toEqual(['b']);
  expect(
    tracker.update(
      new Map([
        ['a', here],
        ['b', here],
      ]),
    ),
  ).toEqual([]);
  // Withdrawn, then made again: it chimes again.
  expect(tracker.update(new Map([['a', here]]))).toEqual([]);
  expect(
    tracker.update(
      new Map([
        ['a', here],
        ['b', here],
      ]),
    ),
  ).toEqual(['b']);
  // After a pause (offline), the next snapshot is a baseline again.
  tracker.pause();
  expect(tracker.update(new Map([['c', here]]))).toEqual([]);
});
