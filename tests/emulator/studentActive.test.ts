import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { setStudentActive } from '../../src/features/admin/studentRoster';
import { saveAttendance } from '../../src/features/attendance/firebaseAttendance';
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
    for (const id of ['leaving', 'staying']) {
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

test('only an admin can deactivate a student, and only with the display roster in step', async () => {
  const teacher = schoolFor('TEACHER');
  await assertFails(
    updateDoc(doc(teacher, 'students', 'staying'), { active: false }),
  );
  await assertFails(setStudentActive(teacher, 'staying', false));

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

test('a checked-in child can still be handed off after being deactivated, then restored', async () => {
  const teacher = schoolFor('TEACHER');
  const parent = schoolFor('PARENT');
  const admin = schoolFor('ADMIN');

  await saveAttendance(teacher, day, 'leaving', 'in', undefined, 'TEACHER');
  await submitPickupArrival(parent, day, 'leaving', 'PARENT');

  await assertSucceeds(setStudentActive(admin, 'leaving', false));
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
  await assertSucceeds(setStudentActive(admin, 'leaving', true));
  await assertSucceeds(getDoc(doc(parent, 'students', 'leaving')));
});
