import { expect, test } from 'vitest';
import { nextTeacherUsername } from '../../src/features/admin/TeacherRoster';

test('suggests the next free numbered username for a reissued teacher', () => {
  expect(nextTeacherUsername('wang', [{ username: 'wang' }])).toBe('wang2');
  expect(
    nextTeacherUsername('wang2', [
      { username: 'wang' },
      { username: 'wang2' },
      {},
    ]),
  ).toBe('wang3');
  expect(nextTeacherUsername('Li', [{ username: 'li2' }])).toBe('li3');
  expect(nextTeacherUsername('a12', [])).toBe('a122');
  const long = 'x'.repeat(32);
  expect(nextTeacherUsername(long, [{ username: long }])).toBe(
    `${'x'.repeat(31)}2`,
  );
});
