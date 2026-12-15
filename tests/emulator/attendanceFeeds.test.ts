import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import {
  saveAttendance,
  watchDisplayAttendance,
} from '../../src/features/attendance/firebaseAttendance';
import {
  hasPickupReopened,
  submitPickupArrival,
} from '../../src/features/pickup/firebasePickupRequests';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-attendance-feeds';
const schoolId = 'sample-school';
const day = schoolDayAt(Date.now());
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment;

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const school = doc(db, 'schools', schoolId);
    const batch = writeBatch(db);
    batch.set(school, { active: true });
    for (const role of ['ADMIN', 'TEACHER', 'DISPLAY', 'PARENT']) {
      batch.set(doc(school, 'members', role), { role, active: true });
    }
    batch.set(doc(school, 'students', 'cycle'), {
      displayName: 'Sample Cycle',
      active: true,
    });
    batch.set(doc(school, 'guardians', 'cycle', 'grants', 'PARENT'), {
      authorized: true,
      relationship: 'parent',
    });
    batch.set(doc(school, 'displayRoster', 'cycle'), {
      label: 'Sample C.',
      active: true,
    });
    batch.set(doc(school, 'attendanceDays', day, 'records', 'cycle'), {
      firstClockInAt: Timestamp.fromMillis(1000),
      clockInAt: Timestamp.fromMillis(1000),
      clockOutAt: Timestamp.fromMillis(2000),
    });
    batch.set(doc(school, 'displayAttendanceDays', day, 'records', 'cycle'), {
      status: 'pickedUp',
    });
    batch.set(doc(school, 'pickupRequests', 'completed'), {
      day,
      studentId: 'cycle',
      guardianUid: 'PARENT',
      status: 'completed',
      completedAt: Timestamp.fromMillis(2000),
    });
    batch.set(doc(school, 'displayRoster', 'active'), {
      label: 'Sample A.',
      active: true,
    });
    batch.set(doc(school, 'displayRoster', 'inactive'), {
      label: 'Sample I.',
      active: false,
    });
    batch.set(doc(school, 'displayRoster', 'absent'), {
      label: 'Sample B.',
      active: true,
    });
    for (const studentId of ['active', 'inactive']) {
      batch.set(
        doc(school, 'displayAttendanceDays', day, 'records', studentId),
        { status: 'checkedIn' },
      );
    }
    batch.set(doc(school, 'activePickups', 'active'), {
      day,
      studentId: 'active',
      requestId: 'sample-request',
      label: 'Sample A.',
      status: 'arrived',
      arrivedAt: Timestamp.now(),
    });
    await batch.commit();
  });
});

test('a parent can plan another pickup only after staff check the child in again', async () => {
  const parentDb = environment
    .authenticatedContext('PARENT', { email_verified: true })
    .firestore();
  const adminDb = environment
    .authenticatedContext('ADMIN', { email_verified: true })
    .firestore();
  const parentSchool = doc(parentDb, 'schools', schoolId);
  const adminSchool = doc(adminDb, 'schools', schoolId);
  const status = doc(
    parentSchool,
    'displayAttendanceDays',
    day,
    'records',
    'cycle',
  );
  expect((await getDocFromServer(status)).data()).toEqual({
    status: 'pickedUp',
  });
  expect(await hasPickupReopened(parentSchool, day, 'cycle', 'completed')).toBe(
    false,
  );
  await expect(
    submitPickupArrival(parentSchool, day, 'cycle', 'Sample Cycle', 'PARENT'),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    getDocFromServer(
      doc(parentSchool, 'attendanceDays', day, 'records', 'cycle'),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    getDocsFromServer(
      collection(parentSchool, 'displayAttendanceDays', day, 'records'),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    getDocFromServer(
      doc(
        parentSchool,
        'displayAttendanceDays',
        '2000-01-01',
        'records',
        'cycle',
      ),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    getDocFromServer(
      doc(parentSchool, 'displayAttendanceDays', day, 'records', 'active'),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });

  await saveAttendance(
    adminSchool,
    day,
    'cycle',
    'in',
    {
      firstClockInAt: 1000,
      clockInAt: 1000,
      clockOut: { at: 2000, method: 'manual' },
    },
    'ADMIN',
  );
  expect((await getDocFromServer(status)).data()).toEqual({
    status: 'checkedIn',
  });
  expect(await hasPickupReopened(parentSchool, day, 'cycle', 'completed')).toBe(
    true,
  );
  await submitPickupArrival(
    parentSchool,
    day,
    'cycle',
    'Sample Cycle',
    'PARENT',
  );
  const attendance = (
    await getDocFromServer(
      doc(adminSchool, 'attendanceDays', day, 'records', 'cycle'),
    )
  ).data()!;
  await saveAttendance(
    adminSchool,
    day,
    'cycle',
    'out',
    { clockInAt: attendance.clockInAt.toMillis() },
    'ADMIN',
  );
  expect((await getDocFromServer(status)).data()).toEqual({
    status: 'pickedUp',
  });
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(
        context.firestore(),
        'schools',
        schoolId,
        'guardians',
        'cycle',
        'grants',
        'PARENT',
      ),
      { authorized: false, relationship: 'parent' },
    );
  });
  await expect(getDocFromServer(status)).rejects.toMatchObject({
    code: 'permission-denied',
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

test('school staff and display can subscribe to their current-day feeds', async () => {
  for (const role of ['ADMIN', 'TEACHER', 'DISPLAY']) {
    const db = environment
      .authenticatedContext(role, { email_verified: true })
      .firestore();
    const school = doc(db, 'schools', schoolId);
    const pickups = await getDocsFromServer(
      query(collection(school, 'activePickups'), where('day', '==', day)),
    );
    expect(pickups.docs.map((item) => item.id)).toEqual(['active']);
    if (role === 'DISPLAY') {
      const updates = vi.fn();
      const errors = vi.fn();
      const emptyUpdates = vi.fn();
      const stopEmpty = watchDisplayAttendance(
        school,
        day,
        [],
        emptyUpdates,
        errors,
      );
      expect(emptyUpdates).toHaveBeenCalledWith({});
      stopEmpty();
      const stop = watchDisplayAttendance(
        school,
        day,
        ['active', 'absent'],
        updates,
        errors,
      );
      try {
        await vi.waitFor(() =>
          expect(updates).toHaveBeenLastCalledWith({
            active: { firstClockInAt: 1, clockInAt: 1 },
          }),
        );
        await environment.withSecurityRulesDisabled(async (context) => {
          await setDoc(
            doc(
              context.firestore(),
              'schools',
              schoolId,
              'displayAttendanceDays',
              day,
              'records',
              'active',
            ),
            { status: 'pickedUp' },
          );
        });
        await vi.waitFor(() =>
          expect(updates).toHaveBeenLastCalledWith({
            active: {
              firstClockInAt: 1,
              clockInAt: 1,
              clockOut: { at: 2, method: 'manual' },
            },
          }),
        );
        expect(errors).not.toHaveBeenCalled();
      } finally {
        stop();
      }
      await expect(
        getDocsFromServer(
          collection(school, 'displayAttendanceDays', day, 'records'),
        ),
      ).rejects.toMatchObject({ code: 'permission-denied' });
      await expect(
        getDocFromServer(
          doc(school, 'displayAttendanceDays', day, 'records', 'inactive'),
        ),
      ).rejects.toMatchObject({ code: 'permission-denied' });
      await expect(
        getDocFromServer(
          doc(
            db,
            'schools',
            'another-school',
            'displayAttendanceDays',
            day,
            'records',
            'active',
          ),
        ),
      ).rejects.toMatchObject({ code: 'permission-denied' });
      await expect(
        setDoc(doc(school, 'displayAttendanceDays', day, 'records', 'active'), {
          status: 'pickedUp',
        }),
      ).rejects.toMatchObject({ code: 'permission-denied' });
    }
  }
});
