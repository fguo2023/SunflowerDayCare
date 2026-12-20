import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, writeBatch } from 'firebase/firestore';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  archiveAndResetAttendance,
  saveAttendance,
} from '../../src/features/attendance/firebaseAttendance';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-absence-window';
const schoolId = 'absence-school';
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
    for (const role of ['ADMIN', 'TEACHER', 'DISPLAY', 'PARENT'])
      batch.set(doc(school, 'members', role), {
        role,
        active: true,
        displayName: `Sample ${role}`,
      });
    batch.set(doc(school, 'settings', 'opening'), {
      openingTime: '00:00',
      closingTime: '23:59',
    });
    batch.set(doc(school, 'students', 'kid'), {
      displayName: 'Sample Kid',
      active: true,
    });
    batch.set(doc(school, 'displayRoster', 'kid'), {
      label: 'Sample K.',
      active: true,
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

test('staff and the display can read the school hours but not change them', async () => {
  for (const role of ['TEACHER', 'DISPLAY', 'ADMIN'])
    await assertSucceeds(getDoc(doc(schoolFor(role), 'settings', 'opening')));
  await assertFails(
    setDoc(doc(schoolFor('DISPLAY'), 'settings', 'opening'), {
      openingTime: '01:00',
      closingTime: '02:00',
    }),
  );
  await assertFails(
    setDoc(doc(schoolFor('TEACHER'), 'settings', 'opening'), {
      openingTime: '01:00',
      closingTime: '02:00',
    }),
  );
  await assertFails(
    getDoc(
      doc(
        environment
          .authenticatedContext('STRANGER', { email_verified: true })
          .firestore(),
        'schools',
        schoolId,
        'settings',
        'opening',
      ),
    ),
  );
});

test('an admin save-and-reset archives today and the display sees the reset time', async () => {
  const teacher = schoolFor('TEACHER');
  await saveAttendance(teacher, day, 'kid', 'in', undefined, 'TEACHER');
  const admin = schoolFor('ADMIN');
  await assertSucceeds(archiveAndResetAttendance(admin, day, 'ADMIN'));

  const display = schoolFor('DISPLAY');
  const control = await assertSucceeds(
    getDoc(doc(display, 'attendanceDays', day)),
  );
  expect(control.data()?.resetAt).toBeDefined();
  // The display cannot read other days' controls or change today's.
  await assertFails(getDoc(doc(display, 'attendanceDays', '2020-01-01')));
  await assertFails(
    setDoc(doc(display, 'attendanceDays', day), {
      generation: 9,
      revision: 9,
    }),
  );
  await assertFails(getDoc(doc(schoolFor('PARENT'), 'attendanceDays', day)));

  let archived: unknown;
  await environment.withSecurityRulesDisabled(async (context) => {
    archived = (
      await getDoc(
        doc(
          context.firestore(),
          'schools',
          schoolId,
          'attendanceDays',
          day,
          'records',
          'kid',
        ),
      )
    ).exists();
  });
  // The live record is cleared: the child shows as not checked in.
  expect(archived).toBe(false);
});
