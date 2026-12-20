import { afterEach, expect, test, vi } from 'vitest';
import { teacherLoginEmail } from '../../src/features/admin/teacherAccess';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('LAN fallback produces the same teacher identifiers as Web Crypto', async () => {
  const examples = [
    ['school-01', ' Teacher_Name '],
    ['another-school', 'teacher_123'],
    ['synthetic-school-'.repeat(8), 'teacher-one'],
  ] as const;
  const expected = await Promise.all(
    examples.map(([school, username]) => teacherLoginEmail(school, username)),
  );
  vi.stubGlobal('crypto', undefined);
  vi.stubEnv('DEV', true);
  vi.stubEnv('MODE', 'firebase-emulator-lan-accounts');
  await expect(
    Promise.all(
      examples.map(([school, username]) => teacherLoginEmail(school, username)),
    ),
  ).resolves.toEqual(expected);
  await expect(teacherLoginEmail('school-01', 'bad!')).rejects.toThrow(
    'Invalid teacher username.',
  );
});

test('missing Web Crypto remains an error outside the explicit LAN test mode', async () => {
  vi.stubGlobal('crypto', undefined);
  vi.stubEnv('DEV', true);
  vi.stubEnv('MODE', 'firebase-emulator');
  await expect(teacherLoginEmail('school-01', 'teacher')).rejects.toThrow(
    'requires Web Crypto',
  );
  vi.stubEnv('DEV', false);
  vi.stubEnv('MODE', 'firebase-emulator-lan-accounts');
  await expect(teacherLoginEmail('school-01', 'teacher')).rejects.toThrow(
    'requires Web Crypto',
  );
});
