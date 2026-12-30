import { readFileSync } from 'node:fs';
import { emptyCalendar } from '../../src/features/admin/schoolCalendar';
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
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import {
  archiveAndResetAttendance,
  backfillDisplayAttendanceTimes,
  saveAttendance,
  watchDisplayAttendance,
  watchDisplayAttendanceTimes,
} from '../../src/features/attendance/firebaseAttendance';
import { loadAttendanceMonth } from '../../src/features/attendance/EmulatorAttendanceReports';
import { watchAttendanceActivity } from '../../src/features/attendance/firebaseAttendanceActivity';
import { saveAttendanceCorrection } from '../../src/features/attendance/AttendanceArchiveCorrections';
import {
  deleteSchoolPickupLocation,
  saveSchoolPickupLocation,
  watchSchoolPickupLocation,
} from '../../src/features/admin/schoolAddress';
import {
  saveOpeningTime,
  watchOpeningTime,
} from '../../src/features/admin/schoolOpeningTime';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';
import {
  saveTeacherNote,
  updateTeacher,
} from '../../src/features/admin/teacherAccess';
import {
  createStudent,
  renameStudent,
} from '../../src/features/admin/studentRoster';
import {
  linkParentStudent,
  readParentChildren,
  submitParentApplication,
} from '../../src/features/pickup/parentAccountData';
import { updateParentPhone } from '../../src/features/pickup/parentContact';
import {
  cancelPickupArrival,
  hasPickupReopened,
  submitPickupArrival,
} from '../../src/features/pickup/firebasePickupRequests';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-attendance-feeds';
const schoolId = 'sample-school';
const resetSchoolId = 'reset-school';
const raceSchoolId = 'race-school';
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
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const school = doc(db, 'schools', schoolId);
    const batch = writeBatch(db);
    batch.set(school, { active: true, parentEnrollmentOpen: true });
    const otherSchool = doc(db, 'schools', 'other-school');
    batch.set(otherSchool, { active: true, parentEnrollmentOpen: true });
    batch.set(doc(otherSchool, 'members', 'OTHER_ADMIN'), {
      role: 'ADMIN',
      active: true,
    });
    for (const role of ['ADMIN', 'TEACHER', 'DISPLAY', 'PARENT']) {
      batch.set(doc(school, 'members', role), { role, active: true });
    }
    batch.set(doc(school, 'members', 'TEACHER_2'), {
      role: 'TEACHER',
      active: true,
    });
    batch.set(doc(school, 'students', 'concurrent-check-in'), {
      displayName: 'Sample Concurrent',
      active: true,
    });
    batch.set(doc(school, 'displayRoster', 'concurrent-check-in'), {
      label: 'Sample C.',
      active: true,
    });
    const resetSchool = doc(db, 'schools', resetSchoolId);
    batch.set(resetSchool, { active: true, parentEnrollmentOpen: true });
    for (const role of ['ADMIN', 'TEACHER']) {
      batch.set(doc(resetSchool, 'members', role), { role, active: true });
    }
    batch.set(doc(resetSchool, 'students', 'reset-student'), {
      displayName: 'Sample Reset',
      active: true,
    });
    batch.set(doc(resetSchool, 'displayRoster', 'reset-student'), {
      label: 'Sample R.',
      active: true,
    });
    batch.set(
      doc(resetSchool, 'attendanceDays', day, 'records', 'reset-student'),
      {
        firstClockInAt: Timestamp.fromMillis(1000),
        clockInAt: Timestamp.fromMillis(1000),
        clockOutAt: null,
      },
    );
    batch.set(
      doc(
        resetSchool,
        'displayAttendanceDays',
        day,
        'records',
        'reset-student',
      ),
      { status: 'checkedIn' },
    );
    batch.set(doc(resetSchool, 'activePickups', 'reset-student'), {
      day,
      requestId: 'reset-request',
      studentId: 'reset-student',
      label: 'Sample R.',
      status: 'arrived',
      arrivedAt: Timestamp.fromMillis(1500),
    });
    batch.set(doc(resetSchool, 'pickupRequests', 'reset-request'), {
      day,
      studentId: 'reset-student',
      guardianUid: 'PARENT',
      status: 'arrived',
      arrivedAt: Timestamp.fromMillis(1500),
    });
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

test('staff reset archives attendance atomically, advances its generation, and retains pickup history', async () => {
  const adminDb = environment
    .authenticatedContext('ADMIN', { email_verified: true })
    .firestore();
  const teacherDb = environment
    .authenticatedContext('TEACHER', { email_verified: true })
    .firestore();
  const school = doc(teacherDb, 'schools', resetSchoolId);
  const adminSchool = doc(adminDb, 'schools', resetSchoolId);
  const attendance = doc(
    school,
    'attendanceDays',
    day,
    'records',
    'reset-student',
  );
  const control = doc(school, 'attendanceDays', day);
  const archive = doc(
    adminSchool,
    'attendanceArchives',
    day,
    'records',
    'g0_reset-student',
  );
  await getDocFromServer(control);
  await getDocFromServer(
    doc(school, 'displayClockOutDays', day, 'records', 'reset-student'),
  );

  await expect(
    setDoc(archive, {
      studentId: 'reset-student',
      generation: 0,
      firstClockInAt: Timestamp.fromMillis(1000),
      clockInAt: Timestamp.fromMillis(1000),
      clockOutAt: null,
      archivedAt: Timestamp.now(),
      archiveSource: 'manual-reset',
      capturedRevision: 0,
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(deleteDoc(attendance)).rejects.toMatchObject({
    code: 'permission-denied',
  });

  await archiveAndResetAttendance(school, day, 'TEACHER');

  expect((await getDocFromServer(attendance)).exists()).toBe(false);
  expect((await getDocFromServer(control)).data()).toMatchObject({
    generation: 1,
    revision: 1,
    resetBy: 'TEACHER',
  });
  expect((await getDocFromServer(archive)).data()).toMatchObject({
    studentId: 'reset-student',
    generation: 0,
    firstClockInAt: Timestamp.fromMillis(1000),
    clockInAt: Timestamp.fromMillis(1000),
    clockOutAt: null,
    archiveSource: 'manual-reset',
    capturedRevision: 0,
  });
  expect(
    (
      await getDocFromServer(doc(adminSchool, 'attendanceArchives', day))
    ).data(),
  ).toMatchObject({
    archiveSource: 'manual-reset',
    archivedBy: 'TEACHER',
  });
  // Teachers read today's archived records, which their save freezes
  // (owner, 2026-12-25); earlier days stay administrator-only.
  expect(
    (
      await getDocsFromServer(
        collection(school, 'attendanceArchives', day, 'records'),
      )
    ).size,
  ).toBe(1);
  await expect(
    updateDoc(control, { generation: 7, revision: 7 }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  expect(
    (
      await getDocFromServer(
        doc(school, 'displayAttendanceDays', day, 'records', 'reset-student'),
      )
    ).exists(),
  ).toBe(false);
  expect(
    (
      await getDocFromServer(doc(school, 'activePickups', 'reset-student'))
    ).exists(),
  ).toBe(true);
  expect(
    (
      await getDocFromServer(doc(school, 'pickupRequests', 'reset-request'))
    ).data()?.status,
  ).toBe('arrived');

  // A reset alone does not save the day: today's report waits for a save.
  const report = await loadAttendanceMonth(adminSchool, day.slice(0, 7), day);
  expect(report[day]?.['reset-student']).toBeUndefined();
  await saveAttendance(
    school,
    day,
    'reset-student',
    'in',
    undefined,
    'TEACHER',
  );
  await archiveAndResetAttendance(adminSchool, day, 'ADMIN');
  expect(
    (
      await getDocFromServer(
        doc(
          adminSchool,
          'attendanceArchives',
          day,
          'records',
          'g1_reset-student',
        ),
      )
    ).data()?.generation,
  ).toBe(1);
});

test('simultaneous teacher check-ins commit once and direct duplicate writes are rejected', async () => {
  const firstDb = environment
    .authenticatedContext('TEACHER', { email_verified: true })
    .firestore();
  const secondDb = environment
    .authenticatedContext('TEACHER_2', { email_verified: true })
    .firestore();
  const firstSchool = doc(firstDb, 'schools', schoolId);
  const secondSchool = doc(secondDb, 'schools', schoolId);
  const studentId = 'concurrent-check-in';
  const results = await Promise.allSettled([
    saveAttendance(firstSchool, day, studentId, 'in', undefined, 'TEACHER'),
    saveAttendance(secondSchool, day, studentId, 'in', undefined, 'TEACHER_2'),
  ]);
  expect(
    results.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1);
  expect(results.filter((result) => result.status === 'rejected')).toHaveLength(
    1,
  );
  const record = doc(firstSchool, 'attendanceDays', day, 'records', studentId);
  const saved = (await getDocFromServer(record)).data();
  expect(saved?.clockInAt).toBeInstanceOf(Timestamp);
  expect(saved?.firstClockInAt.toMillis()).toBe(saved?.clockInAt.toMillis());
  expect(saved?.clockOutAt).toBeNull();
  await expect(
    setDoc(doc(secondSchool, 'attendanceDays', day, 'records', studentId), {
      firstClockInAt: saved?.firstClockInAt,
      clockInAt: serverTimestamp(),
      clockOutAt: null,
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  expect((await getDocFromServer(record)).data()?.clockInAt.toMillis()).toBe(
    saved?.clockInAt.toMillis(),
  );
});

test('staff can complete two separate pickups and an inconsistent request cannot partially sign out', async () => {
  const schoolId = 'queue-checkout';
  const studentIds = ['first-child', 'second-child', 'missing-request'];
  const clockInAt = Timestamp.fromMillis(1_000);
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(school.firestore);
    batch.set(school, { active: true });
    batch.set(doc(school, 'members', 'TEACHER'), {
      active: true,
      role: 'TEACHER',
    });
    batch.set(doc(school, 'attendanceDays', day), {
      generation: 0,
      revision: 1,
    });
    for (const studentId of studentIds) {
      batch.set(doc(school, 'students', studentId), {
        active: true,
        displayName: 'Sample Student',
      });
      batch.set(doc(school, 'displayRoster', studentId), {
        active: true,
        label: 'Sample S.',
      });
      batch.set(doc(school, 'attendanceDays', day, 'records', studentId), {
        firstClockInAt: clockInAt,
        clockInAt,
        clockOutAt: null,
      });
      batch.set(
        doc(school, 'displayAttendanceDays', day, 'records', studentId),
        { status: 'checkedIn' },
      );
      batch.set(doc(school, 'activePickups', studentId), {
        day,
        studentId,
        requestId: studentId,
        label: 'Sample S.',
        status: 'arrived',
        arrivedAt: clockInAt,
      });
      if (studentId !== 'missing-request') {
        batch.set(doc(school, 'pickupRequests', studentId), {
          day,
          studentId,
          guardianUid: 'PARENT',
          status: 'arrived',
          arrivedAt: clockInAt,
        });
      }
    }
    await batch.commit();
  });
  const db = environment
    .authenticatedContext('TEACHER', { email_verified: true })
    .firestore();
  const school = doc(db, 'schools', schoolId);
  const checkout = (studentId: string) =>
    saveAttendance(
      school,
      day,
      studentId,
      'out',
      { clockInAt: clockInAt.toMillis() },
      'TEACHER',
    );

  await Promise.all(studentIds.slice(0, 2).map(checkout));
  for (const studentId of studentIds.slice(0, 2)) {
    expect(
      (await getDocFromServer(doc(school, 'pickupRequests', studentId))).data(),
    ).toMatchObject({ status: 'completed', completedBy: 'TEACHER' });
    expect(
      (
        await getDocFromServer(doc(school, 'activePickups', studentId))
      ).exists(),
    ).toBe(false);
  }
  await expect(checkout('missing-request')).rejects.toBeDefined();
  expect(
    (
      await getDocFromServer(
        doc(school, 'attendanceDays', day, 'records', 'missing-request'),
      )
    ).data()?.clockOutAt,
  ).toBeNull();
  expect(
    (
      await getDocFromServer(doc(school, 'activePickups', 'missing-request'))
    ).exists(),
  ).toBe(true);
});

test('a classroom reset preserves all twelve attendance records and clears their display projections', async () => {
  const schoolPath = ['schools', 'classroom-reset'] as const;
  const ids = Array.from({ length: 12 }, (_, index) => `student-${index}`);
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), ...schoolPath);
    const batch = writeBatch(school.firestore);
    batch.set(school, { active: true });
    batch.set(doc(school, 'members', 'TEACHER'), {
      active: true,
      role: 'TEACHER',
    });
    batch.set(doc(school, 'members', 'ADMIN'), { active: true, role: 'ADMIN' });
    batch.set(doc(school, 'attendanceDays', day), {
      generation: 0,
      revision: 12,
    });
    for (const id of ids) {
      batch.set(doc(school, 'attendanceDays', day, 'records', id), {
        firstClockInAt: Timestamp.fromMillis(1000),
        clockInAt: Timestamp.fromMillis(1000),
        clockOutAt: Timestamp.fromMillis(2000),
      });
      batch.set(doc(school, 'displayAttendanceDays', day, 'records', id), {
        status: 'pickedUp',
      });
      batch.set(doc(school, 'displayClockOutDays', day, 'records', id), {
        clockOutAt: Timestamp.fromMillis(2000),
      });
    }
    await batch.commit();
  });
  const admin = environment
    .authenticatedContext('ADMIN', { email_verified: true })
    .firestore();
  const teacher = environment
    .authenticatedContext('TEACHER', { email_verified: true })
    .firestore();
  const school = doc(teacher, ...schoolPath);
  await archiveAndResetAttendance(school, day, 'TEACHER');
  const records = await getDocsFromServer(
    collection(doc(admin, ...schoolPath), 'attendanceArchives', day, 'records'),
  );
  expect(records.size).toBe(12);
  expect(
    (
      await getDocsFromServer(
        collection(school, 'attendanceDays', day, 'records'),
      )
    ).empty,
  ).toBe(true);
  for (const id of ids) {
    expect(
      (
        await getDocFromServer(
          doc(school, 'displayClockOutDays', day, 'records', id),
        )
      ).exists(),
    ).toBe(false);
  }
});

test('only the same-school administrator can append an audited correction without changing the archived check-in', async () => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  const archiveDay = date.toISOString().slice(0, 10);
  const inAt = Timestamp.fromDate(new Date(`${archiveDay}T17:00:00Z`));
  const outAt = Timestamp.fromDate(new Date(`${archiveDay}T19:00:00Z`));
  const recordId = 'g0_audit-student';
  await environment.withSecurityRulesDisabled(async (context) => {
    const archive = doc(
      context.firestore(),
      'schools',
      schoolId,
      'attendanceArchives',
      archiveDay,
    );
    await setDoc(archive, { archiveSource: 'manual-reset', generation: 0 });
    await setDoc(doc(archive, 'records', recordId), {
      studentId: 'audit-student',
      generation: 0,
      firstClockInAt: inAt,
      clockInAt: inAt,
      clockOutAt: null,
    });
  });
  const schoolFor = (uid: string) =>
    doc(
      environment
        .authenticatedContext(uid, { email_verified: true })
        .firestore(),
      'schools',
      schoolId,
    );
  const admin = schoolFor('ADMIN');
  for (const uid of ['TEACHER', 'DISPLAY', 'PARENT', 'OTHER_ADMIN']) {
    await expect(
      saveAttendanceCorrection(
        schoolFor(uid),
        archiveDay,
        recordId,
        outAt,
        'Verified handoff',
        uid,
      ),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  }
  await expect(
    saveAttendanceCorrection(
      admin,
      archiveDay,
      recordId,
      Timestamp.now(),
      'Wrong day',
      'ADMIN',
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    saveAttendanceCorrection(
      admin,
      archiveDay,
      recordId,
      outAt,
      'Invalid actor',
      'TEACHER',
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await saveAttendanceCorrection(
    admin,
    archiveDay,
    recordId,
    outAt,
    'Verified handoff',
    'ADMIN',
  );
  const archive = doc(admin, 'attendanceArchives', archiveDay);
  const correction = doc(archive, 'corrections', recordId);
  expect((await getDocFromServer(correction)).data()).toMatchObject({
    clockOutAt: outAt,
    recordedBy: 'ADMIN',
    reason: 'Verified handoff',
    recordedAt: expect.any(Timestamp),
  });
  await expect(
    updateDoc(correction, { reason: 'Changed reason' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(deleteDoc(correction)).rejects.toMatchObject({
    code: 'permission-denied',
  });
  expect(
    (await getDocFromServer(doc(archive, 'records', recordId))).data()
      ?.clockOutAt,
  ).toBeNull();
  const report = await loadAttendanceMonth(admin, archiveDay.slice(0, 7), day);
  expect(report[archiveDay]?.['audit-student']?.clockOut?.at).toBe(
    outAt.toMillis(),
  );
});

test('today’s report stays on the scheduled snapshot after a manual reset', async () => {
  const schoolPath = ['schools', 'frozen-report'] as const;
  const inAt = Timestamp.fromMillis(1000);
  const scheduledAt = Timestamp.fromMillis(2000);
  const outAt = Timestamp.fromMillis(3000);
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), ...schoolPath);
    const batch = writeBatch(school.firestore);
    batch.set(school, { active: true });
    batch.set(doc(school, 'members', 'ADMIN'), { active: true, role: 'ADMIN' });
    const archive = doc(school, 'attendanceArchives', day);
    const record = {
      studentId: 'sample',
      generation: 0,
      firstClockInAt: inAt,
      clockInAt: inAt,
      clockOutAt: null,
    };
    batch.set(archive, {
      archiveSource: 'manual-reset',
      scheduledAt,
      frozen: true,
    });
    batch.set(doc(archive, 'scheduledRecords', 'g0_sample'), record);
    batch.set(doc(archive, 'records', 'g0_sample'), {
      ...record,
      clockOutAt: outAt,
    });
    batch.set(doc(archive, 'records', 'g1_late'), {
      ...record,
      studentId: 'late',
      generation: 1,
    });
    batch.set(doc(archive, 'corrections', 'g0_sample'), {
      clockOutAt: outAt,
      recordedAt: outAt,
    });
    await batch.commit();
  });
  const admin = environment
    .authenticatedContext('ADMIN', { email_verified: true })
    .firestore();
  const school = doc(admin, ...schoolPath);
  const currentReport = await loadAttendanceMonth(school, day.slice(0, 7), day);
  expect(currentReport[day]).toEqual({
    sample: { firstClockInAt: 1000, clockInAt: 1000 },
  });
});

test('a concurrent check-in is either archived by reset or remains live in the next generation', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', raceSchoolId);
    await setDoc(school, { active: true });
    await setDoc(doc(school, 'members', 'ADMIN'), {
      active: true,
      role: 'ADMIN',
    });
    await setDoc(doc(school, 'members', 'TEACHER'), {
      active: true,
      role: 'TEACHER',
    });
    await setDoc(doc(school, 'students', 'race-student'), {
      displayName: 'Sample Race',
      active: true,
    });
    await setDoc(doc(school, 'displayRoster', 'race-student'), {
      label: 'Sample R.',
      active: true,
    });
  });
  const firstDb = environment
    .authenticatedContext('TEACHER', { email_verified: true })
    .firestore();
  const secondDb = environment
    .authenticatedContext('ADMIN', { email_verified: true })
    .firestore();
  const firstSchool = doc(firstDb, 'schools', raceSchoolId);
  const secondSchool = doc(secondDb, 'schools', raceSchoolId);
  const results = await Promise.allSettled([
    saveAttendance(
      firstSchool,
      day,
      'race-student',
      'in',
      undefined,
      'TEACHER',
    ),
    archiveAndResetAttendance(secondSchool, day, 'ADMIN'),
  ]);
  expect(
    results.map((result) => result.status),
    results
      .map((result) =>
        result.status === 'rejected' ? String(result.reason) : '',
      )
      .join('\n'),
  ).toEqual(['fulfilled', 'fulfilled']);

  const live = await getDocFromServer(
    doc(firstSchool, 'attendanceDays', day, 'records', 'race-student'),
  );
  const control = await getDocFromServer(
    doc(firstSchool, 'attendanceDays', day),
  );
  expect(control.data()?.generation).toBe(1);
  if (live.exists()) {
    expect(live.data().clockInAt).toBeInstanceOf(Timestamp);
  } else {
    expect(
      (
        await getDocFromServer(
          doc(
            secondSchool,
            'attendanceArchives',
            day,
            'records',
            'g0_race-student',
          ),
        )
      ).data()?.clockInAt,
    ).toBeInstanceOf(Timestamp);
  }
});

test('only the school administrator can read contacts and edit parents’ phone numbers and contact emails', async () => {
  const uid = 'NEW_PARENT';
  const email = 'synthetic-parent@example.test';
  const parentDb = environment
    .authenticatedContext(uid, {
      email,
      email_verified: false,
    })
    .firestore();
  const adminDb = environment
    .authenticatedContext('ADMIN', { email_verified: true })
    .firestore();
  const teacherDb = environment
    .authenticatedContext('TEACHER', { email_verified: true })
    .firestore();
  const otherDb = environment
    .authenticatedContext('OTHER_ADMIN', { email_verified: true })
    .firestore();
  const anonymousDb = environment.unauthenticatedContext().firestore();
  const otherParentDb = environment
    .authenticatedContext('PARENT', { email_verified: true })
    .firestore();
  const parentSchool = doc(parentDb, 'schools', schoolId);
  const adminSchool = doc(adminDb, 'schools', schoolId);
  const contact = (db: typeof parentDb) =>
    doc(db, 'schools', schoolId, 'parentContacts', uid);
  await expect(
    setDoc(doc(parentSchool, 'parentApplications', uid), {
      displayName: 'Sample Parent',
      email,
      status: 'pending',
      submittedAt: serverTimestamp(),
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await submitParentApplication(
    parentSchool,
    uid,
    'Sample Parent',
    email,
    {
      email: 'synthetic-contact@example.test',
      phone: '000-000-0000',
    },
    undefined,
    { childNames: 'Sample Child' },
  );
  expect((await getDocFromServer(contact(adminDb))).data()?.phone).toBe(
    '000-000-0000',
  );
  await expect(getDocFromServer(contact(teacherDb))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(
    setDoc(doc(teacherDb, 'schools', schoolId, 'parentContacts', 'TEACHER'), {
      email: '',
      phone: '000-000-0000',
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(getDocFromServer(contact(otherDb))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(getDocFromServer(contact(anonymousDb))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(getDocFromServer(contact(otherParentDb))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  // While the parent waits, too (owner, 2026-12-26); not another school's
  // administrator.
  await expect(
    updateParentPhone(doc(otherDb, 'schools', schoolId), uid, '000-000-0009'),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await updateParentPhone(adminSchool, uid, '000-000-0002');
  expect((await getDocFromServer(contact(adminDb))).data()?.phone).toBe(
    '000-000-0002',
  );
  await expect(
    updateDoc(contact(parentDb), { phone: '  ' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await linkParentStudent(adminSchool, uid, 'cycle', 'ADMIN');
  await updateParentPhone(adminSchool, uid, '000-000-0001');
  expect((await getDocFromServer(contact(parentDb))).data()).toEqual({
    email: 'synthetic-contact@example.test',
    phone: '000-000-0001',
  });
  // The administrator may also correct a linked parent's contact email
  // (owner, 2026-12-25).
  await updateDoc(contact(adminDb), { email: 'changed@example.test' });
  await expect(
    updateDoc(contact(adminDb), { email: 'changed' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    updateDoc(contact(otherDb), { phone: '000-000-0002' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await environment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(
      doc(context.firestore(), 'schools', schoolId, 'members', uid),
      { active: false },
    );
  });
  await expect(getDocFromServer(contact(parentDb))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(
    updateDoc(contact(parentDb), { phone: '000-000-0002' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
});

test('preferred student names are synchronized and only administrators can change them', async () => {
  const adminDb = environment
    .authenticatedContext('ADMIN', { email_verified: true })
    .firestore();
  const parentDb = environment
    .authenticatedContext('PARENT', { email_verified: true })
    .firestore();
  const displayDb = environment
    .authenticatedContext('DISPLAY', { email_verified: true })
    .firestore();
  const teacherDb = environment
    .authenticatedContext('TEACHER', { email_verified: true })
    .firestore();
  const adminSchool = doc(adminDb, 'schools', schoolId);
  const parentSchool = doc(parentDb, 'schools', schoolId);
  const student = await createStudent(
    adminSchool,
    'ADMIN',
    'Sample English',
    'Sunny Lane',
  );

  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(
        context.firestore(),
        'schools',
        schoolId,
        'guardians',
        student.id,
        'grants',
        'PARENT',
      ),
      { authorized: true, relationship: 'parent' },
    );
  });
  expect(await readParentChildren(parentSchool, [student.id])).toEqual([
    { id: student.id, name: 'Sunny Lane' },
  ]);
  const display = doc(
    displayDb,
    'schools',
    schoolId,
    'displayRoster',
    student.id,
  );
  expect((await getDocFromServer(display)).data()?.label).toBe('Sunny L.');
  const requestId = await submitPickupArrival(
    parentSchool,
    day,
    student.id,
    'PARENT',
  );
  expect(
    (
      await getDocFromServer(doc(parentSchool, 'activePickups', student.id))
    ).data()?.label,
  ).toBe('Sunny L.');
  await cancelPickupArrival(parentSchool, student.id, requestId, 'PARENT');
  await expect(
    updateDoc(doc(teacherDb, 'schools', schoolId, 'students', student.id), {
      preferredName: 'Unauthorized',
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    updateDoc(student, { preferredName: 'No matching projection' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });

  await renameStudent(adminSchool, 'ADMIN', student.id, 'Sample English', '');
  expect(await readParentChildren(parentSchool, [student.id])).toEqual([
    { id: student.id, name: 'Sample English' },
  ]);
  expect((await getDocFromServer(display)).data()?.label).toBe('Sample E.');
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
  await backfillDisplayAttendanceTimes(adminSchool, day, 'cycle');
  expect((await getDocFromServer(clockOut)).data()?.clockOutAt.toMillis()).toBe(
    2000,
  );
  const updates = vi.fn();
  const errors = vi.fn();
  const stopClockOuts = watchDisplayAttendanceTimes(
    displaySchool,
    day,
    ['cycle'],
    updates,
    errors,
  );
  await vi.waitFor(() =>
    expect(updates).toHaveBeenLastCalledWith(
      new Map([['cycle', { clockInAt: 1000, clockOutAt: 2000 }]]),
    ),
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
    submitPickupArrival(parentSchool, day, 'cycle', 'PARENT'),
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
  await submitPickupArrival(parentSchool, day, 'cycle', 'PARENT');
  const attendance = (
    await getDocFromServer(
      doc(adminSchool, 'attendanceDays', day, 'records', 'cycle'),
    )
  ).data()!;
  expect((await getDocFromServer(clockOut)).data()?.clockInAt).toEqual(
    attendance.clockInAt,
  );
  const control = doc(adminSchool, 'attendanceDays', day);
  const revision = (await getDocFromServer(control)).data()!.revision;
  const adminTimes = doc(
    adminSchool,
    'displayClockOutDays',
    day,
    'records',
    'cycle',
  );
  for (const invalid of [
    {
      clockInAt: Timestamp.fromMillis(1000),
      clockOutAt: Timestamp.fromMillis(2000),
    },
    { clockInAt: attendance.clockInAt, clockOutAt: Timestamp.fromMillis(3000) },
    {
      clockInAt: attendance.clockInAt,
      clockOutAt: Timestamp.fromMillis(2000),
      firstClockInAt: Timestamp.fromMillis(1000),
    },
  ]) {
    const batch = writeBatch(adminDb);
    batch.update(control, { revision: revision + 1 });
    batch.set(adminTimes, invalid);
    await expect(batch.commit()).rejects.toMatchObject({
      code: 'permission-denied',
    });
  }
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
      new Map([
        [
          'cycle',
          {
            clockInAt: attendance.clockInAt.toMillis(),
            clockOutAt: lastClockOut,
          },
        ],
      ]),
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

test('the display receives confirmed attendance without waiting for an unreadable student', async () => {
  const db = environment
    .authenticatedContext('DISPLAY', { email_verified: true })
    .firestore();
  const school = doc(db, 'schools', schoolId);
  const updates = vi.fn();
  const errors = vi.fn();
  const stop = watchDisplayAttendance(
    school,
    day,
    ['active', 'inactive', 'absent'],
    updates,
    errors,
    { progressive: true },
  );
  try {
    await vi.waitFor(() => {
      expect(updates).toHaveBeenLastCalledWith(
        { active: { firstClockInAt: 1, clockInAt: 1 } },
        new Set(['active', 'absent']),
      );
      expect(errors).toHaveBeenCalledOnce();
    });
  } finally {
    stop();
  }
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
    await setDoc(
      doc(
        context.firestore(),
        'schools',
        schoolId,
        'attendanceArchives',
        dateBefore(364),
        'records',
        'g0_sample',
      ),
      {
        studentId: 'sample',
        generation: 0,
        firstClockInAt: Timestamp.fromMillis(1000),
        clockInAt: Timestamp.fromMillis(1000),
        clockOutAt: null,
        archivedAt: Timestamp.now(),
        archiveSource: 'scheduled',
        capturedRevision: 0,
      },
    );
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
  await saveSchoolPickupLocation(
    doc(db('ADMIN'), 'schools', schoolId),
    'ADMIN',
    {
      address: '123 Synthetic Street\nExample City',
    },
  );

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

test('the admin activity log combines live punches and saved history within the school', async () => {
  const activitySchool = 'activity-school';
  const studentId = 'activity-student';
  const previous = new Date(`${day}T00:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  const yesterday = previous.toISOString().slice(0, 10);
  const oldCheckIn = Date.parse(`${yesterday}T17:00:00Z`);
  const oldClockOut = oldCheckIn + 3_600_000;
  const oldReset = oldCheckIn + 1_800_000;
  const oldCorrection = oldCheckIn + 7_200_000;
  const oldArchive = oldCheckIn + 10_800_000;
  const reference = (uid: string) =>
    doc(
      environment
        .authenticatedContext(uid, { email_verified: true })
        .firestore(),
      'schools',
      activitySchool,
    );
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const school = doc(db, 'schools', activitySchool);
    const batch = writeBatch(db);
    batch.set(school, { active: true });
    for (const role of ['ADMIN', 'TEACHER', 'PARENT', 'DISPLAY']) {
      batch.set(doc(school, 'members', role), { role, active: true });
    }
    batch.set(doc(school, 'students', studentId), {
      displayName: 'Sample Activity',
      active: true,
    });
    batch.set(doc(school, 'displayRoster', studentId), {
      label: 'Sample A.',
      active: true,
    });
    const originalPunch = {
      firstClockInAt: Timestamp.fromMillis(oldCheckIn),
      clockInAt: Timestamp.fromMillis(oldCheckIn),
      clockOutAt: null,
    };
    batch.set(doc(school, 'attendanceDays', yesterday, 'records', studentId), {
      ...originalPunch,
      clockOutAt: Timestamp.fromMillis(oldClockOut),
    });
    const archive = doc(school, 'attendanceArchives', yesterday);
    batch.set(archive, { scheduledAt: Timestamp.fromMillis(oldArchive) });
    const recordId = `g0_${studentId}`;
    batch.set(doc(archive, 'records', recordId), {
      ...originalPunch,
      studentId,
      generation: 0,
      archiveSource: 'manual-reset',
      archivedAt: Timestamp.fromMillis(oldReset),
    });
    batch.set(doc(archive, 'corrections', recordId), {
      clockOutAt: Timestamp.fromMillis(oldClockOut),
      recordedAt: Timestamp.fromMillis(oldCorrection),
    });
    await batch.commit();
  });

  const adminSchool = reference('ADMIN');
  const history = vi.fn();
  const live = vi.fn();
  const errors = vi.fn();
  const stopHistory = watchAttendanceActivity(
    adminSchool,
    yesterday,
    history,
    errors,
  );
  const stopLive = watchAttendanceActivity(adminSchool, day, live, errors);
  try {
    await vi.waitFor(
      () =>
        expect(history).toHaveBeenLastCalledWith([
          { kind: 'archive', at: oldArchive },
          { kind: 'correction', at: oldCorrection, studentId },
          { kind: 'clock-out', at: oldClockOut, studentId },
          { kind: 'reset', at: oldReset },
          { kind: 'check-in', at: oldCheckIn, studentId },
        ]),
      { timeout: 5000 },
    );
    await vi.waitFor(() => expect(live).toHaveBeenLastCalledWith([]), {
      timeout: 5000,
    });
    await saveAttendance(adminSchool, day, studentId, 'in', undefined, 'ADMIN');
    const dailyRecord = doc(
      adminSchool,
      'attendanceDays',
      day,
      'records',
      studentId,
    );
    const checkIn = (await getDocFromServer(dailyRecord))
      .data()
      ?.clockInAt.toMillis();
    await vi.waitFor(() =>
      expect(live).toHaveBeenLastCalledWith([
        { kind: 'check-in', at: checkIn, studentId },
      ]),
    );
    await saveAttendance(
      adminSchool,
      day,
      studentId,
      'out',
      { clockInAt: checkIn },
      'ADMIN',
    );
    const clockOut = (await getDocFromServer(dailyRecord))
      .data()
      ?.clockOutAt.toMillis();
    await vi.waitFor(() =>
      expect(live).toHaveBeenLastCalledWith([
        { kind: 'clock-out', at: clockOut, studentId },
        { kind: 'check-in', at: checkIn, studentId },
      ]),
    );
    expect(errors).not.toHaveBeenCalled();
  } finally {
    stopLive();
    stopHistory();
  }

  for (const uid of ['TEACHER', 'PARENT', 'DISPLAY', 'OTHER_ADMIN']) {
    const activity = vi.fn();
    const denied = vi.fn();
    const stop = watchAttendanceActivity(reference(uid), day, activity, denied);
    try {
      await vi.waitFor(() => expect(denied).toHaveBeenCalled(), {
        timeout: 5000,
      });
      expect(
        activity.mock.calls.every(([events]) => events === undefined),
      ).toBe(true);
    } finally {
      stop();
    }
  }
});

test('only the school administrator edits the pickup location and the approved parent receives updates', async () => {
  const schoolFor = (uid: string, verified = true) =>
    doc(
      environment
        .authenticatedContext(uid, { email_verified: verified })
        .firestore(),
      'schools',
      schoolId,
    );
  const pickupSetting = (uid: string) =>
    doc(schoolFor(uid), 'settings', 'pickup');
  const adminSchool = schoolFor('ADMIN');
  const original = { address: '1 Sample Lane, Example City, CA 90000' };
  const changed = {
    address: '2 Sample Lane, Example City, CA 90000',
    coordinates: { latitude: 34.05, longitude: -118.24 },
    mapConfirmed: true,
  };
  const unverified = {
    address: '3 Sample Lane, Example City, unknown',
    addressFields: {
      street: '3 Sample Lane',
      city: 'Example City',
      state: '',
      postalCode: 'unknown',
    },
  };
  await saveSchoolPickupLocation(adminSchool, 'ADMIN', original);
  const updates = vi.fn();
  const errors = vi.fn();
  const stop = watchSchoolPickupLocation(schoolFor('PARENT'), updates, errors);
  try {
    await vi.waitFor(() => expect(updates).toHaveBeenLastCalledWith(original));
    await saveSchoolPickupLocation(adminSchool, 'ADMIN', changed);
    await vi.waitFor(() => expect(updates).toHaveBeenLastCalledWith(changed));
    for (const role of ['PARENT', 'TEACHER', 'DISPLAY', 'OTHER_ADMIN']) {
      await expect(setDoc(pickupSetting(role), changed)).rejects.toMatchObject({
        code: 'permission-denied',
      });
    }
    for (const role of ['TEACHER', 'DISPLAY', 'OTHER_ADMIN']) {
      await expect(getDocFromServer(pickupSetting(role))).rejects.toMatchObject(
        { code: 'permission-denied' },
      );
    }
    await expect(
      getDocFromServer(doc(schoolFor('PARENT', false), 'settings', 'pickup')),
    ).rejects.toMatchObject({ code: 'permission-denied' });
    for (const invalid of [
      { ...changed, address: '   ' },
      { ...changed, mapConfirmed: 'yes' },
      { ...changed, coordinates: { latitude: 34.05 } },
      { ...changed, coordinates: { latitude: 91, longitude: 0 } },
      { ...changed, coordinates: { latitude: 0, longitude: -181 } },
      {
        ...changed,
        coordinates: { ...changed.coordinates, provider: 'example' },
      },
      { ...changed, extra: true },
      { ...unverified, address: 'Unrelated address' },
      {
        ...unverified,
        addressFields: { ...unverified.addressFields, postalCode: 90000 },
      },
      {
        ...unverified,
        addressFields: { ...unverified.addressFields, extra: true },
      },
    ]) {
      await expect(
        setDoc(pickupSetting('ADMIN'), invalid),
      ).rejects.toMatchObject({ code: 'permission-denied' });
    }
    await saveSchoolPickupLocation(adminSchool, 'ADMIN', unverified);
    await vi.waitFor(() =>
      expect(updates).toHaveBeenLastCalledWith(unverified),
    );
    for (const role of ['PARENT', 'TEACHER', 'DISPLAY', 'OTHER_ADMIN']) {
      await expect(deleteDoc(pickupSetting(role))).rejects.toMatchObject({
        code: 'permission-denied',
      });
    }
    await expect(
      deleteSchoolPickupLocation(adminSchool, 'ADMIN', changed),
    ).rejects.toThrow();
    await deleteSchoolPickupLocation(adminSchool, 'ADMIN', unverified);
    await vi.waitFor(() =>
      expect(updates).toHaveBeenLastCalledWith({ address: '' }),
    );
    expect((await getDocFromServer(pickupSetting('ADMIN'))).exists()).toBe(
      false,
    );
    expect(errors).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

test('only an active school administrator can add and list teacher roster names without granting roles', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const batch = writeBatch(context.firestore());
    batch.set(
      doc(
        context.firestore(),
        'schools',
        schoolId,
        'members',
        'INACTIVE_TEACHER_ADMIN',
      ),
      {
        role: 'ADMIN',
        active: false,
      },
    );
    batch.set(doc(context.firestore(), 'schools', 'inactive-teacher-school'), {
      active: false,
    });
    batch.set(
      doc(
        context.firestore(),
        'schools',
        'inactive-teacher-school',
        'members',
        'ADMIN',
      ),
      {
        role: 'ADMIN',
        active: true,
      },
    );
    await batch.commit();
  });
  const db = (uid: string) =>
    environment.authenticatedContext(uid, { email_verified: true }).firestore();
  const roster = (uid: string) =>
    collection(db(uid), 'schools', schoolId, 'teacherRoster');
  const teacher = doc(roster('ADMIN'), 'sample-teacher');
  const adminSchool = doc(teacher.firestore, 'schools', schoolId);
  await expect(
    setDoc(teacher, { displayName: 'Sample Teacher' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await runTransaction(teacher.firestore, async (transaction) => {
    transaction.set(teacher, { displayName: 'Sample Teacher' });
    writeManagementActivity(transaction, adminSchool, 'ADMIN', {
      kind: 'teacher-added',
      subjectId: teacher.id,
      name: 'Sample Teacher',
    });
  });
  expect((await getDocFromServer(teacher)).data()).toEqual({
    displayName: 'Sample Teacher',
  });
  expect(
    (await getDocsFromServer(roster('ADMIN'))).docs.map((entry) => entry.id),
  ).toContain('sample-teacher');

  for (const uid of [
    'TEACHER',
    'PARENT',
    'DISPLAY',
    'OTHER_ADMIN',
    'INACTIVE_TEACHER_ADMIN',
  ]) {
    await expect(getDocsFromServer(roster(uid))).rejects.toMatchObject({
      code: 'permission-denied',
    });
    await expect(
      setDoc(doc(roster(uid), 'unauthorized'), { displayName: 'Sample Other' }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  }
  const anonymous = collection(
    environment.unauthenticatedContext().firestore(),
    'schools',
    schoolId,
    'teacherRoster',
  );
  await expect(getDocsFromServer(anonymous)).rejects.toMatchObject({
    code: 'permission-denied',
  });
  const unverified = environment
    .authenticatedContext('ADMIN', { email_verified: false })
    .firestore();
  await expect(
    getDocsFromServer(
      collection(unverified, 'schools', schoolId, 'teacherRoster'),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    getDocsFromServer(
      collection(
        db('ADMIN'),
        'schools',
        'inactive-teacher-school',
        'teacherRoster',
      ),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  for (const value of [
    { displayName: '' },
    { displayName: '   ' },
    { displayName: 'x'.repeat(101) },
    { displayName: 'Sample Teacher', role: 'TEACHER' },
  ]) {
    await expect(
      setDoc(doc(roster('ADMIN'), 'invalid'), value),
    ).rejects.toMatchObject({
      code: 'permission-denied',
    });
  }
  // Administrators no longer rename teachers; they keep a private note.
  await expect(
    updateDoc(teacher, { displayName: 'Changed' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await saveTeacherNote(adminSchool, teacher.id, '  Sample note  ');
  expect((await getDocFromServer(teacher)).data()?.note).toBe('Sample note');
  await expect(
    updateDoc(teacher, { note: 'x'.repeat(51) }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await updateDoc(teacher, { note: 'x'.repeat(50) });
  await expect(
    updateDoc(teacher, { note: 'Sample', displayName: 'Changed' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await saveTeacherNote(adminSchool, teacher.id, '');
  expect((await getDocFromServer(teacher)).data()?.note).toBeUndefined();
  await updateTeacher(adminSchool, 'ADMIN', teacher.id, 'delete');
  expect((await getDocFromServer(teacher)).exists()).toBe(false);
  await expect(
    setDoc(doc(db('ADMIN'), 'schools', schoolId, 'members', 'sample-teacher'), {
      displayName: 'Sample Teacher',
      role: 'TEACHER',
      active: true,
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    getDocFromServer(
      doc(
        db('sample-teacher'),
        'schools',
        schoolId,
        'students',
        'concurrent-check-in',
      ),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
});

test('school hours use exact Los Angeles boundaries including daylight saving transitions', async () => {
  const rules = readFileSync('firestore.rules', 'utf8').replace(
    '    match /schools/{schoolId} {',
    `    match /hoursBoundaryTests/{id} {
      allow get: if schoolHoursAt(resource.data.at, resource.data.opening, resource.data.closing);
    }
    match /schools/{schoolId} {`,
  );
  const boundaryEnvironment = await initializeTestEnvironment({
    projectId: 'demo-sunflower-hours-boundaries',
    firestore: { host: emulatorHost, port: Number(emulatorPort), rules },
  });
  const cases = [
    {
      at: '2026-12-15T16:29:59Z',
      opening: '08:30',
      closing: '18:00',
      allowed: false,
    },
    {
      at: '2026-12-15T16:30:00Z',
      opening: '08:30',
      closing: '18:00',
      allowed: true,
    },
    {
      at: '2026-12-16T01:59:59Z',
      opening: '08:30',
      closing: '18:00',
      allowed: true,
    },
    {
      at: '2026-12-16T02:00:00Z',
      opening: '08:30',
      closing: '18:00',
      allowed: false,
    },
    {
      at: '2026-07-15T15:30:00Z',
      opening: '08:30',
      closing: '18:00',
      allowed: true,
    },
    {
      at: '2026-03-08T09:59:59Z',
      opening: '02:30',
      closing: '04:00',
      allowed: false,
    },
    {
      at: '2026-03-08T10:00:00Z',
      opening: '02:30',
      closing: '04:00',
      allowed: true,
    },
    {
      at: '2026-11-01T08:30:00Z',
      opening: '01:00',
      closing: '02:00',
      allowed: true,
    },
    {
      at: '2026-11-01T09:30:00Z',
      opening: '01:00',
      closing: '02:00',
      allowed: true,
    },
  ];
  try {
    await boundaryEnvironment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const batch = writeBatch(db);
      cases.forEach(({ at, opening, closing }, index) =>
        batch.set(doc(db, 'hoursBoundaryTests', String(index)), {
          at: Timestamp.fromDate(new Date(at)),
          opening,
          closing,
        }),
      );
      await batch.commit();
    });
    const db = boundaryEnvironment.unauthenticatedContext().firestore();
    for (const [index, { allowed }] of cases.entries()) {
      const request = getDocFromServer(
        doc(db, 'hoursBoundaryTests', String(index)),
      );
      if (allowed) {
        await request.catch((error: unknown) => {
          throw new Error(
            `Boundary case ${JSON.stringify(cases[index])} failed`,
            {
              cause: error,
            },
          );
        });
      } else
        await expect(request).rejects.toMatchObject({
          code: 'permission-denied',
        });
    }
  } finally {
    await boundaryEnvironment.cleanup();
  }
});

test('school hours are validated and restrict teacher check-ins but not administrator check-ins or teacher check-outs', async () => {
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
    batch.set(doc(school, 'members', 'INACTIVE_PARENT'), {
      role: 'PARENT',
      active: false,
    });
    batch.set(doc(school, 'members', 'UNVERIFIED_PARENT'), {
      role: 'PARENT',
      active: true,
    });
    batch.set(doc(school, 'students', 'opening-test'), {
      displayName: 'Sample Student',
      active: true,
    });
    batch.set(doc(school, 'displayRoster', 'opening-test'), {
      label: 'Sample S.',
      active: true,
    });
    batch.set(doc(school, 'students', 'legacy-hours-test'), {
      displayName: 'Sample Legacy',
      active: true,
    });
    batch.set(doc(school, 'displayRoster', 'legacy-hours-test'), {
      label: 'Sample L.',
      active: true,
    });
    batch.set(doc(school, 'settings', 'opening'), { openingTime: '23:59' });
    await batch.commit();
  });
  const teacherSchool = doc(db('TEACHER'), 'schools', schoolId);
  const legacyUpdates = vi.fn();
  const stopLegacy = watchOpeningTime(adminSchool, legacyUpdates, () => {
    throw new Error('Legacy opening time could not be read.');
  });
  try {
    await vi.waitFor(() =>
      expect(legacyUpdates).toHaveBeenLastCalledWith({
        openingTime: '23:59',
        closingTime: '',
        calendar: emptyCalendar,
      }),
    );
    await saveAttendance(
      teacherSchool,
      day,
      'legacy-hours-test',
      'in',
      undefined,
      'TEACHER',
    );
  } finally {
    stopLegacy();
  }
  const allowed = { openingTime: '00:00', closingTime: '23:59' };
  const currentTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(Date.now());
  const closed =
    currentTime < '12:00'
      ? { openingTime: '23:58', closingTime: '23:59' }
      : { openingTime: '00:00', closingTime: '00:01' };
  await saveOpeningTime(adminSchool, 'ADMIN', allowed);
  expect((await getDocFromServer(setting('ADMIN'))).data()).toEqual({
    ...allowed,
  });
  const updates = vi.fn();
  const errors = vi.fn();
  const stop = watchOpeningTime(adminSchool, updates, errors);
  try {
    await vi.waitFor(() =>
      expect(updates).toHaveBeenLastCalledWith({
        ...allowed,
        calendar: emptyCalendar,
      }),
    );
    await saveOpeningTime(adminSchool, 'ADMIN', closed);
    await vi.waitFor(() =>
      expect(updates).toHaveBeenLastCalledWith({
        ...closed,
        calendar: emptyCalendar,
      }),
    );
    expect(errors).not.toHaveBeenCalled();
  } finally {
    stop();
  }
  expect((await getDocFromServer(setting('PARENT'))).data()).toEqual(closed);
  // Staff and the display read the hours to tell absent from not checked in.
  for (const role of ['TEACHER', 'DISPLAY'])
    expect((await getDocFromServer(setting(role))).data()).toEqual(closed);
  for (const role of ['INACTIVE', 'INACTIVE_PARENT']) {
    await expect(getDocFromServer(setting(role))).rejects.toMatchObject({
      code: 'permission-denied',
    });
  }
  await expect(
    getDocFromServer(
      doc(
        environment
          .authenticatedContext('UNVERIFIED_PARENT', {
            email_verified: false,
          })
          .firestore(),
        'schools',
        schoolId,
        'settings',
        'opening',
      ),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    getDocFromServer(
      doc(db('PARENT'), 'schools', 'other-school', 'settings', 'opening'),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  for (const role of ['TEACHER', 'PARENT', 'DISPLAY', 'INACTIVE']) {
    await expect(
      setDoc(setting(role), { openingTime: '09:00', closingTime: '18:00' }),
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
      setDoc(setting('ADMIN'), { openingTime: value, closingTime: '18:00' }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  }
  await expect(
    setDoc(setting('ADMIN'), {
      openingTime: '09:00',
      closingTime: '18:00',
      extra: true,
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  for (const hours of [
    { openingTime: '09:00' },
    { openingTime: '18:00', closingTime: '09:00' },
    { openingTime: '09:00', closingTime: '09:00' },
    { openingTime: '09:00', closingTime: '24:00' },
  ]) {
    await expect(setDoc(setting('ADMIN'), hours)).rejects.toMatchObject({
      code: 'permission-denied',
    });
  }
  await expect(
    getDocFromServer(
      doc(db('ADMIN'), 'schools', 'another-school', 'settings', 'opening'),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  const record = doc(
    adminSchool,
    'attendanceDays',
    day,
    'records',
    'opening-test',
  );
  for (const window of [
    { openingTime: '00:00', closingTime: '00:01' },
    { openingTime: '23:58', closingTime: '23:59' },
  ]) {
    if (currentTime >= window.openingTime && currentTime < window.closingTime)
      continue;
    await saveOpeningTime(adminSchool, 'ADMIN', window);
    await expect(
      saveAttendance(
        teacherSchool,
        day,
        'opening-test',
        'in',
        undefined,
        'TEACHER',
      ),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  }
  await saveOpeningTime(adminSchool, 'ADMIN', closed);
  expect((await getDocFromServer(record)).exists()).toBe(false);
  await saveAttendance(
    adminSchool,
    day,
    'opening-test',
    'in',
    undefined,
    'ADMIN',
  );
  const checkedIn = (await getDocFromServer(record)).data()!;
  await saveAttendance(
    teacherSchool,
    day,
    'opening-test',
    'out',
    {
      firstClockInAt: checkedIn.firstClockInAt.toMillis(),
      clockInAt: checkedIn.clockInAt.toMillis(),
    },
    'TEACHER',
  );
  const checkedOut = (await getDocFromServer(record)).data()!;
  const expected = {
    firstClockInAt: checkedOut.firstClockInAt.toMillis(),
    clockInAt: checkedOut.clockInAt.toMillis(),
    clockOut: {
      at: checkedOut.clockOutAt.toMillis(),
      method: 'manual' as const,
    },
  };
  await expect(
    saveAttendance(
      teacherSchool,
      day,
      'opening-test',
      'in',
      expected,
      'TEACHER',
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  if (currentTime < '23:59') {
    await saveOpeningTime(adminSchool, 'ADMIN', allowed);
    await saveAttendance(
      teacherSchool,
      day,
      'opening-test',
      'in',
      expected,
      'TEACHER',
    );
  }
  expect(
    (
      await getDocFromServer(
        doc(adminSchool, 'attendanceDays', day, 'records', 'opening-test'),
      )
    ).exists(),
  ).toBe(true);
});
