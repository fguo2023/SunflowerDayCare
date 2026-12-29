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
import { parseSchoolCalendar } from '../../src/features/admin/schoolCalendar';
import { saveSchoolCalendar } from '../../src/features/admin/schoolOpeningTime';
import {
  createStudent,
  setStudentActive,
} from '../../src/features/admin/studentRoster';
import {
  addDayListEntries,
  addProgramEnrollments,
  dayListMarkerId,
  enrollmentId,
  removeProgramEnrollment,
  saveProgramDayRoster,
  setStudentEnrollment,
  watchProgramEnrollments,
  type ProgramEnrollment,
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
// Program days near the two-month (62-day) limit.
const inWindow = shift(60);
const pastWindow = shift(63);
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
      holidayDays: {
        [yesterday]: 'camp',
        [today]: 'camp',
        [tomorrow]: 'camp',
        [inWindow]: 'camp',
        [pastWindow]: 'camp',
      },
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
  const weekender = await assertSucceeds(
    createStudent(admin, 'ADMIN', 'Sample weekender', '', '', {
      regular: false,
      weekend: true,
    }),
  );
  // One program only: both, or neither, is refused.
  await assertFails(
    createStudent(admin, 'ADMIN', 'Sample both', '', '', {
      regular: true,
      weekend: true,
    }),
  );
  await assertFails(
    createStudent(admin, 'ADMIN', 'Sample neither', '', '', {
      regular: false,
      weekend: false,
    }),
  );
  // Regular only is the default and leaves no record.
  const plain = await assertSucceeds(
    createStudent(admin, 'ADMIN', 'Sample plain', ''),
  );
  const display = schoolFor('DISPLAY');
  expect(
    (
      await assertSucceeds(
        getDoc(doc(display, 'studentPrograms', weekender.id)),
      )
    ).data(),
  ).toEqual({ regular: false, weekend: true });
  expect(
    (await getDoc(doc(display, 'studentPrograms', plain.id))).exists(),
  ).toBe(false);
  expect(
    (await getDocs(collection(schoolFor('TEACHER'), 'studentPrograms'))).size,
  ).toBe(1);
  await assertFails(
    getDocs(collection(schoolFor('OUTSIDER'), 'studentPrograms')),
  );
});

test('only an admin changes enrollment, with an activity record', async () => {
  const admin = schoolFor('ADMIN');
  const teacher = schoolFor('TEACHER');
  const weekendOnly = { regular: false, weekend: true };
  await assertFails(
    setStudentEnrollment(teacher, 'TEACHER', 'kid-1', weekendOnly),
  );
  // Bare writes without the activity record, or with other fields, are refused.
  await assertFails(
    setDoc(doc(admin, 'studentPrograms', 'kid-1'), weekendOnly),
  );
  await assertFails(
    setDoc(doc(admin, 'studentPrograms', 'kid-1'), { holidayOnly: true }),
  );
  // Both programs, or neither, is refused even with the activity record.
  await assertFails(
    setStudentEnrollment(admin, 'ADMIN', 'kid-1', {
      regular: true,
      weekend: true,
    }),
  );
  await assertFails(
    setStudentEnrollment(admin, 'ADMIN', 'kid-1', {
      regular: false,
      weekend: false,
    }),
  );
  await assertSucceeds(
    setStudentEnrollment(admin, 'ADMIN', 'kid-1', weekendOnly),
  );
  expect((await getDoc(doc(admin, 'studentPrograms', 'kid-1'))).data()).toEqual(
    weekendOnly,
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
    setStudentEnrollment(admin, 'ADMIN', 'kid-off', weekendOnly),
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
  await assertSucceeds(
    removeProgramEnrollment(teacher, 'TEACHER', tomorrow, 'kid-3'),
  );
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

test('day lists are filled in at most two months ahead', async () => {
  const admin = schoolFor('ADMIN');
  await assertFails(rawEnrollment(admin, enrollment('ADMIN', pastWindow)));
  await assertSucceeds(rawEnrollment(admin, enrollment('ADMIN', inWindow)));
});

test('several students join several days at once, one entry per day', async () => {
  const admin = schoolFor('ADMIN');
  const entries = [tomorrow, inWindow].flatMap((day) =>
    ['kid-1', 'kid-2'].map((studentId) => ({ day, studentId })),
  );
  await expect(addDayListEntries(admin, 'ADMIN', entries)).resolves.toBe(4);
  for (const { day, studentId } of entries)
    expect(
      (
        await getDoc(
          doc(admin, 'programEnrollments', enrollmentId(day, studentId)),
        )
      ).exists(),
    ).toBe(true);
  // A day past the window fails the whole group; nothing in it is written.
  await expect(
    addDayListEntries(admin, 'ADMIN', [
      { day: tomorrow, studentId: 'kid-3' },
      { day: pastWindow, studentId: 'kid-3' },
    ]),
  ).rejects.toMatchObject({ added: 0 });
  expect(
    (
      await getDoc(
        doc(admin, 'programEnrollments', enrollmentId(tomorrow, 'kid-3')),
      )
    ).exists(),
  ).toBe(false);
});

test('saving and editing one day roster preserves independent staff changes and is retryable', async () => {
  const admin = schoolFor('ADMIN');
  const first = new Set(kids.slice(0, 10));
  await expect(
    saveProgramDayRoster(admin, 'ADMIN', tomorrow, new Set(), first),
  ).resolves.toBe(10);
  await assertSucceeds(
    addProgramEnrollments(schoolFor('TEACHER'), 'TEACHER', tomorrow, [
      'kid-11',
    ]),
  );
  const edited = new Set([...kids.slice(1, 10), 'kid-12']);
  await expect(
    saveProgramDayRoster(admin, 'ADMIN', tomorrow, first, edited),
  ).resolves.toBe(2);
  await expect(
    saveProgramDayRoster(admin, 'ADMIN', tomorrow, first, edited),
  ).resolves.toBe(2);
  const roster = await getDocs(collection(admin, 'programEnrollments'));
  // The students, plus the one marker that says the day has a saved list.
  expect(
    roster.docs.flatMap((entry) => entry.data().studentId ?? []).sort(),
  ).toEqual([...edited, 'kid-11'].sort());
  expect(roster.docs.map(({ id }) => id)).toContain(dayListMarkerId(tomorrow));
  // The display cannot change a list; the save wraps the denial in its own
  // error, so check that nothing was confirmed and the entry is still there.
  await expect(
    saveProgramDayRoster(
      schoolFor('DISPLAY'),
      'DISPLAY',
      tomorrow,
      new Set(['kid-11']),
      new Set(),
    ),
  ).rejects.toMatchObject({ confirmed: 0 });
  expect(
    (
      await getDoc(
        doc(admin, 'programEnrollments', enrollmentId(tomorrow, 'kid-11')),
      )
    ).exists(),
  ).toBe(true);
});

test('partially confirmed list changes can be retried without duplicating entries', async () => {
  const admin = schoolFor('ADMIN');
  const selected = new Set([...kids, 'kid-off']);
  await expect(
    saveProgramDayRoster(admin, 'ADMIN', tomorrow, new Set(), selected),
  ).rejects.toMatchObject({
    confirmed: 10,
    total: 13,
    confirmedRoster: new Set(kids.slice(0, 10)),
  });
  await expect(
    saveProgramDayRoster(
      admin,
      'ADMIN',
      tomorrow,
      new Set(kids.slice(0, 10)),
      new Set(kids),
    ),
  ).resolves.toBe(2);
  // Twelve students and the day's marker, nothing written twice.
  expect((await getDocs(collection(admin, 'programEnrollments'))).size).toBe(
    13,
  );
});

test('closure days take a list; historical dates cannot be changed using direct SDK requests', async () => {
  const teacher = schoolFor('TEACHER');
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    await setDoc(
      doc(school, 'settings', 'opening'),
      { closures: { [tomorrow]: 'Closed' } },
      { merge: true },
    );
    await setDoc(
      doc(school, 'programEnrollments', enrollmentId(yesterday, 'kid-1')),
      {
        day: yesterday,
        studentId: 'kid-1',
        addedBy: 'TEACHER',
        addedAt: new Date(),
      },
    );
  });
  // Students who still come on a closure day (holiday) can be listed.
  await assertSucceeds(rawEnrollment(teacher, enrollment('TEACHER', tomorrow)));
  await assertFails(
    deleteDoc(
      doc(teacher, 'programEnrollments', enrollmentId(yesterday, 'kid-1')),
    ),
  );
});

test('a closure day that is not a program day still takes a list', async () => {
  const teacher = schoolFor('TEACHER');
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    await setDoc(
      doc(school, 'settings', 'opening'),
      { closures: { [regularDay]: 'Sample holiday' } },
      { merge: true },
    );
  });
  await assertSucceeds(
    rawEnrollment(teacher, enrollment('TEACHER', regularDay, 'kid-2')),
  );
  // Still only current students.
  await assertFails(
    rawEnrollment(teacher, enrollment('TEACHER', regularDay, 'kid-off')),
  );
});

test('a list saved with nobody keeps a marker, which only staff write as specified', async () => {
  const teacher = schoolFor('TEACHER');
  const marker = doc(teacher, 'programEnrollments', dayListMarkerId(tomorrow));
  // Unticking everyone on a day without a list saves no entry, only the marker.
  await expect(
    saveProgramDayRoster(teacher, 'TEACHER', tomorrow, new Set(), new Set()),
  ).resolves.toBe(0);
  expect((await getDoc(marker)).data()).toMatchObject({
    day: tomorrow,
    listSaved: true,
    addedBy: 'TEACHER',
  });
  const entries = await new Promise<ProgramEnrollment[]>((resolve, reject) => {
    const stop = watchProgramEnrollments(
      schoolFor('DISPLAY'),
      tomorrow,
      (value) => {
        stop();
        resolve(value);
      },
      reject,
      true,
    );
  });
  expect(entries).toEqual([{ day: tomorrow, studentId: '' }]);
  // Saving again keeps the one marker; removing the last student keeps it.
  await assertSucceeds(
    saveProgramDayRoster(
      teacher,
      'TEACHER',
      tomorrow,
      new Set(),
      new Set(['kid-1']),
    ),
  );
  await assertSucceeds(
    removeProgramEnrollment(teacher, 'TEACHER', tomorrow, 'kid-1'),
  );
  expect((await getDoc(marker)).exists()).toBe(true);
  // Removing from a list that never had a marker adds one.
  await assertSucceeds(
    addProgramEnrollments(teacher, 'TEACHER', inWindow, ['kid-2']),
  );
  await assertSucceeds(
    removeProgramEnrollment(teacher, 'TEACHER', inWindow, 'kid-2'),
  );
  expect(
    (
      await getDoc(
        doc(teacher, 'programEnrollments', dayListMarkerId(inWindow)),
      )
    ).exists(),
  ).toBe(true);

  const fields = (uid: string, day = today) => ({
    day,
    listSaved: true,
    addedBy: uid,
    addedAt: serverTimestamp(),
  });
  // Direct SDK requests: a rewrite, the wrong id, someone else's name, extra
  // fields, a past or a regular day, a parent or the display.
  await assertFails(
    rawEnrollment(
      teacher,
      fields('TEACHER', tomorrow),
      dayListMarkerId(tomorrow),
    ),
  );
  await assertFails(
    rawEnrollment(teacher, fields('TEACHER'), `${today}_kid-1`),
  );
  await assertFails(
    rawEnrollment(teacher, fields('ADMIN'), dayListMarkerId(today)),
  );
  await assertFails(
    rawEnrollment(
      teacher,
      { ...fields('TEACHER'), studentId: 'kid-1' },
      dayListMarkerId(today),
    ),
  );
  await assertFails(
    rawEnrollment(
      teacher,
      { ...fields('TEACHER'), listSaved: false },
      dayListMarkerId(today),
    ),
  );
  await assertFails(
    rawEnrollment(
      teacher,
      fields('TEACHER', yesterday),
      dayListMarkerId(yesterday),
    ),
  );
  await assertFails(
    rawEnrollment(
      teacher,
      fields('TEACHER', regularDay),
      dayListMarkerId(regularDay),
    ),
  );
  await assertFails(
    rawEnrollment(
      schoolFor('DISPLAY'),
      fields('DISPLAY'),
      dayListMarkerId(today),
    ),
  );
  await assertFails(
    rawEnrollment(
      schoolFor('PARENT'),
      fields('PARENT'),
      dayListMarkerId(today),
    ),
  );
  await assertSucceeds(
    rawEnrollment(teacher, fields('TEACHER'), dayListMarkerId(today)),
  );
});

test('an admin edits a saved list for today or a closure day, including former students', async () => {
  const admin = schoolFor('ADMIN');
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    await setDoc(
      doc(school, 'settings', 'opening'),
      { closures: { [regularDay]: 'Sample holiday' } },
      { merge: true },
    );
    // Lists saved before the marker existed, one with a student who left.
    const batch = writeBatch(context.firestore());
    for (const day of [today, regularDay])
      for (const studentId of [...kids.slice(0, 11), 'kid-off'])
        batch.set(
          doc(school, 'programEnrollments', enrollmentId(day, studentId)),
          {
            day,
            studentId,
            addedBy: 'ADMIN',
            addedAt: serverTimestamp(),
          },
        );
    await batch.commit();
  });
  for (const day of [today, regularDay]) {
    const original = new Set([...kids.slice(0, 11), 'kid-off']);
    const selected = new Set([...kids.slice(3, 11), 'kid-12']);
    await expect(
      saveProgramDayRoster(admin, 'ADMIN', day, original, selected),
    ).resolves.toBe(5);
    expect(
      (
        await getDoc(doc(admin, 'programEnrollments', dayListMarkerId(day)))
      ).exists(),
    ).toBe(true);
  }
});

test('a saved day holds who is expected today: roster, programs and today’s calendar', async () => {
  const admin = schoolFor('ADMIN');
  const archive = async (fields: Record<string, unknown>) =>
    environment!.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), 'schools', schoolId, 'attendanceArchives', today),
        fields,
      );
    });
  await archive({
    frozen: true,
    scheduledAt: serverTimestamp(),
  });
  const weekendOnly = { regular: false, weekend: true };
  const current = parseSchoolCalendar(
    (await getDoc(doc(admin, 'settings', 'opening'))).data(),
  );
  await assertFails(createStudent(admin, 'ADMIN', 'Sample New'));
  await assertFails(setStudentActive(admin, 'ADMIN', 'kid-1', false));
  await assertFails(setStudentEnrollment(admin, 'ADMIN', 'kid-1', weekendOnly));
  // Today's closure and any program change wait; another day's closure does not.
  await assertFails(
    saveSchoolCalendar(
      admin,
      'ADMIN',
      { ...current, closures: { [today]: 'Closed' } },
      'closures',
    ),
  );
  await assertFails(
    saveSchoolCalendar(
      admin,
      'ADMIN',
      { ...current, holidayPrograms: {} },
      'programs',
    ),
  );
  await assertSucceeds(
    saveSchoolCalendar(
      admin,
      'ADMIN',
      { ...current, closures: { [regularDay]: 'Closed' } },
      'closures',
    ),
  );
  // Undoing the save (the header loses its save fields) opens them again.
  await archive({ undoneAt: serverTimestamp() });
  await assertSucceeds(createStudent(admin, 'ADMIN', 'Sample New'));
  await assertSucceeds(setStudentActive(admin, 'ADMIN', 'kid-1', false));
  await assertSucceeds(
    setStudentEnrollment(admin, 'ADMIN', 'kid-2', weekendOnly),
  );
});
