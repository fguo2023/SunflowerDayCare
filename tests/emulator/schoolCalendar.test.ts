import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  saveOpeningTime,
  saveSchoolCalendar,
} from '../../src/features/admin/schoolOpeningTime';
import { parseSchoolCalendar } from '../../src/features/admin/schoolCalendar';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';
import { saveSchoolName } from '../../src/features/admin/schoolName';
import {
  BeforeClosingError,
  saveAttendance,
  saveTodayAttendance,
} from '../../src/features/attendance/firebaseAttendance';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-school-calendar';
const day = schoolDayAt(Date.now());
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

async function asOwner<T>(work: (school: DocumentReference) => Promise<T>) {
  let result: T | undefined;
  await environment!.withSecurityRulesDisabled(async (context) => {
    result = await work(
      doc(context.firestore() as unknown as Firestore, 'schools', schoolId),
    );
  });
  return result as T;
}

// Regular hours plus, optionally, a holiday program or closure on today.
async function setHours(fields: Record<string, unknown>) {
  await asOwner((school) =>
    setDoc(doc(school, 'settings', 'opening'), {
      openingTime: '00:00',
      closingTime: '23:59',
      ...fields,
    }),
  );
}

function todayProgram(openingTime: string, closingTime: string) {
  return {
    holidayPrograms: {
      camp: {
        name: 'Sample camp',
        startDate: day,
        endDate: day,
        openingTime,
        closingTime,
      },
    },
    holidayDays: { [day]: 'camp' },
  };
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
  schoolId = `calendar-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true, parentEnrollmentOpen: true });
    for (const role of ['ADMIN', 'TEACHER', 'DISPLAY'])
      batch.set(doc(school, 'members', role), {
        role,
        active: true,
        displayName: `Sample ${role}`,
      });
    batch.set(doc(school, 'students', 'kid-a'), {
      displayName: 'Sample kid-a',
      active: true,
    });
    batch.set(doc(school, 'displayRoster', 'kid-a'), {
      label: 'Sample kid-a',
      active: true,
    });
    batch.set(doc(school, 'settings', 'opening'), {
      openingTime: '00:00',
      closingTime: '23:59',
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

const teacherCheckIn = () =>
  saveAttendance(
    schoolFor('TEACHER'),
    day,
    'kid-a',
    'in',
    undefined,
    'TEACHER',
  );

test('only an admin saves closure days and programs, with an activity record', async () => {
  const calendar = {
    closures: { '2030-01-01': 'New Year' },
    holidayPrograms: {
      summer: {
        name: 'Summer program',
        startDate: '2030-06-10',
        endDate: '2030-06-12',
        openingTime: '09:00',
        closingTime: '15:00',
      },
    },
  };
  await assertFails(
    saveSchoolCalendar(schoolFor('TEACHER'), 'TEACHER', calendar),
  );
  await assertSucceeds(
    saveSchoolCalendar(schoolFor('ADMIN'), 'ADMIN', calendar),
  );
  const stored = await asOwner(async (school) =>
    (await getDoc(doc(school, 'settings', 'opening'))).data(),
  );
  expect(stored).toMatchObject({
    openingTime: '00:00',
    closingTime: '23:59',
    closures: calendar.closures,
    holidayDays: {
      '2030-06-10': 'summer',
      '2030-06-11': 'summer',
      '2030-06-12': 'summer',
    },
  });

  // Teachers and the display can read it; nobody writes without the log.
  await assertSucceeds(
    getDoc(doc(schoolFor('TEACHER'), 'settings', 'opening')),
  );
  await assertSucceeds(
    getDoc(doc(schoolFor('DISPLAY'), 'settings', 'opening')),
  );
  await assertFails(
    updateDoc(doc(schoolFor('ADMIN'), 'settings', 'opening'), {
      closures: { '2030-01-02': 'Skipped log' },
    }),
  );
  // Unknown fields and oversized maps are refused.
  await assertFails(
    updateDoc(doc(schoolFor('ADMIN'), 'settings', 'opening'), {
      notes: 'x',
    }),
  );
  const tooMany = Object.fromEntries(
    Array.from({ length: 121 }, (_, index) => [
      `2031-${String(Math.floor(index / 28) + 1).padStart(2, '0')}-${String((index % 28) + 1).padStart(2, '0')}`,
      'Closed',
    ]),
  );
  await assertFails(
    saveSchoolCalendar(schoolFor('ADMIN'), 'ADMIN', {
      closures: tooMany,
      holidayPrograms: {},
    }).catch(async () =>
      // The app refuses first; the rules refuse a direct write too.
      updateDoc(doc(schoolFor('ADMIN'), 'settings', 'opening'), {
        closures: tooMany,
      }),
    ),
  );
});

test('custom annual holidays are saved only by the school admin and validated by rules', async () => {
  const presets = { '02-29': 'Leap day', '07-05': 'School anniversary' };
  const calendar = {
    closures: {},
    holidayPrograms: {},
    customHolidays: presets,
  };
  await assertFails(
    saveSchoolCalendar(schoolFor('TEACHER'), 'TEACHER', calendar),
  );
  await assertFails(
    saveSchoolCalendar(schoolFor('OUTSIDER'), 'OUTSIDER', calendar),
  );
  await assertSucceeds(
    saveSchoolCalendar(schoolFor('ADMIN'), 'ADMIN', calendar),
  );
  const opening = doc(schoolFor('ADMIN'), 'settings', 'opening');
  expect((await getDoc(opening)).data()?.customHolidays).toEqual(presets);
  expect((await getDoc(opening)).data()?.closures).toEqual({});

  await assertFails(
    updateDoc(opening, { customHolidays: { '08-01': 'No audit' } }),
  );
  const school = schoolFor('ADMIN');
  const invalidWrite = (customHolidays: unknown) =>
    runTransaction(school.firestore, async (transaction) => {
      transaction.update(doc(school, 'settings', 'opening'), {
        customHolidays,
      });
      writeManagementActivity(transaction, school, 'ADMIN', {
        kind: 'school-calendar-saved',
        subjectId: 'opening',
      });
    });
  await assertFails(invalidWrite({ '02-30': 'Impossible date' }));
  await assertFails(invalidWrite({ '04-31': 'Impossible date' }));
  await assertFails(invalidWrite({ '07-05': '' }));
  await assertFails(invalidWrite({ '07-05': ' '.repeat(4) }));
  await assertFails(invalidWrite({ '07-05': 'x'.repeat(41) }));
  await assertFails(invalidWrite({ '07-05': 123 }));
  await assertFails(invalidWrite(['Wrong type']));
  const full = Object.fromEntries(
    Array.from({ length: 16 }, (_, index) => [
      `01-${String(index + 1).padStart(2, '0')}`,
      'Closed',
    ]),
  );
  await assertFails(invalidWrite({ ...full, '02-01': 'Too many' }));
  await assertSucceeds(invalidWrite(full));
  expect((await getDoc(opening)).data()?.customHolidays).toEqual(full);

  // Saving only the class programs must retain the separately managed presets.
  await assertSucceeds(
    saveSchoolCalendar(
      school,
      'ADMIN',
      {
        closures: {},
        holidayPrograms: {
          camp: {
            name: 'Camp',
            startDate: '2030-06-01',
            endDate: '2030-06-02',
            openingTime: '09:00',
            closingTime: '15:00',
          },
        },
      },
      'programs',
    ),
  );
  expect((await getDoc(opening)).data()?.customHolidays).toEqual(full);
});

test('teachers cannot check in on a closure day; an admin still can', async () => {
  await setHours({ closures: { [day]: 'Sample closure' } });
  await assertFails(teacherCheckIn());
  await assertSucceeds(
    saveAttendance(schoolFor('ADMIN'), day, 'kid-a', 'in', undefined, 'ADMIN'),
  );
});

test('on a closure day a teacher checks in only listed students, within regular hours', async () => {
  const listKidA = () =>
    asOwner((school) =>
      setDoc(doc(school, 'programEnrollments', `${day}_kid-a`), {
        day,
        studentId: 'kid-a',
        addedBy: 'ADMIN',
        addedAt: new Date(),
      }),
    );
  // Listed, but the regular hours are over (they end at 00:01).
  await setHours({
    openingTime: '00:00',
    closingTime: '00:01',
    closures: { [day]: 'Sample holiday' },
  });
  await listKidA();
  await assertFails(teacherCheckIn());
  // Listed and within the regular hours.
  await setHours({ closures: { [day]: 'Sample holiday' } });
  await assertSucceeds(teacherCheckIn());
});

test('a closure day set to open uses its own hours for check-in and saving', async () => {
  await asOwner((school) =>
    setDoc(doc(school, 'programEnrollments', `${day}_kid-a`), {
      day,
      studentId: 'kid-a',
      addedBy: 'ADMIN',
      addedAt: new Date(),
    }),
  );
  const custom = (openingTime: string, closingTime: string) => ({
    closures: { [day]: 'Sample holiday' },
    closureHours: { [day]: { source: 'custom', openingTime, closingTime } },
  });
  // Today closes at the holiday's closing time, not the regular one.
  await setHours({ closingTime: '00:00', ...custom('00:00', '23:59') });
  await expect(
    saveTodayAttendance(schoolFor('ADMIN'), day, 'ADMIN'),
  ).rejects.toBeInstanceOf(BeforeClosingError);
  // The regular hours run all day, but the holiday opens at 23:58.
  await setHours(custom('23:58', '23:59'));
  await assertFails(teacherCheckIn());
  // The regular hours are over, but the holiday is open all day.
  await setHours({ closingTime: '00:01', ...custom('00:00', '23:59') });
  await assertSucceeds(teacherCheckIn());
});

test('a closure day set to open can be saved once its own hours are over', async () => {
  await setHours({
    closures: { [day]: 'Sample holiday' },
    closureHours: {
      [day]: { source: 'custom', openingTime: '00:00', closingTime: '00:01' },
    },
  });
  await assertSucceeds(saveTodayAttendance(schoolFor('ADMIN'), day, 'ADMIN'));
});

test('closure-day hours follow the regular and weekend hours they copy', async () => {
  const admin = schoolFor('ADMIN');
  const weekend = {
    name: 'Weekend program',
    startDate: '2030-01-05',
    endDate: '2030-03-31',
    openingTime: '09:00',
    closingTime: '15:00',
    kind: 'weekend' as const,
    weekdays: [6, 0],
  };
  await assertSucceeds(
    saveSchoolCalendar(admin, 'ADMIN', {
      closures: { '2030-01-01': 'New Year', '2030-01-21': 'MLK Day' },
      holidayPrograms: { weekend },
      closureHours: {
        '2030-01-01': {
          source: 'regular',
          openingTime: '00:00',
          closingTime: '23:59',
        },
        '2030-01-21': {
          source: 'weekend',
          programId: 'weekend',
          openingTime: '09:00',
          closingTime: '15:00',
        },
      },
    }),
  );
  const stored = async () =>
    (await getDoc(doc(admin, 'settings', 'opening'))).data()?.closureHours;
  await assertSucceeds(
    saveOpeningTime(admin, 'ADMIN', {
      openingTime: '07:30',
      closingTime: '18:00',
    }),
  );
  expect((await stored())['2030-01-01']).toEqual({
    source: 'regular',
    openingTime: '07:30',
    closingTime: '18:00',
  });
  const opening = parseSchoolCalendar(
    (await getDoc(doc(admin, 'settings', 'opening'))).data(),
  );
  await assertSucceeds(
    saveSchoolCalendar(
      admin,
      'ADMIN',
      {
        ...opening,
        holidayPrograms: { weekend: { ...weekend, openingTime: '10:00' } },
      },
      'programs',
    ),
  );
  expect((await stored())['2030-01-21']).toMatchObject({
    source: 'weekend',
    openingTime: '10:00',
  });
  // Without its weekend program the day keeps the hours it had, as custom.
  await assertSucceeds(
    saveSchoolCalendar(
      admin,
      'ADMIN',
      { ...opening, holidayPrograms: {} },
      'programs',
    ),
  );
  expect((await stored())['2030-01-21']).toEqual({
    source: 'custom',
    openingTime: '10:00',
    closingTime: '15:00',
  });
  // Removing the closure day drops its hours.
  await assertSucceeds(
    saveSchoolCalendar(
      admin,
      'ADMIN',
      {
        ...opening,
        holidayPrograms: {},
        closures: { '2030-01-01': 'New Year' },
        closureHours: (await stored()) as never,
      },
      'closures',
    ),
  );
  expect(Object.keys(await stored())).toEqual(['2030-01-01']);
  // The rules refuse a closureHours value that is not a map.
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      transaction.update(doc(admin, 'settings', 'opening'), {
        closureHours: 'open',
      });
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'school-calendar-saved',
        subjectId: 'opening',
      });
    }),
  );
});

test('a holiday program’s hours decide teacher check-in today', async () => {
  // Regular hours would allow it, but today's program opens at 23:59.
  await setHours(todayProgram('23:58', '23:59'));
  await assertFails(teacherCheckIn());
  // Regular hours would refuse it, but today's program is open all day.
  await asOwner((school) =>
    setDoc(doc(school, 'settings', 'opening'), {
      openingTime: '00:00',
      closingTime: '00:01',
      ...todayProgram('00:00', '23:59'),
    }),
  );
  await assertSucceeds(teacherCheckIn());
});

test('a save before the holiday program closes needs confirmation of its own hours', async () => {
  const admin = schoolFor('ADMIN');
  // The regular day has closed, but today's program closes at 23:59.
  await asOwner((school) =>
    setDoc(doc(school, 'settings', 'opening'), {
      openingTime: '00:00',
      closingTime: '00:00',
      ...todayProgram('00:00', '23:59'),
    }),
  );
  await expect(saveTodayAttendance(admin, day, 'ADMIN')).rejects.toBeInstanceOf(
    BeforeClosingError,
  );
  // A direct save of a clocked-out child is refused by the rules as well.
  await saveAttendance(admin, day, 'kid-a', 'in', undefined, 'ADMIN');
  const live = await asOwner(async (school) =>
    (
      await getDoc(doc(school, 'attendanceDays', day, 'records', 'kid-a'))
    ).data(),
  );
  await saveAttendance(
    admin,
    day,
    'kid-a',
    'out',
    {
      firstClockInAt: live!.firstClockInAt.toMillis(),
      clockInAt: live!.clockInAt.toMillis(),
    },
    'ADMIN',
  );
  await assertFails(bypassSave(admin));
  await expect(
    saveTodayAttendance(admin, day, 'ADMIN', '00:00'),
  ).rejects.toBeInstanceOf(BeforeClosingError);
  await assertFails(bypassSave(admin, '00:00'));
  // The regular day is still open, but today's program has closed.
  await setHours(todayProgram('00:00', '00:01'));
  await assertSucceeds(bypassSave(admin));
});

test('an admin can save early after confirming the holiday program closing time', async () => {
  const admin = schoolFor('ADMIN');
  await setHours(todayProgram('00:00', '23:59'));
  await assertSucceeds(saveTodayAttendance(admin, day, 'ADMIN', '23:59'));
});

test('the app saves once the holiday program has closed', async () => {
  const admin = schoolFor('ADMIN');
  await setHours(todayProgram('00:00', '00:01'));
  await assertSucceeds(saveTodayAttendance(admin, day, 'ADMIN'));
});

test('only an admin renames the school, and teachers can read the name', async () => {
  await assertFails(saveSchoolName(schoolFor('TEACHER'), 'TEACHER', 'Teacher'));
  await assertSucceeds(
    saveSchoolName(schoolFor('ADMIN'), 'ADMIN', 'Sample Sunflower School'),
  );
  const name = (await getDoc(schoolFor('TEACHER'))).data()?.name;
  expect(name).toBe('Sample Sunflower School');

  // Other school fields cannot change, and a rename needs its log entry.
  await assertFails(updateDoc(schoolFor('ADMIN'), { active: false }));
  await assertFails(
    updateDoc(schoolFor('ADMIN'), {
      name: 'No log',
      parentEnrollmentOpen: false,
    }),
  );
  await assertFails(updateDoc(schoolFor('ADMIN'), { name: 'No log' }));
  await assertFails(updateDoc(schoolFor('ADMIN'), { name: '   ' }));
  // The display has no access to the school document.
  await assertFails(getDoc(schoolFor('DISPLAY')));
});

// Saves kid-a with direct writes, as a modified client could.
async function bypassSave(
  admin: DocumentReference,
  earlySaveClosingTime?: string,
) {
  const { control, live } = await asOwner(async (school) => ({
    control: (await getDoc(doc(school, 'attendanceDays', day))).data(),
    live: (
      await getDoc(doc(school, 'attendanceDays', day, 'records', 'kid-a'))
    ).data(),
  }));
  const archived = {
    ...live,
    studentId: 'kid-a',
    generation: control!.generation,
    archivedAt: serverTimestamp(),
    archiveSource: 'manual-reset',
    capturedRevision: control!.revision,
  };
  const recordId = `g${control!.generation}_kid-a`;
  const batch = writeBatch(admin.firestore);
  batch.set(
    doc(admin, 'attendanceArchives', day, 'records', recordId),
    archived,
  );
  batch.set(
    doc(admin, 'attendanceArchives', day, 'scheduledRecords', recordId),
    archived,
  );
  batch.delete(doc(admin, 'attendanceDays', day, 'records', 'kid-a'));
  batch.delete(doc(admin, 'displayAttendanceDays', day, 'records', 'kid-a'));
  batch.delete(doc(admin, 'displayClockOutDays', day, 'records', 'kid-a'));
  batch.set(doc(admin, 'attendanceArchives', day), {
    day,
    archivedAt: serverTimestamp(),
    archiveSource: 'manual-reset',
    generation: control!.generation,
    capturedRevision: control!.revision,
    archivedBy: 'ADMIN',
    scheduledAt: serverTimestamp(),
    frozen: true,
    savedBy: 'ADMIN',
    ...(earlySaveClosingTime && { earlySaveClosingTime }),
  });
  batch.set(doc(admin, 'attendanceDays', day), {
    generation: control!.generation + 1,
    revision: control!.revision + 1,
    resetAt: serverTimestamp(),
    resetBy: 'ADMIN',
  });
  return batch.commit();
}
