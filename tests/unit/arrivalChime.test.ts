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
