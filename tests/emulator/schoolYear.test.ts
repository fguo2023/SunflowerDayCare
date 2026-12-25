import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';
import {
  resetSchoolYear,
  saveSchoolYearStart,
} from '../../src/features/admin/schoolYear';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-school-year';
const today = schoolDayAt(Date.now());
const thisYear = Number(today.slice(0, 4));
// The school year starts on January 1, so this year's reset is always due.
const resetBefore = `${thisYear}-01-01`;
const old = `${thisYear - 1}-12-31`;
const kept = resetBefore;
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

beforeEach(async () => {
  environment ??= await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  schoolId = `school-year-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, {
      active: true,
      name: 'Sample School',
      ownerUid: 'OWNER',
      schoolYearStart: '01-01',
      // Only the last month is scanned, which keeps the test quick.
      resetCompletedBefore: `${thisYear - 1}-12-01`,
    });
    for (const uid of ['OWNER', 'ADMIN'])
      batch.set(doc(school, 'members', uid), { role: 'ADMIN', active: true });
    batch.set(doc(school, 'members', 'TEACHER'), {
      role: 'TEACHER',
      active: true,
    });
    batch.set(doc(school, 'students', 'kid-a'), {
      displayName: 'Sample A',
      active: true,
    });
    for (const day of [old, kept]) {
      batch.set(doc(school, 'attendanceArchives', day), { day });
      batch.set(doc(school, 'attendanceArchives', day, 'records', 'g0_kid-a'), {
        studentId: 'kid-a',
      });
      batch.set(doc(school, 'attendanceDays', day, 'records', 'kid-a'), {
        status: 'clockedOut',
      });
      batch.set(doc(school, 'displayAttendanceDays', day, 'records', 'kid-a'), {
        status: 'clockedOut',
      });
      batch.set(doc(school, 'managementActivityDays', day, 'events', 'e1'), {
        kind: 'school-renamed',
      });
      for (const name of ['studentLeaves', 'displayLeaves', 'leaveRequests'])
        batch.set(doc(school, name, `leave-${day}`), {
          studentId: 'kid-a',
          startDate: day,
          endDate: day,
        });
      batch.set(doc(school, 'programEnrollments', `${day}_kid-a`), {
        day,
        studentId: 'kid-a',
      });
    }
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

function withActivity(
  uid: string,
  kind: 'school-year-start-saved' | 'school-year-reset',
  change: Record<string, string>,
  name: string,
  previousName: string,
) {
  const school = schoolFor(uid);
  return runTransaction(school.firestore, async (transaction) => {
    transaction.update(school, change);
    writeManagementActivity(transaction, school, uid, {
      kind,
      subjectId: 'school',
      name,
      previousName,
    });
  });
}

test('only the owner sets the school year start, with an activity entry', async () => {
  await assertSucceeds(
    saveSchoolYearStart(schoolFor('OWNER'), 'OWNER', '08-15'),
  );
  expect((await getDoc(schoolFor('OWNER'))).data()?.schoolYearStart).toBe(
    '08-15',
  );
  // Another administrator, a teacher, a bad date or no activity: refused.
  await assertFails(
    withActivity(
      'ADMIN',
      'school-year-start-saved',
      { schoolYearStart: '09-01' },
      '09-01',
      '08-15',
    ),
  );
  await assertFails(
    withActivity(
      'TEACHER',
      'school-year-start-saved',
      { schoolYearStart: '09-01' },
      '09-01',
      '08-15',
    ),
  );
  for (const value of ['08-29', '13-01', '8-1', ''])
    await assertFails(
      withActivity(
        'OWNER',
        'school-year-start-saved',
        { schoolYearStart: value },
        value,
        '08-15',
      ),
    );
  await assertFails(
    updateDoc(schoolFor('OWNER'), { schoolYearStart: '09-01' }),
  );
  // The activity entry must name the new and old values.
  await assertFails(
    withActivity(
      'OWNER',
      'school-year-start-saved',
      { schoolYearStart: '09-01' },
      '10-01',
      '08-15',
    ),
  );
});

test('the reset day must start a school year, be past and only move forward', async () => {
  // Wrong month and day, the future, another administrator: refused.
  await assertFails(
    withActivity(
      'OWNER',
      'school-year-reset',
      { resetBefore: `${thisYear}-01-02` },
      `${thisYear}-01-02`,
      '',
    ),
  );
  await assertFails(
    withActivity(
      'OWNER',
      'school-year-reset',
      { resetBefore: `${thisYear + 1}-01-01` },
      `${thisYear + 1}-01-01`,
      '',
    ),
  );
  await assertFails(
    withActivity(
      'ADMIN',
      'school-year-reset',
      { resetBefore },
      resetBefore,
      '',
    ),
  );
  await assertFails(updateDoc(schoolFor('OWNER'), { resetBefore }));
  // Before the reset starts nobody may delete old records outside the usual rules.
  await assertFails(
    deleteDoc(doc(schoolFor('OWNER'), 'attendanceArchives', old)),
  );
  await assertSucceeds(
    withActivity(
      'OWNER',
      'school-year-reset',
      { resetBefore },
      resetBefore,
      '',
    ),
  );
  // It cannot move back, and completion must match it.
  await assertFails(
    withActivity(
      'OWNER',
      'school-year-reset',
      { resetBefore: `${thisYear - 1}-01-01` },
      `${thisYear - 1}-01-01`,
      resetBefore,
    ),
  );
  await assertFails(
    updateDoc(schoolFor('OWNER'), {
      resetCompletedBefore: `${thisYear - 1}-01-01`,
    }),
  );
  // Only the owner deletes, only before the reset day.
  await assertFails(
    deleteDoc(doc(schoolFor('ADMIN'), 'attendanceArchives', old)),
  );
  await assertFails(
    deleteDoc(doc(schoolFor('OWNER'), 'attendanceArchives', kept)),
  );
  await assertFails(
    deleteDoc(doc(schoolFor('OWNER'), 'studentLeaves', `leave-${kept}`)),
  );
  await assertFails(deleteDoc(doc(schoolFor('OWNER'), 'students', 'kid-a')));
  await assertSucceeds(
    deleteDoc(
      doc(schoolFor('OWNER'), 'attendanceArchives', old, 'records', 'g0_kid-a'),
    ),
  );
});

test('the owner resets a finished year: dated records before it go, the rest stays', async () => {
  await expect(
    resetSchoolYear(schoolFor('ADMIN'), 'ADMIN', resetBefore),
  ).rejects.toThrow();
  const deleted = await resetSchoolYear(
    schoolFor('OWNER'),
    'OWNER',
    resetBefore,
  );
  // Archive + record, day record, display record, event, 3 leave kinds, day list.
  expect(deleted).toBe(9);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const data = (await getDoc(school)).data();
    expect(data?.resetBefore).toBe(resetBefore);
    expect(data?.resetCompletedBefore).toBe(resetBefore);
    for (const path of [
      ['attendanceArchives', old],
      ['studentLeaves', `leave-${old}`],
      ['programEnrollments', `${old}_kid-a`],
    ])
      expect(
        (await getDoc(doc(school, ...(path as [string, string])))).exists(),
      ).toBe(false);
    for (const [parent, child] of [
      ['attendanceArchives', 'records'],
      ['attendanceDays', 'records'],
      ['displayAttendanceDays', 'records'],
      ['managementActivityDays', 'events'],
    ]) {
      expect((await getDocs(collection(school, parent, old, child))).size).toBe(
        0,
      );
      expect(
        (await getDocs(collection(school, parent, kept, child))).size,
      ).toBe(1);
    }
    for (const path of [
      ['attendanceArchives', kept],
      ['studentLeaves', `leave-${kept}`],
      ['leaveRequests', `leave-${kept}`],
      ['programEnrollments', `${kept}_kid-a`],
      ['students', 'kid-a'],
      ['members', 'ADMIN'],
    ])
      expect(
        (await getDoc(doc(school, ...(path as [string, string])))).exists(),
      ).toBe(true);
    // The reset itself is in today's activity log.
    const events = await getDocs(
      collection(school, 'managementActivityDays', today, 'events'),
    );
    expect(events.docs.map((event) => event.data().kind)).toContain(
      'school-year-reset',
    );
  });
});
