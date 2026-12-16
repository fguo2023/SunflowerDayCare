import { expect, test } from 'vitest';
import {
  authorizedDemoStudentIds,
  createDemoDirectory,
  demoParents,
  directoryName,
  saveDirectoryEntry,
  updateDirectoryStatus,
} from '../../src/features/admin/demoDirectory';
import {
  familyChild,
  staffDemoChildren,
} from '../../src/features/pickup/PickupDemo';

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

test('only active parents can select the active students assigned to them', () => {
  const directory = createDemoDirectory([]);
  const linked = saveDirectoryEntry(directory, 'student-2', {
    role: 'student',
    firstName: 'Sample',
    lastName: 'Student',
    classroom: 'Clover Room',
    guardianIds: [demoParents.first.id, 'demo-teacher', demoParents.first.id],
  });
  expect(authorizedDemoStudentIds(linked, demoParents.first.id)).toEqual(
    new Set(['student-2']),
  );
  expect(authorizedDemoStudentIds(linked, demoParents.second.id)).toEqual(
    new Set(),
  );
  const inactiveParent = updateDirectoryStatus(
    linked,
    demoParents.first.id,
    false,
  );
  const inactiveStudent = updateDirectoryStatus(linked, 'student-2', false);
  expect(
    authorizedDemoStudentIds(inactiveParent, demoParents.first.id),
  ).toEqual(new Set());
  expect(
    authorizedDemoStudentIds(inactiveStudent, demoParents.first.id),
  ).toEqual(new Set());
});

test('the three workbench caregivers have the same five test students', () => {
  const directory = createDemoDirectory(
    [familyChild, ...staffDemoChildren],
    'test',
  );
  for (const { id } of Object.values(demoParents)) {
    expect(authorizedDemoStudentIds(directory, id)).toEqual(
      new Set(['avery', 'blair', 'finley', 'harper', 'river']),
    );
  }
});

test('supports four authorized caregivers for one child and revokes each authorization independently', () => {
  const fourthId = 'demo-parent-4';
  const directory = saveDirectoryEntry(createDemoDirectory([]), fourthId, {
    role: 'parent',
    name: 'Demo Grandparent',
    email: 'grandparent@example.test',
  });
  const guardianIds = [
    ...Object.values(demoParents).map(({ id }) => id),
    fourthId,
  ];
  const student = {
    role: 'student' as const,
    firstName: 'Sample',
    lastName: 'Student',
    classroom: 'Sunflower Room',
    guardianIds,
  };
  const linked = saveDirectoryEntry(directory, 'student-1', student);
  for (const id of guardianIds)
    expect(authorizedDemoStudentIds(linked, id)).toEqual(
      new Set(['student-1']),
    );
  const updated = saveDirectoryEntry(linked, 'student-1', {
    ...student,
    guardianIds: guardianIds.slice(0, 3),
  });
  expect(authorizedDemoStudentIds(updated, fourthId)).toEqual(new Set());
  expect(authorizedDemoStudentIds(updated, demoParents.third.id)).toEqual(
    new Set(['student-1']),
  );
});
