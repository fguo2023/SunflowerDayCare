import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  runTransaction,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import {
  createStudent,
  renameStudent,
  setStudentActive,
} from '../../src/features/admin/studentRoster';
import { updateTeacher } from '../../src/features/admin/teacherAccess';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';
import { watchAttendanceActivity } from '../../src/features/attendance/firebaseAttendanceActivity';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

let environment: RulesTestEnvironment;
const schoolId = 'sample-management-school';
const day = schoolDayAt(Date.now());
const denied = { code: 'permission-denied' };

const schoolFor = (uid: string) =>
  doc(
    environment.authenticatedContext(uid, { email_verified: true }).firestore(),
    'schools',
    schoolId,
  );

beforeAll(async () => {
  const [host, port] = (
    process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
  ).split(':');
  environment = await initializeTestEnvironment({
    projectId: 'demo-sunflower-management-activity',
    firestore: {
      host,
      port: Number(port),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const school = doc(db, 'schools', schoolId);
    const batch = writeBatch(db);
    batch.set(school, { active: true, name: 'Sample School' });
    for (const role of ['ADMIN', 'TEACHER', 'PARENT', 'DISPLAY'])
      batch.set(doc(school, 'members', role), {
        role,
        active: true,
        displayName: `Sample ${role}`,
      });
    batch.set(doc(db, 'schools', 'other-school'), { active: true });
    batch.set(doc(db, 'schools', 'other-school', 'members', 'OTHER_ADMIN'), {
      role: 'ADMIN',
      active: true,
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

test('student and teacher operations have immutable, verified historical names and school-scoped visibility', async () => {
  const admin = schoolFor('ADMIN');
  const events = collection(admin, 'managementActivityDays', day, 'events');
  const student = await createStudent(
    admin,
    'ADMIN',
    'Sample Original',
    'Sample Preferred',
  );
  const bypass = writeBatch(admin.firestore);
  bypass.update(student, { displayName: 'Unlogged name' });
  bypass.set(doc(admin, 'displayRoster', student.id), {
    label: 'Sample P.',
    active: true,
  });
  await expect(bypass.commit()).rejects.toMatchObject(denied);
  await expect(
    runTransaction(admin.firestore, async (transaction) => {
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'student-renamed',
        subjectId: student.id,
        name: 'Invented',
        preferredName: '',
        previousName: 'Sample Original',
        previousPreferredName: 'Sample Preferred',
      });
    }),
  ).rejects.toMatchObject(denied);

  await renameStudent(
    admin,
    'ADMIN',
    student.id,
    'Sample Renamed',
    'Sample Preferred',
  );
  await setStudentActive(admin, 'ADMIN', student.id, false);
  await setStudentActive(admin, 'ADMIN', student.id, true);
  await setStudentActive(admin, 'ADMIN', student.id, false, true, day);
  const metadata = (
    await getDocFromServer(doc(admin, 'studentRosterMetadata', student.id))
  ).data();
  expect(metadata?.graduatedOn).toBe(day);
  expect(metadata?.createdAt).toBeDefined();

  const teacher = doc(admin, 'teacherRoster', 'sample-teacher');
  await runTransaction(admin.firestore, async (transaction) => {
    transaction.set(teacher, { displayName: 'Sample Original Teacher' });
    writeManagementActivity(transaction, admin, 'ADMIN', {
      kind: 'teacher-added',
      subjectId: teacher.id,
      name: 'Sample Original Teacher',
    });
  });
  // Administrators no longer rename teachers (owner, 2026-12-25).
  await expect(
    updateDoc(teacher, { displayName: 'Sample Renamed Teacher' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await updateTeacher(admin, 'ADMIN', teacher.id, 'delete');

  const saved = await getDocsFromServer(events);
  expect(saved.docs.map((event) => event.data().kind).sort()).toEqual(
    [
      'student-enrolled',
      'student-renamed',
      'student-deactivated',
      'student-restored',
      'student-graduated',
      'teacher-added',
      'teacher-deleted',
    ].sort(),
  );
  const renamed = saved.docs.find(
    (event) => event.data().kind === 'student-renamed',
  )!;
  expect(renamed.data()).toMatchObject({
    previousName: 'Sample Original',
    name: 'Sample Renamed',
    actorUid: 'ADMIN',
  });
  expect(
    saved.docs.find((event) => event.data().kind === 'teacher-deleted')?.data()
      .name,
  ).toBe('Sample Original Teacher');
  await expect(
    updateDoc(renamed.ref, { name: 'Changed history' }),
  ).rejects.toMatchObject(denied);
  await expect(deleteDoc(renamed.ref)).rejects.toMatchObject(denied);
  for (const role of ['PARENT', 'TEACHER', 'DISPLAY', 'OTHER_ADMIN'])
    await expect(
      getDocsFromServer(
        collection(schoolFor(role), 'managementActivityDays', day, 'events'),
      ),
    ).rejects.toMatchObject(denied);
  await expect(
    getDocsFromServer(
      collection(admin, 'managementActivityDays', '2000-01-01', 'events'),
    ),
  ).rejects.toMatchObject(denied);

  const updates = vi.fn(),
    errors = vi.fn();
  const stop = watchAttendanceActivity(admin, day, updates, errors);
  try {
    await vi.waitFor(
      () =>
        expect(updates).toHaveBeenLastCalledWith(
          expect.arrayContaining([
            expect.objectContaining({
              kind: 'student-graduated',
              management: expect.objectContaining({ name: 'Sample Renamed' }),
            }),
            expect.objectContaining({
              kind: 'teacher-deleted',
              management: expect.objectContaining({
                name: 'Sample Original Teacher',
              }),
            }),
          ]),
        ),
      { timeout: 5000 },
    );
    expect(errors).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});
