import { expect, test } from 'vitest';
import { newBuildId } from '../../src/app/UpdateNotice';

test('only a different release marker offers a refresh', () => {
  const current = '00000000-0000-4000-8000-000000000001';
  const next = '00000000-0000-4000-8000-000000000002';
  expect(newBuildId(current, { buildId: next })).toBe(next);
  expect(newBuildId(current, { buildId: current })).toBeUndefined();
  for (const bad of [null, '<html>', {}, { buildId: 12 }, { buildId: 'old' }]) {
    expect(newBuildId(current, bad)).toBeUndefined();
  }
});
