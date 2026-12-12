import { expect, test } from 'vitest';
import {
  directoryName,
  saveDirectoryEntry,
  updateDirectoryStatus,
} from '../../src/features/admin/demoDirectory';

test('preserves a student record and its inactive status when editing and reactivating it', () => {
  const original = saveDirectoryEntry([], 'student-1', {
    role: 'student',
    firstName: 'Robin',
    lastName: 'Brook',
    classroom: 'Clover Room',
  });
  const inactive = updateDirectoryStatus(original, 'student-1', false);
  const edited = saveDirectoryEntry(inactive, 'student-1', {
    role: 'student',
    firstName: 'Robin',
    lastName: 'Brook',
    classroom: 'Sunflower Room',
  });
  expect(edited).toEqual([
    {
      id: 'student-1',
      role: 'student',
      firstName: 'Robin',
      lastName: 'Brook',
      classroom: 'Sunflower Room',
      active: false,
    },
  ]);
  expect(directoryName(edited[0])).toBe('Robin Brook');
  expect(updateDirectoryStatus(edited, 'student-1', true)[0].active).toBe(true);
});

test('an update cannot change the category of an existing directory record', () => {
  const directory = saveDirectoryEntry([], 'account-1', {
    role: 'teacher',
    name: 'Jamie Rivera',
  });
  expect(directory).toEqual([
    { id: 'account-1', role: 'teacher', name: 'Jamie Rivera', active: true },
  ]);
  expect(
    saveDirectoryEntry(directory, 'account-1', {
      role: 'parent',
      name: 'Jamie Rivera',
      email: 'family@example.test',
    }),
  ).toBe(directory);
});
