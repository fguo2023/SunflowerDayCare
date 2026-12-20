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
  serverTimestamp,
  setDoc,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { createStudent } from '../../src/features/admin/studentRoster';
import {
  addProgramEnrollments,
  enrollmentId,
  removeProgramEnrollment,
  setStudentEnrollment,
} from '../../src/features/attendance/studentPrograms';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-student-programs';
const today = schoolDayAt(Date.now());
function shift(days: number) {
  const [year, month, date] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days))
    .toISOString()
    .slice(0, 10);
}
const yesterday = shift(-1);
const tomorrow = shift(1);
const regularDay = shift(2);
const kids = Array.from({ length: 12 }, (_, index) => `kid-${index + 1}`);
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
  schoolId = `program-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true });
    for (const role of ['ADMIN', 'TEACHER', 'DISPLAY'])
      batch.set(doc(school, 'members', role), {
        role,
        active: true,
        displayName: `Sample ${role}`,
      });
    for (const id of kids)
      batch.set(doc(school, 'students', id), {
        displayName: `Sample ${id}`,
        active: true,
      });
    batch.set(doc(school, 'students', 'kid-off'), {
      displayName: 'Sample kid-off',
      active: false,
    });
    batch.set(doc(school, 'settings', 'opening'), {
      openingTime: '08:00',
      closingTime: '17:00',
      holidayPrograms: {
        camp: {
          name: 'Sample camp',
          startDate: yesterday,
          endDate: tomorrow,
          openingTime: '09:00',
          closingTime: '15:00',
        },
      },
      holidayDays: { [yesterday]: 'camp', [today]: 'camp', [tomorrow]: 'camp' },
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

function rawEnrollment(
  school: DocumentReference,
  fields: Record<string, unknown>,
  id = enrollmentId(String(fields.day), String(fields.studentId)),
) {
  return runTransaction(school.firestore, async (transaction) => {
    transaction.set(doc(school, 'programEnrollments', id), fields);
  });
}

const enrollment = (uid: string, day = tomorrow, studentId = 'kid-1') => ({
  day,
  studentId,
  addedBy: uid,
  addedAt: serverTimestamp(),
});

test('an admin records what a new student enrolls in; staff and the display can read it', async () => {
  const admin = schoolFor('ADMIN');
  const camper = await assertSucceeds(
    createStudent(admin, 'ADMIN', 'Sample camper', '', '', {
      regular: false,
      weekend: false,
    }),
  );
  const both = await assertSucceeds(
    createStudent(admin, 'ADMIN', 'Sample both', '', '', {
      regular: true,
      weekend: true,
    }),
  );
  // Regular only is the default and leaves no record.
  const plain = await assertSucceeds(
    createStudent(admin, 'ADMIN', 'Sample plain', ''),
  );
  const display = schoolFor('DISPLAY');
  expect(
    (
      await assertSucceeds(getDoc(doc(display, 'studentPrograms', camper.id)))
    ).data(),
  ).toEqual({ regular: false, weekend: false });
  expect(
    (await getDoc(doc(display, 'studentPrograms', both.id))).data(),
  ).toEqual({ regular: true, weekend: true });
  expect(
    (await getDoc(doc(display, 'studentPrograms', plain.id))).exists(),
  ).toBe(false);
  expect(
    (await getDocs(collection(schoolFor('TEACHER'), 'studentPrograms'))).size,
  ).toBe(2);
  await assertFails(
    getDocs(collection(schoolFor('OUTSIDER'), 'studentPrograms')),
  );
});

test('only an admin changes enrollment, with an activity record', async () => {
  const admin = schoolFor('ADMIN');
  const teacher = schoolFor('TEACHER');
  const weekendToo = { regular: true, weekend: true };
  await assertFails(
    setStudentEnrollment(teacher, 'TEACHER', 'kid-1', weekendToo),
  );
  // Bare writes without the activity record, or with other fields, are refused.
  await assertFails(setDoc(doc(admin, 'studentPrograms', 'kid-1'), weekendToo));
  await assertFails(
    setDoc(doc(admin, 'studentPrograms', 'kid-1'), { holidayOnly: true }),
  );
  await assertSucceeds(
    setStudentEnrollment(admin, 'ADMIN', 'kid-1', weekendToo),
  );
  expect((await getDoc(doc(admin, 'studentPrograms', 'kid-1'))).data()).toEqual(
    weekendToo,
  );
  await assertSucceeds(
    setStudentEnrollment(admin, 'ADMIN', 'kid-1', {
      regular: false,
      weekend: true,
    }),
  );
  await assertFails(deleteDoc(doc(admin, 'studentPrograms', 'kid-1')));
  // Back to regular only removes the record.
  await assertSucceeds(
    setStudentEnrollment(admin, 'ADMIN', 'kid-1', {
      regular: true,
      weekend: false,
    }),
  );
  expect((await getDoc(doc(admin, 'studentPrograms', 'kid-1'))).exists()).toBe(
    false,
  );
  await expect(
    setStudentEnrollment(admin, 'ADMIN', 'kid-off', weekendToo),
  ).rejects.toThrow('Only current students change program.');
});
test('staff add many students to a holiday program day at once', async () => {
  const teacher = schoolFor('TEACHER');
  await expect(
    addProgramEnrollments(teacher, 'TEACHER', tomorrow, kids),
  ).resolves.toBe(12);
  const list = await assertSucceeds(
    getDocs(collection(schoolFor('DISPLAY'), 'programEnrollments')),
  );
  expect(list.size).toBe(12);
  await assertSucceeds(
    addProgramEnrollments(schoolFor('ADMIN'), 'ADMIN', today, ['kid-1']),
  );
  await assertSucceeds(removeProgramEnrollment(teacher, tomorrow, 'kid-3'));
  expect(
    (
      await getDoc(doc(teacher, 'programEnrollments', `${tomorrow}_kid-3`))
    ).exists(),
  ).toBe(false);
});

test('day lists refuse bad days, students, ids and writers', async () => {
  const teacher = schoolFor('TEACHER');
  // Not a holiday program day, or already past.
  await assertFails(rawEnrollment(teacher, enrollment('TEACHER', regularDay)));
  await assertFails(rawEnrollment(teacher, enrollment('TEACHER', yesterday)));
  // An inactive student, an id that does not match, someone else's name.
  await assertFails(
    rawEnrollment(teacher, enrollment('TEACHER', tomorrow, 'kid-off')),
  );
  await assertFails(
    rawEnrollment(teacher, enrollment('TEACHER'), `${tomorrow}_kid-2`),
  );
  await assertFails(rawEnrollment(teacher, enrollment('ADMIN')));
  // Extra fields or a client-chosen time.
  await assertFails(
    rawEnrollment(teacher, { ...enrollment('TEACHER'), note: 'x' }),
  );
  await assertFails(
    rawEnrollment(teacher, { ...enrollment('TEACHER'), addedAt: new Date() }),
  );
  // The display and outsiders cannot write.
  await assertFails(rawEnrollment(schoolFor('DISPLAY'), enrollment('DISPLAY')));
  await assertFails(
    rawEnrollment(schoolFor('OUTSIDER'), enrollment('OUTSIDER')),
  );
  await assertFails(
    deleteDoc(
      doc(schoolFor('DISPLAY'), 'programEnrollments', `${tomorrow}_kid-1`),
    ),
  );
  // Once listed, an entry is not rewritten.
  await assertSucceeds(rawEnrollment(teacher, enrollment('TEACHER')));
  await assertFails(rawEnrollment(teacher, enrollment('TEACHER')));
});
