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
  Timestamp,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  deleteExpiredGraduate,
  graduateRetentionCutoff,
} from '../../src/features/admin/graduateRetention';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-graduate-retention';
const schoolId = 'retention-school';
const today = schoolDayAt(Date.now());
const cutoff = graduateRetentionCutoff(today);
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment;

// Synthetic students. graduatedOn is the chosen graduation day.
const students: Record<
  string,
  { active: boolean; graduatedOn?: string; graduatedAtOnly?: boolean }
> = {
  'old-grad': { active: false, graduatedOn: '2014-06-01' },
  'boundary-grad': { active: false, graduatedOn: cutoff },
  'recorded-only-grad': { active: false, graduatedAtOnly: true },
  'recent-grad': {
    active: false,
    graduatedOn: `${Number(today.slice(0, 4)) - 9}-01-15`,
  },
  'current-kid': { active: true },
};

function schoolFor(uid: string) {
  const db = environment
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  return doc(db, 'schools', schoolId);
}

async function exists(...path: string[]) {
  let found = false;
  await environment.withSecurityRulesDisabled(async (context) => {
    found = (
      await getDoc(doc(context.firestore(), 'schools', schoolId, ...path))
    ).exists();
  });
  return found;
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
    for (const role of ['ADMIN', 'TEACHER', 'PARENT'])
      batch.set(doc(school, 'members', role), {
        role,
        active: true,
        displayName: `Sample ${role}`,
      });
    batch.set(doc(school, 'parentApplications', 'PARENT'), {
      displayName: 'Sample PARENT',
      email: 'parent@example.test',
      status: 'linked',
      submittedAt: Timestamp.fromMillis(1000),
      firstStudentId: 'old-grad',
      reviewedAt: Timestamp.fromMillis(2000),
      reviewedBy: 'ADMIN',
    });
    for (const [id, student] of Object.entries(students)) {
      batch.set(doc(school, 'students', id), {
        displayName: `Sample ${id}`,
        active: student.active,
      });
      batch.set(doc(school, 'displayRoster', id), {
        label: `Sample ${id}`,
        active: student.active,
      });
      batch.set(doc(school, 'studentRosterMetadata', id), {
        createdAt: Timestamp.fromDate(new Date('2012-09-01T12:00:00Z')),
        ...(!student.active && {
          // A recorded-only graduation is dated by when it was recorded.
          graduatedAt: Timestamp.fromDate(
            new Date(
              student.graduatedAtOnly
                ? '2013-06-20T19:00:00Z'
                : `${student.graduatedOn}T19:00:00Z`,
            ),
          ),
          ...(student.graduatedOn && { graduatedOn: student.graduatedOn }),
        }),
      });
      batch.set(doc(school, 'guardians', id, 'grants', 'PARENT'), {
        authorized: true,
        relationship: 'guardian',
      });
      batch.set(doc(school, 'members', 'PARENT', 'studentRefs', id), {
        studentId: id,
      });
    }
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

// Deletes a student directly, as a modified client could.
function directDelete(school: DocumentReference, studentId: string) {
  return runTransaction(school.firestore, async (transaction) => {
    transaction.delete(doc(school, 'students', studentId));
    transaction.delete(doc(school, 'studentRosterMetadata', studentId));
    transaction.delete(doc(school, 'displayRoster', studentId));
    writeManagementActivity(transaction, school, 'ADMIN', {
      kind: 'student-deleted',
      subjectId: studentId,
      name: `Sample ${studentId}`,
      preferredName: '',
    });
  });
}

test('graduates inside the 10-year retention period cannot be deleted', async () => {
  const admin = schoolFor('ADMIN');
  await expect(
    deleteExpiredGraduate(admin, 'ADMIN', 'recent-grad'),
  ).rejects.toThrow();
  await assertFails(directDelete(admin, 'recent-grad'));
  await assertFails(directDelete(admin, 'current-kid'));
  expect(await exists('students', 'recent-grad')).toBe(true);
  expect(await exists('students', 'current-kid')).toBe(true);
  // A refused deletion leaves the guardian links in place.
  expect(await exists('members', 'PARENT', 'studentRefs', 'recent-grad')).toBe(
    true,
  );
  expect(await exists('guardians', 'recent-grad', 'grants', 'PARENT')).toBe(
    true,
  );
});

test('only an admin deletes, and only the whole record with an activity entry', async () => {
  await assertFails(directDelete(schoolFor('TEACHER'), 'old-grad'));
  await assertFails(directDelete(schoolFor('PARENT'), 'old-grad'));
  const admin = schoolFor('ADMIN');
  // No activity entry, or leaving the roster dates behind, is refused.
  await assertFails(deleteDoc(doc(admin, 'students', 'old-grad')));
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      transaction.delete(doc(admin, 'students', 'old-grad'));
      transaction.delete(doc(admin, 'displayRoster', 'old-grad'));
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'student-deleted',
        subjectId: 'old-grad',
        name: 'Sample old-grad',
        preferredName: '',
      });
    }),
  );
  // The display entry alone cannot be removed while the student exists.
  await assertFails(deleteDoc(doc(admin, 'displayRoster', 'recent-grad')));
});

test('an admin deletes an expired graduate with guardian links and logs it', async () => {
  const admin = schoolFor('ADMIN');
  await assertSucceeds(deleteExpiredGraduate(admin, 'ADMIN', 'old-grad'));
  for (const path of [
    ['students', 'old-grad'],
    ['studentRosterMetadata', 'old-grad'],
    ['displayRoster', 'old-grad'],
    ['guardians', 'old-grad', 'grants', 'PARENT'],
    ['members', 'PARENT', 'studentRefs', 'old-grad'],
  ])
    expect(await exists(...path)).toBe(false);

  const events = await getDocs(
    collection(admin, 'managementActivityDays', today, 'events'),
  );
  const kinds = events.docs.map((event) => event.data().kind);
  expect(kinds).toContain('student-deleted');
  expect(kinds).toContain('parent-unlinked');
  // Other students and their links are untouched.
  expect(await exists('members', 'PARENT', 'studentRefs', 'recent-grad')).toBe(
    true,
  );
});

test('the retention day itself expires, and a recorded-only graduation counts', async () => {
  const admin = schoolFor('ADMIN');
  await assertSucceeds(deleteExpiredGraduate(admin, 'ADMIN', 'boundary-grad'));
  await assertSucceeds(
    deleteExpiredGraduate(admin, 'ADMIN', 'recorded-only-grad'),
  );
  expect(await exists('students', 'boundary-grad')).toBe(false);
  expect(await exists('students', 'recorded-only-grad')).toBe(false);
});
