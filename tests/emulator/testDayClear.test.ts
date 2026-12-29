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
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  clearTodayForTesting,
  TestToolsOffError,
} from '../../src/features/attendance/testDayClear';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-test-day-clear';
const today = schoolDayAt(Date.now());
const [year, month, date] = today.split('-').map(Number);
const yesterday = new Date(Date.UTC(year, month - 1, date - 1))
  .toISOString()
  .slice(0, 10);
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
let schoolId = '';
let schoolCount = 0;

function schoolFor(uid: string) {
  const db = environment!
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  return doc(db, 'schools', schoolId);
}

/** Today's (or another day's) records in every place the clear covers. */
const dayPaths = (day: string) => [
  ['attendanceDays', day],
  ['attendanceDays', day, 'records', 'kid-1'],
  ['displayAttendanceDays', day],
  ['displayAttendanceDays', day, 'records', 'kid-1'],
  ['displayClockOutDays', day, 'records', 'kid-1'],
  ['attendanceArchives', day],
  ['attendanceArchives', day, 'records', '0_kid-1'],
  ['attendanceArchives', day, 'scheduledRecords', '0_kid-1'],
  ['pickupEstimateDays', day, 'records', 'kid-1'],
  ['pickupEstimateDays', day, 'owners', 'kid-1'],
  ['pickupRequests', `request-${day}`],
  ['activePickups', day === today ? 'kid-1' : 'kid-2'],
];

async function seed(testTools: boolean) {
  schoolId = `test-clear-school-${++schoolCount}`;
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true, ...(testTools && { testTools }) });
    for (const role of ['ADMIN', 'TEACHER'])
      batch.set(doc(school, 'members', role), {
        role,
        active: true,
        displayName: `Sample ${role}`,
      });
    for (const day of [today, yesterday])
      for (const [first, ...rest] of dayPaths(day))
        batch.set(doc(school, first, ...rest), { day, sample: true });
    await batch.commit();
  });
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
});

afterAll(async () => {
  await environment?.cleanup();
});

async function exists(school: DocumentReference, path: string[]) {
  let found = false;
  await environment!.withSecurityRulesDisabled(async (context) => {
    const [first, ...rest] = path;
    found = (
      await getDoc(
        doc(doc(context.firestore(), 'schools', school.id), first, ...rest),
      )
    ).exists();
  });
  return found;
}

test('with test tools on, the administrator clears today only, with no archive', async () => {
  await seed(true);
  const admin = schoolFor('ADMIN');
  await expect(clearTodayForTesting(admin, today)).resolves.toBe(
    dayPaths(today).length,
  );
  for (const path of dayPaths(today))
    expect(await exists(admin, path)).toBe(false);
  // Other days stay, and nothing was archived.
  for (const path of dayPaths(yesterday))
    expect(await exists(admin, path)).toBe(true);
  // Direct SDK requests for another day are refused.
  await assertFails(
    deleteDoc(doc(admin, 'attendanceDays', yesterday, 'records', 'kid-1')),
  );
  await assertFails(
    deleteDoc(doc(admin, 'pickupRequests', `request-${yesterday}`)),
  );
  await assertFails(deleteDoc(doc(admin, 'attendanceArchives', yesterday)));
});

test('a teacher cannot clear today, even with test tools on', async () => {
  await seed(true);
  const teacher = schoolFor('TEACHER');
  await assertFails(
    deleteDoc(doc(teacher, 'attendanceDays', today, 'records', 'kid-1')),
  );
  await assertFails(
    deleteDoc(doc(teacher, 'pickupRequests', `request-${today}`)),
  );
  await assertFails(deleteDoc(doc(teacher, 'attendanceArchives', today)));
});

test('with test tools off, clearing is refused and the app cannot turn them on', async () => {
  await seed(false);
  const admin = schoolFor('ADMIN');
  await expect(clearTodayForTesting(admin, today)).rejects.toBeInstanceOf(
    TestToolsOffError,
  );
  await assertFails(
    deleteDoc(doc(admin, 'attendanceDays', today, 'records', 'kid-1')),
  );
  await assertFails(deleteDoc(doc(admin, 'activePickups', 'kid-1')));
  await assertFails(deleteDoc(doc(admin, 'attendanceArchives', today)));
  await assertFails(updateDoc(admin, { testTools: true }));
  await assertFails(setDoc(admin, { active: true, testTools: true }));
  for (const path of dayPaths(today))
    expect(await exists(admin, path)).toBe(true);
  await assertSucceeds(getDoc(admin));
});
