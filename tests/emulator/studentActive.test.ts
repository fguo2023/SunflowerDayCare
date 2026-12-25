import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';
import {
  createStudent,
  renameStudent,
  setStudentActive,
} from '../../src/features/admin/studentRoster';
import { studentDisplayLabel } from '../../src/features/attendance/studentDisplayLabel';
import { saveAttendance } from '../../src/features/attendance/firebaseAttendance';
import { createInactivityLoader } from '../../src/features/attendance/studentInactivity';
import { submitPickupArrival } from '../../src/features/pickup/firebasePickupRequests';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-student-active';
const schoolId = 'active-school';
const day = schoolDayAt(Date.now());
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment;

function schoolFor(uid: string) {
  const db = environment
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  return doc(db, 'schools', schoolId);
}

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true, parentEnrollmentOpen: true });
    for (const [uid, role] of [
      ['ADMIN', 'ADMIN'],
      ['TEACHER', 'TEACHER'],
      ['PARENT', 'PARENT'],
    ])
      batch.set(doc(school, 'members', uid), {
        role,
        active: true,
        displayName: `Sample ${role}`,
      });
    for (const id of ['leaving', 'staying', 'renaming', 'graduating']) {
      batch.set(doc(school, 'students', id), {
        displayName: `Sample ${id}`,
        active: true,
      });
      batch.set(doc(school, 'displayRoster', id), {
        label: `Sample ${id}`,
        active: true,
      });
      batch.set(doc(school, 'guardians', id, 'grants', 'PARENT'), {
        authorized: true,
        relationship: 'guardian',
      });
    }
    await batch.commit();
  });
});

async function readAsOwner(...path: string[]) {
  let data: DocumentData | undefined;
  await environment.withSecurityRulesDisabled(async (context) => {
    const [collection, id, ...rest] = path;
    data = (
      await getDoc(
        doc(context.firestore(), 'schools', schoolId, collection, id, ...rest),
      )
    ).data();
  });
  return data;
}

afterAll(async () => {
  await environment?.cleanup();
});

test('reports read school-scoped status events after restore, even across month boundaries', async () => {
  const admin = schoolFor('ADMIN');
  const student = await createStudent(admin, 'ADMIN', 'Sample pause');
  const start = new Date(Date.parse(day) - 42 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(school.firestore);
    for (const [date, kind] of [
      [start, 'student-deactivated'],
      [day, 'student-restored'],
    ]) {
      batch.set(
        doc(school, 'managementActivityDays', date, 'events', 'test-status'),
        {
          kind,
          subjectId: student.id,
          at: new Date(`${date}T17:30:00Z`),
          actorUid: 'ADMIN',
        },
      );
    }
    await batch.commit();
  });
  const read = createInactivityLoader(admin, day);
  const history = await read(start.slice(0, 7));
  expect(history(student.id, start)).toBe(true);
  expect(history(student.id, day)).toBe(false);
  expect(history('staying', start)).toBe(false);
  for (const uid of ['TEACHER', 'PARENT', 'OUTSIDER'])
    await assertFails(
      createInactivityLoader(schoolFor(uid), day)(day.slice(0, 7)),
    );
});

test('only an admin can deactivate a student, and only with the display roster in step', async () => {
  const teacher = schoolFor('TEACHER');
  await assertFails(
    updateDoc(doc(teacher, 'students', 'staying'), { active: false }),
  );
  await assertFails(setStudentActive(teacher, 'TEACHER', 'staying', false));

  const admin = schoolFor('ADMIN');
  // The display roster must change in the same write.
  await assertFails(
    updateDoc(doc(admin, 'students', 'staying'), { active: false }),
  );
  // Status and name cannot change together.
  await assertFails(
    updateDoc(doc(admin, 'students', 'staying'), {
      active: false,
      displayName: 'Renamed',
    }),
  );
  await assertFails(
    updateDoc(doc(admin, 'students', 'staying'), { active: 'no' }),
  );
});

test('a new student may carry an optional enrollment day, and only a plain date', async () => {
  const admin = schoolFor('ADMIN');
  const student = await createStudent(
    admin,
    'ADMIN',
    'Sample Enrolled',
    '',
    '2025-09-02',
  );
  expect(await readAsOwner('studentRosterMetadata', student.id)).toMatchObject({
    enrolledOn: '2025-09-02',
  });

  const addDirect = (enrolledOn: unknown) =>
    runTransaction(admin.firestore, async (transaction) => {
      const next = doc(collection(admin, 'students'));
      transaction.set(next, { displayName: 'Sample Direct', active: true });
      transaction.set(doc(admin, 'displayRoster', next.id), {
        label: studentDisplayLabel('Sample Direct'),
        active: true,
      });
      transaction.set(doc(admin, 'studentRosterMetadata', next.id), {
        createdAt: serverTimestamp(),
        enrolledOn,
      });
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'student-enrolled',
        subjectId: next.id,
        name: 'Sample Direct',
        preferredName: '',
      });
    });
  await assertSucceeds(addDirect('2026-01-05'));
  await assertFails(addDirect('2026-01-05T08:00'));
  await assertFails(addDirect('next week'));
  await assertFails(addDirect(serverTimestamp()));
});

test('graduation stores the chosen day, accepts only a plain date and cannot be undone', async () => {
  const admin = schoolFor('ADMIN');
  // A malformed day never reaches the server through the app.
  await expect(
    setStudentActive(admin, 'ADMIN', 'graduating', false, true, 'June 12'),
  ).rejects.toThrow();

  const directGraduate = (graduatedOn: unknown) =>
    runTransaction(admin.firestore, async (transaction) => {
      transaction.update(doc(admin, 'students', 'graduating'), {
        active: false,
      });
      transaction.set(doc(admin, 'displayRoster', 'graduating'), {
        label: studentDisplayLabel('Sample graduating'),
        active: false,
      });
      transaction.set(
        doc(admin, 'studentRosterMetadata', 'graduating'),
        { graduatedAt: serverTimestamp(), graduatedOn },
        { merge: true },
      );
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'student-graduated',
        subjectId: 'graduating',
        name: 'Sample graduating',
        preferredName: '',
      });
    });
  await assertFails(directGraduate('2026-06-12T10:00'));
  await assertFails(directGraduate(12));

  await assertSucceeds(
    setStudentActive(admin, 'ADMIN', 'graduating', false, true, '2026-06-12'),
  );
  expect(
    await readAsOwner('studentRosterMetadata', 'graduating'),
  ).toMatchObject({ graduatedOn: '2026-06-12' });
  // The day cannot be changed afterwards on its own.
  await assertFails(
    updateDoc(doc(admin, 'studentRosterMetadata', 'graduating'), {
      graduatedOn: '2020-01-01',
    }),
  );

  // Graduation is final: neither the app nor a direct write can restore.
  await expect(
    setStudentActive(admin, 'ADMIN', 'graduating', true),
  ).rejects.toThrow();
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      transaction.update(doc(admin, 'students', 'graduating'), {
        active: true,
      });
      transaction.set(doc(admin, 'displayRoster', 'graduating'), {
        label: studentDisplayLabel('Sample graduating'),
        active: true,
      });
      transaction.update(doc(admin, 'studentRosterMetadata', 'graduating'), {
        graduatedAt: deleteField(),
        graduatedOn: deleteField(),
      });
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'student-restored',
        subjectId: 'graduating',
        name: 'Sample graduating',
        preferredName: '',
      });
    }),
  );
  // Even leaving the graduation record in place, the student stays inactive.
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      transaction.update(doc(admin, 'students', 'graduating'), {
        active: true,
      });
      transaction.set(doc(admin, 'displayRoster', 'graduating'), {
        label: studentDisplayLabel('Sample graduating'),
        active: true,
      });
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'student-restored',
        subjectId: 'graduating',
        name: 'Sample graduating',
        preferredName: '',
      });
    }),
  );
  expect((await readAsOwner('students', 'graduating'))?.active).toBe(false);
  expect(
    await readAsOwner('studentRosterMetadata', 'graduating'),
  ).toMatchObject({ graduatedOn: '2026-06-12' });
});

test('an inactive student cannot be renamed, even by an admin writing directly', async () => {
  const admin = schoolFor('ADMIN');
  // Skip the client check and send the rename transaction straight to the rules.
  const directRename = (name: string, previousName: string, active: boolean) =>
    runTransaction(admin.firestore, async (transaction) => {
      transaction.update(doc(admin, 'students', 'renaming'), {
        displayName: name,
      });
      transaction.set(doc(admin, 'displayRoster', 'renaming'), {
        label: studentDisplayLabel(name),
        active,
      });
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'student-renamed',
        subjectId: 'renaming',
        name,
        preferredName: '',
        previousName,
        previousPreferredName: '',
      });
    });
  // The same write succeeds while the student is active.
  await assertSucceeds(directRename('Sample renamed', 'Sample renaming', true));
  await assertSucceeds(setStudentActive(admin, 'ADMIN', 'renaming', false));

  await expect(
    renameStudent(admin, 'ADMIN', 'renaming', 'Sample again'),
  ).rejects.toThrow();
  await assertFails(directRename('Sample again', 'Sample renamed', false));
  expect((await readAsOwner('students', 'renaming'))?.displayName).toBe(
    'Sample renamed',
  );
});

test('a checked-in child can still be handed off after being deactivated, then restored', async () => {
  const teacher = schoolFor('TEACHER');
  const parent = schoolFor('PARENT');
  const admin = schoolFor('ADMIN');

  await saveAttendance(teacher, day, 'leaving', 'in', undefined, 'TEACHER');
  await submitPickupArrival(parent, day, 'leaving', 'PARENT');

  await assertSucceeds(setStudentActive(admin, 'ADMIN', 'leaving', false));
  const after = await getDoc(doc(admin, 'students', 'leaving'));
  expect(after.data()?.active).toBe(false);
  expect(await readAsOwner('displayRoster', 'leaving')).toEqual({
    label: 'Sample l.',
    active: false,
  });

  // Parents can no longer read the child or report an arrival.
  await assertFails(getDoc(doc(parent, 'students', 'leaving')));
  await assertFails(
    getDoc(
      doc(
        environment
          .authenticatedContext('DISPLAY', { email_verified: true })
          .firestore(),
        'schools',
        schoolId,
        'displayRoster',
        'leaving',
      ),
    ),
  );

  // The existing handoff still completes.
  const record = await readAsOwner('attendanceDays', day, 'records', 'leaving');
  await assertSucceeds(
    saveAttendance(
      teacher,
      day,
      'leaving',
      'out',
      { clockInAt: (record?.clockInAt as Timestamp).toMillis() },
      'TEACHER',
    ),
  );
  expect(await readAsOwner('activePickups', 'leaving')).toBeUndefined();

  // No new check-in while inactive.
  const checkedOut = await readAsOwner(
    'attendanceDays',
    day,
    'records',
    'leaving',
  );
  await expect(
    saveAttendance(
      teacher,
      day,
      'leaving',
      'in',
      {
        clockInAt: (checkedOut?.clockInAt as Timestamp).toMillis(),
        clockOut: {
          at: (checkedOut?.clockOutAt as Timestamp).toMillis(),
          method: 'manual',
        },
      },
      'TEACHER',
    ),
  ).rejects.toThrow();
  // The deactivation time is server-stamped and cannot be forged on its own.
  expect(
    (await readAsOwner('studentRosterMetadata', 'leaving'))?.deactivatedAt,
  ).toBeDefined();
  await assertFails(
    updateDoc(doc(admin, 'studentRosterMetadata', 'leaving'), {
      deactivatedAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(setStudentActive(admin, 'ADMIN', 'leaving', true));
  await assertSucceeds(getDoc(doc(parent, 'students', 'leaving')));
  expect(
    (await readAsOwner('studentRosterMetadata', 'leaving'))?.deactivatedAt,
  ).toBeUndefined();
});
