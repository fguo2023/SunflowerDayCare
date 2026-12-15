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
  backfillDisplayClockOut,
  saveAttendance,
  watchDisplayAttendance,
  watchDisplayClockOuts,
} from '../../src/features/attendance/firebaseAttendance';
import { loadAttendanceMonth } from '../../src/features/attendance/EmulatorAttendanceReports';
import {
  saveOpeningTime,
  watchOpeningTime,
} from '../../src/features/admin/schoolOpeningTime';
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
  const displayDb = environment
    .authenticatedContext('DISPLAY', { email_verified: true })
    .firestore();
  const displaySchool = doc(displayDb, 'schools', schoolId);
  const clockOut = doc(
    displaySchool,
    'displayClockOutDays',
    day,
    'records',
    'cycle',
  );
  await backfillDisplayClockOut(adminSchool, day, 'cycle');
  expect((await getDocFromServer(clockOut)).data()?.clockOutAt.toMillis()).toBe(
    2000,
  );
  const updates = vi.fn();
  const errors = vi.fn();
  const stopClockOuts = watchDisplayClockOuts(
    displaySchool,
    day,
    ['cycle'],
    updates,
    errors,
  );
  await vi.waitFor(() =>
    expect(updates).toHaveBeenLastCalledWith(new Map([['cycle', 2000]])),
  );
  await expect(
    getDocFromServer(
      doc(parentSchool, 'displayClockOutDays', day, 'records', 'cycle'),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    setDoc(doc(adminSchool, 'displayClockOutDays', day, 'records', 'cycle'), {
      clockOutAt: Timestamp.fromMillis(3000),
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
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
  expect((await getDocFromServer(clockOut)).data()?.clockOutAt.toMillis()).toBe(
    2000,
  );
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
  const lastClockOut = (await getDocFromServer(clockOut))
    .data()
    ?.clockOutAt.toMillis();
  expect(lastClockOut).toBeGreaterThan(2000);
  await vi.waitFor(() =>
    expect(updates).toHaveBeenLastCalledWith(
      new Map([['cycle', lastClockOut]]),
    ),
  );
  expect(errors).not.toHaveBeenCalled();
  stopClockOuts();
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
          doc(school, 'displayClockOutDays', day, 'records', 'inactive'),
        ),
      ).rejects.toMatchObject({ code: 'permission-denied' });
      await expect(
        getDocsFromServer(
          collection(school, 'displayClockOutDays', day, 'records'),
        ),
      ).rejects.toMatchObject({ code: 'permission-denied' });
      await expect(
        getDocFromServer(
          doc(school, 'displayClockOutDays', '2000-01-01', 'records', 'active'),
        ),
      ).rejects.toMatchObject({ code: 'permission-denied' });
      await expect(
        setDoc(doc(school, 'displayClockOutDays', day, 'records', 'active'), {
          clockOutAt: Timestamp.now(),
        }),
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

test('only the school administrator may read the last 365 school days of attendance', async () => {
  const date = new Date(`${day}T00:00:00Z`);
  const dateBefore = (days: number) => {
    const copy = new Date(date);
    copy.setUTCDate(copy.getUTCDate() - days);
    return copy.toISOString().slice(0, 10);
  };
  await environment.withSecurityRulesDisabled(async (context) => {
    for (const dateId of [dateBefore(364), dateBefore(365), dateBefore(-1)]) {
      await setDoc(
        doc(
          context.firestore(),
          'schools',
          schoolId,
          'attendanceDays',
          dateId,
          'records',
          'sample',
        ),
        {
          firstClockInAt: Timestamp.now(),
          clockInAt: Timestamp.now(),
          clockOutAt: null,
        },
      );
    }
  });
  const db = (role: string) =>
    environment
      .authenticatedContext(role, { email_verified: true })
      .firestore();
  const records = (role: string, dateId: string) =>
    collection(
      db(role),
      'schools',
      schoolId,
      'attendanceDays',
      dateId,
      'records',
    );
  expect(
    (await getDocsFromServer(records('ADMIN', dateBefore(364)))).size,
  ).toBe(1);
  const report = await loadAttendanceMonth(
    doc(db('ADMIN'), 'schools', schoolId),
    dateBefore(364).slice(0, 7),
    day,
  );
  expect(report[dateBefore(364)]?.sample?.clockInAt).toEqual(
    expect.any(Number),
  );
  expect(report[dateBefore(365)]).toBeUndefined();
  for (const role of ['TEACHER', 'PARENT', 'DISPLAY']) {
    await expect(
      getDocsFromServer(records(role, dateBefore(1))),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  }
  for (const dateId of [dateBefore(365), dateBefore(-1)]) {
    await expect(
      getDocsFromServer(records('ADMIN', dateId)),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  }
  await expect(
    getDocsFromServer(
      collection(
        db('ADMIN'),
        'schools',
        'another-school',
        'attendanceDays',
        day,
        'records',
      ),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
});

test('only an active school administrator may save the parent-visible pickup address', async () => {
  const db = (role: string) =>
    environment
      .authenticatedContext(role, { email_verified: true })
      .firestore();
  const setting = (role: string) =>
    doc(db(role), 'schools', schoolId, 'settings', 'pickup');
  await setDoc(setting('ADMIN'), {
    address: '123 Synthetic Street\nExample City',
  });

  expect((await getDocFromServer(setting('PARENT'))).data()).toEqual({
    address: '123 Synthetic Street\nExample City',
  });
  await expect(
    setDoc(setting('PARENT'), { address: 'Changed' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    setDoc(setting('ADMIN'), { address: '   ' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    setDoc(setting('ADMIN'), { address: 'Valid', extra: true }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    getDocFromServer(
      doc(db('ADMIN'), 'schools', 'another-school', 'settings', 'pickup'),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
});

test('opening time is saved only by an active school administrator without changing check-in', async () => {
  const db = (role: string) =>
    environment
      .authenticatedContext(role, { email_verified: true })
      .firestore();
  const adminSchool = doc(db('ADMIN'), 'schools', schoolId);
  const setting = (role: string) =>
    doc(db(role), 'schools', schoolId, 'settings', 'opening');
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(doc(school, 'members', 'INACTIVE'), {
      role: 'ADMIN',
      active: false,
    });
    batch.set(doc(school, 'students', 'opening-test'), {
      displayName: 'Sample Student',
      active: true,
    });
    batch.set(doc(school, 'displayRoster', 'opening-test'), {
      label: 'Sample S.',
      active: true,
    });
    await batch.commit();
  });
  await saveOpeningTime(adminSchool, '23:59');
  expect((await getDocFromServer(setting('ADMIN'))).data()).toEqual({
    openingTime: '23:59',
  });
  const updates = vi.fn();
  const errors = vi.fn();
  const stop = watchOpeningTime(adminSchool, updates, errors);
  try {
    await vi.waitFor(() => expect(updates).toHaveBeenLastCalledWith('23:59'));
    await saveOpeningTime(adminSchool, '08:30');
    await vi.waitFor(() => expect(updates).toHaveBeenLastCalledWith('08:30'));
    expect(errors).not.toHaveBeenCalled();
  } finally {
    stop();
  }
  for (const role of ['TEACHER', 'PARENT', 'DISPLAY', 'INACTIVE']) {
    await expect(getDocFromServer(setting(role))).rejects.toMatchObject({
      code: 'permission-denied',
    });
    await expect(
      setDoc(setting(role), { openingTime: '09:00' }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  }
  await expect(
    getDocFromServer(
      doc(
        environment.unauthenticatedContext().firestore(),
        'schools',
        schoolId,
        'settings',
        'opening',
      ),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  for (const value of ['24:00', '12:60', '9:00', '']) {
    await expect(
      setDoc(setting('ADMIN'), { openingTime: value }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  }
  await expect(
    setDoc(setting('ADMIN'), { openingTime: '09:00', extra: true }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    getDocFromServer(
      doc(db('ADMIN'), 'schools', 'another-school', 'settings', 'opening'),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await saveAttendance(
    doc(db('TEACHER'), 'schools', schoolId),
    day,
    'opening-test',
    'in',
    undefined,
    'TEACHER',
  );
  expect(
    (
      await getDocFromServer(
        doc(adminSchool, 'attendanceDays', day, 'records', 'opening-test'),
      )
    ).exists(),
  ).toBe(true);
});
