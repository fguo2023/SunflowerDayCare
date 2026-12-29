import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';
import {
  loadAttendanceMakeups,
  MakeupExistsError,
  saveAttendanceMakeup,
} from '../../src/features/attendance/attendanceMakeups';
import { schoolTimeOn } from '../../src/features/attendance/AttendanceMakeupPanel';
import { loadAttendanceMonth } from '../../src/features/attendance/EmulatorAttendanceReports';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-attendance-makeups';
const today = schoolDayAt(Date.now());
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
let schoolId = '';
let schoolCount = 0;

function shiftDay(day: string, days: number) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days))
    .toISOString()
    .slice(0, 10);
}

const past = shiftDay(today, -3);
const at = (day: string, time: string) => schoolTimeOn(day, time)!;

function schoolFor(uid: string) {
  const db = environment!
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  return doc(db, 'schools', schoolId);
}

beforeEach(async () => {
  environment ??= await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  schoolId = `makeup-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true });
    for (const [uid, role] of [
      ['ADMIN', 'ADMIN'],
      ['TEACHER', 'TEACHER'],
    ])
      batch.set(doc(school, 'members', uid), {
        role,
        active: true,
        displayName: `Sample ${uid}`,
      });
    // Lists show the preferred name; the activity names displayName.
    batch.set(doc(school, 'students', 'kid-a'), {
      displayName: 'Sample kid-a',
      preferredName: 'Kiki',
      active: true,
    });
    batch.set(doc(school, 'students', 'kid-b'), {
      displayName: 'Sample kid-b',
      active: true,
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

test('the administrator makes up a saved day with a reason; the report counts it as made up', async () => {
  const admin = schoolFor('ADMIN');
  await assertSucceeds(
    saveAttendanceMakeup(admin, 'ADMIN', past, {
      studentId: 'kid-a',
      clockInAt: at(past, '08:30'),
      clockOutAt: at(past, '17:10'),
      reason: 'Teacher forgot to check in',
    }),
  );
  const [makeup] = await loadAttendanceMakeups(admin, past);
  expect(makeup).toMatchObject({
    studentId: 'kid-a',
    clockInAt: at(past, '08:30'),
    clockOutAt: at(past, '17:10'),
    recordedBy: 'ADMIN',
    reason: 'Teacher forgot to check in',
  });
  // The activity entry names the day and the record's displayName.
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const head = (
      await getDoc(doc(school, 'managementActivityHeads', 'ADMIN'))
    ).data();
    const event = (
      await getDoc(
        doc(
          school,
          'managementActivityDays',
          head?.day as string,
          'events',
          head?.eventId as string,
        ),
      )
    ).data();
    expect(event).toMatchObject({
      kind: 'student-attendance-made-up',
      subjectId: 'kid-a',
      name: past,
      relatedName: 'Sample kid-a',
    });
  });
  // The report reads it as attended, marked as made up.
  const month = await loadAttendanceMonth(admin, past.slice(0, 7), today);
  expect(month[past]?.['kid-a']).toEqual({
    firstClockInAt: at(past, '08:30'),
    clockInAt: at(past, '08:30'),
    clockOut: { at: at(past, '17:10'), method: 'manual' },
    madeUp: true,
  });
  // The LAN report reads it too, without the archive corrections.
  const lanMonth = await loadAttendanceMonth(
    admin,
    past.slice(0, 7),
    today,
    false,
  );
  expect(lanMonth[past]?.['kid-a']?.madeUp).toBe(true);
  // A clock-out is optional.
  await assertSucceeds(
    saveAttendanceMakeup(admin, 'ADMIN', past, {
      studentId: 'kid-b',
      clockInAt: at(past, '09:00'),
      reason: 'Arrived late, not checked in',
    }),
  );
  // Once made up it cannot be made up again, changed or removed.
  await expect(
    saveAttendanceMakeup(admin, 'ADMIN', past, {
      studentId: 'kid-a',
      clockInAt: at(past, '09:00'),
      reason: 'Again',
    }),
  ).rejects.toBeInstanceOf(MakeupExistsError);
  const reference = doc(admin, 'attendanceArchives', past, 'makeups', 'kid-a');
  await assertFails(updateDoc(reference, { reason: 'Changed' }));
  await assertFails(deleteDoc(reference));
});

test('teachers, missing reasons or activity, wrong days and unsaved today are refused', async () => {
  const admin = schoolFor('ADMIN');
  const teacher = schoolFor('TEACHER');
  const makeup = (day = past, extra: Record<string, unknown> = {}) => ({
    studentId: 'kid-a',
    clockInAt: Timestamp.fromMillis(at(day, '08:30')),
    clockOutAt: null,
    recordedAt: serverTimestamp(),
    recordedBy: 'ADMIN',
    reason: 'Forgot',
    ...extra,
  });
  const path = (school = admin, day = past, student = 'kid-a') =>
    doc(school, 'attendanceArchives', day, 'makeups', student);
  // With the activity entry, as the app writes it.
  const withActivity = (
    school: typeof admin,
    uid: string,
    data: Record<string, unknown>,
    day = past,
    student = 'kid-a',
  ) =>
    runTransaction(school.firestore, async (transaction) => {
      transaction.set(path(school, day, student), data);
      writeManagementActivity(transaction, school, uid, {
        kind: 'student-attendance-made-up',
        subjectId: student,
        name: day,
      });
    });

  // Teachers cannot make up attendance at all.
  await assertFails(
    saveAttendanceMakeup(teacher, 'TEACHER', past, {
      studentId: 'kid-a',
      clockInAt: at(past, '08:30'),
      reason: 'Forgot',
    }),
  );
  // No activity entry, no make-up.
  await assertFails(setDoc(path(), makeup()));
  // A reason is required.
  await assertFails(
    withActivity(admin, 'ADMIN', makeup(past, { reason: ' ' })),
  );
  // Times must fall on that day, in order, and not in the future.
  await assertFails(
    withActivity(
      admin,
      'ADMIN',
      makeup(past, {
        clockInAt: Timestamp.fromMillis(at(shiftDay(past, -1), '08:30')),
      }),
    ),
  );
  await assertFails(
    withActivity(
      admin,
      'ADMIN',
      makeup(past, {
        clockOutAt: Timestamp.fromMillis(at(past, '07:00')),
      }),
    ),
  );
  // The activity must name the same day.
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      transaction.set(path(), makeup());
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'student-attendance-made-up',
        subjectId: 'kid-a',
        name: shiftDay(past, -1),
      });
    }),
  );
  // No made-up students who do not exist, or extra fields.
  await assertFails(
    withActivity(
      admin,
      'ADMIN',
      makeup(past, { studentId: 'nobody' }),
      past,
      'nobody',
    ),
  );
  await assertFails(
    withActivity(admin, 'ADMIN', makeup(past, { verified: true })),
  );
  // Even an admin cannot add time to today's archived report before reopening.
  await environment!.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(
        context.firestore(),
        'schools',
        schoolId,
        'attendanceArchives',
        today,
      ),
      { frozen: true, scheduledAt: serverTimestamp() },
    );
  });
  await assertFails(
    withActivity(
      admin,
      'ADMIN',
      makeup(today, {
        clockInAt: Timestamp.fromMillis(Date.now() - 60_000),
      }),
      today,
    ),
  );
  // More than a year back is outside the report.
  const old = shiftDay(today, -400);
  await assertFails(withActivity(admin, 'ADMIN', makeup(old), old));
  // The well-formed write passes.
  await assertSucceeds(withActivity(admin, 'ADMIN', makeup()));
});
