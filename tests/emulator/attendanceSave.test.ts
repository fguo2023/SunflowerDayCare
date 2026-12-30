import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  archiveAndResetAttendance,
  AttendanceAlreadySavedError,
  BeforeClosingError,
  isAfterClosing,
  readAttendanceSaveState,
  saveAttendance as saveAttendanceDuringHours,
  StudentsNotClockedOutError,
  saveTodayAttendance as saveTodayAttendanceNow,
  undoTodayAttendanceSave,
} from '../../src/features/attendance/firebaseAttendance';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-attendance-save';
const day = schoolDayAt(Date.now());
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
const kids = ['kid-a', 'kid-b', 'kid-c'];
let environment: RulesTestEnvironment | undefined;
let schoolId = '';
let schoolCount = 0;

function schoolFor(uid: string) {
  const db = environment!
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  return doc(db, 'schools', schoolId);
}

async function asOwner<T>(read: (school: DocumentReference) => Promise<T>) {
  let result: T | undefined;
  await environment!.withSecurityRulesDisabled(async (context) => {
    result = await read(
      doc(context.firestore() as unknown as Firestore, 'schools', schoolId),
    );
  });
  return result as T;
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
  schoolId = `save-school-${++schoolCount}`;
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
    batch.set(doc(school, 'settings', 'opening'), {
      openingTime: '00:00',
      closingTime: '23:59',
    });
    for (const kid of kids) {
      batch.set(doc(school, 'students', kid), {
        displayName: `Sample ${kid}`,
        active: true,
      });
      batch.set(doc(school, 'displayRoster', kid), {
        label: `Sample ${kid}`,
        active: true,
      });
    }
    await batch.commit();
  });
  // kid-a stays checked in, kid-b is clocked out, kid-c never arrives.
  const teacher = schoolFor('TEACHER');
  // kid-a and kid-b attend and are picked up; kid-c is absent.
  for (const kid of ['kid-a', 'kid-b']) {
    await saveAttendance(teacher, day, kid, 'in', undefined, 'TEACHER');
    await clockOut(kid);
  }
});

afterAll(async () => {
  await environment?.cleanup();
});

// Teachers check in during school hours and the day is saved after closing
// time, so the tests move the closing time around the current minute.
async function setClosing(closingTime: string | undefined) {
  await asOwner((school) =>
    setDoc(doc(school, 'settings', 'opening'), {
      openingTime: '00:00',
      ...(closingTime !== undefined && { closingTime }),
    }),
  );
}

async function saveAttendance(
  ...args: Parameters<typeof saveAttendanceDuringHours>
) {
  await setClosing('23:59');
  return saveAttendanceDuringHours(...args);
}

async function saveTodayAttendance(
  ...args: Parameters<typeof saveTodayAttendanceNow>
) {
  await setClosing('00:00');
  return saveTodayAttendanceNow(...args);
}

async function clockOut(kid: string) {
  const live = await asOwner(async (school) =>
    (await getDoc(doc(school, 'attendanceDays', day, 'records', kid))).data(),
  );
  await saveAttendance(
    schoolFor('TEACHER'),
    day,
    kid,
    'out',
    {
      firstClockInAt: live!.firstClockInAt.toMillis(),
      clockInAt: live!.clockInAt.toMillis(),
    },
    'TEACHER',
  );
}

async function liveRecords() {
  return asOwner(async (school) =>
    Object.fromEntries(
      (
        await getDocs(collection(school, 'attendanceDays', day, 'records'))
      ).docs.map((record) => [record.id, record.data()]),
    ),
  );
}

test('an admin save freezes today like the 20:50 save and keeps the board', async () => {
  const before = await liveRecords();
  const admin = schoolFor('ADMIN');
  await assertSucceeds(saveTodayAttendance(admin, day, 'ADMIN'));

  expect(await liveRecords()).toEqual(before);
  const state = await readAttendanceSaveState(admin, day);
  expect(state).toMatchObject({ saved: true, manual: true });

  const { header, records, frozen, control, display } = await asOwner(
    async (school) => {
      const archive = doc(school, 'attendanceArchives', day);
      return {
        header: (await getDoc(archive)).data(),
        records: await getDocs(collection(archive, 'records')),
        frozen: await getDocs(collection(archive, 'scheduledRecords')),
        control: (await getDoc(doc(school, 'attendanceDays', day))).data(),
        display: await getDocs(
          collection(school, 'displayAttendanceDays', day, 'records'),
        ),
      };
    },
  );
  expect(header).toMatchObject({ frozen: true, savedBy: 'ADMIN' });
  expect(header?.scheduledAt).toBeInstanceOf(Timestamp);
  expect(control?.resetAt).toBeUndefined();
  expect(display.docs.map((record) => record.data().status)).toEqual([
    'pickedUp',
    'pickedUp',
  ]);
  expect(records.size).toBe(2);
  expect(
    Object.fromEntries(frozen.docs.map((record) => [record.id, record.data()])),
  ).toEqual(
    Object.fromEntries(
      records.docs.map((record) => [record.id, record.data()]),
    ),
  );
  expect(
    records.docs.find(({ id }) => id === 'g0_kid-b')?.data().clockOutAt,
  ).toEqual(before['kid-b'].clockOutAt);

  // A teacher can still be looking at the old Save button after an admin saved.
  await expect(
    saveTodayAttendanceNow(schoolFor('TEACHER'), day, 'TEACHER'),
  ).rejects.toBeInstanceOf(AttendanceAlreadySavedError);
  expect(await readAttendanceSaveState(admin, day)).toEqual(state);
  expect(await liveRecords()).toEqual(before);
});

test('the day cannot be saved while a child is still checked in', async () => {
  const teacher = schoolFor('TEACHER');
  await saveAttendance(teacher, day, 'kid-c', 'in', undefined, 'TEACHER');
  const before = await liveRecords();
  const admin = schoolFor('ADMIN');
  await expect(saveTodayAttendance(admin, day, 'ADMIN')).rejects.toBeInstanceOf(
    StudentsNotClockedOutError,
  );
  await expect(saveTodayAttendance(admin, day, 'ADMIN')).rejects.toMatchObject({
    studentIds: ['kid-c'],
  });
  expect(await liveRecords()).toEqual(before);
  expect(await readAttendanceSaveState(admin, day)).toEqual({ saved: false });

  // Bypassing the app: the rules refuse to save a record with no clock-out.
  await assertFails(bypassSave());

  // The same direct save succeeds once the child is clocked out.
  await clockOut('kid-c');
  await assertSucceeds(bypassSave());
});

test('an early save requires the current closing time and still refuses missing hours', async () => {
  const admin = schoolFor('ADMIN');
  await saveAttendance(
    schoolFor('TEACHER'),
    day,
    'kid-c',
    'in',
    undefined,
    'TEACHER',
  );
  await clockOut('kid-c');
  const before = await liveRecords();
  // Skip the one minute of the day when 23:59 has already been reached.
  if (!isAfterClosing('23:59')) {
    await setClosing('23:59');
    await expect(
      saveTodayAttendanceNow(admin, day, 'ADMIN'),
    ).rejects.toBeInstanceOf(BeforeClosingError);
    // A direct write without acknowledgement is also refused.
    await assertFails(bypassSave('23:59'));
  }
  await setClosing(undefined);
  await expect(
    saveTodayAttendanceNow(admin, day, 'ADMIN'),
  ).rejects.toBeInstanceOf(BeforeClosingError);
  expect(await liveRecords()).toEqual(before);
  expect(await readAttendanceSaveState(admin, day)).toEqual({ saved: false });
  await assertFails(bypassSaveWithoutClosing());
  await assertFails(bypassBatch('17:30'));

  // The same direct save succeeds after closing time.
  await assertSucceeds(bypassSave('00:00'));
});

async function bypassSaveWithoutClosing() {
  await setClosing(undefined);
  return bypassBatch();
}

async function bypassSave(closingTime = '00:00') {
  await setClosing(closingTime);
  return bypassBatch();
}

test('an early save freezes the report, can be reset and can then be saved normally', async () => {
  const admin = schoolFor('ADMIN');
  const before = await liveRecords();
  await setClosing('23:59');
  const header = doc(admin, 'attendanceArchives', day);
  await expect(
    saveTodayAttendanceNow(admin, day, 'ADMIN', '17:30'),
  ).rejects.toBeInstanceOf(BeforeClosingError);
  await assertFails(bypassBatch('17:30'));
  await assertFails(
    saveTodayAttendanceNow(schoolFor('DISPLAY'), day, 'DISPLAY', '23:59'),
  );
  expect(await liveRecords()).toEqual(before);
  await assertSucceeds(saveTodayAttendanceNow(admin, day, 'ADMIN', '23:59'));
  expect((await getDoc(header)).data()).toMatchObject({
    earlySaveClosingTime: '23:59',
    frozen: true,
    savedBy: 'ADMIN',
  });
  expect((await getDocs(collection(header, 'scheduledRecords'))).size).toBe(2);
  expect(await liveRecords()).toEqual(before);
  await assertSucceeds(undoTodayAttendanceSave(admin, day));
  expect(await liveRecords()).toEqual(before);
  expect((await getDoc(header)).data()).not.toHaveProperty(
    'earlySaveClosingTime',
  );
  await assertSucceeds(saveTodayAttendance(admin, day, 'ADMIN'));
  expect((await getDoc(header)).data()).not.toHaveProperty(
    'earlySaveClosingTime',
  );
});

test('confirming an early save cannot bypass an outstanding clock-out', async () => {
  await setClosing('23:59');
  await saveAttendance(
    schoolFor('TEACHER'),
    day,
    'kid-c',
    'in',
    undefined,
    'TEACHER',
  );
  const admin = schoolFor('ADMIN');
  const before = await liveRecords();
  await expect(
    saveTodayAttendanceNow(admin, day, 'ADMIN', '23:59'),
  ).rejects.toBeInstanceOf(StudentsNotClockedOutError);
  await assertFails(bypassBatch('23:59'));
  expect(await liveRecords()).toEqual(before);
});

async function bypassBatch(earlySaveClosingTime?: string) {
  const admin = schoolFor('ADMIN');
  const control = await asOwner(async (school) =>
    (await getDoc(doc(school, 'attendanceDays', day))).data(),
  );
  const live = (await liveRecords())['kid-c'];
  const archived = {
    ...live,
    studentId: 'kid-c',
    generation: control!.generation,
    archivedAt: serverTimestamp(),
    archiveSource: 'manual-save',
    capturedRevision: control!.revision,
  };
  const recordId = `g${control!.generation}_kid-c`;
  const batch = writeBatch(admin.firestore);
  batch.set(
    doc(admin, 'attendanceArchives', day, 'records', recordId),
    archived,
  );
  batch.set(
    doc(admin, 'attendanceArchives', day, 'scheduledRecords', recordId),
    archived,
  );
  batch.set(doc(admin, 'displayAttendanceDays', day), { locked: true });
  batch.set(doc(admin, 'attendanceArchives', day), {
    day,
    archivedAt: serverTimestamp(),
    archiveSource: 'manual-save',
    generation: control!.generation,
    capturedRevision: control!.revision,
    archivedBy: 'ADMIN',
    scheduledAt: serverTimestamp(),
    frozen: true,
    savedBy: 'ADMIN',
    ...(earlySaveClosingTime && { earlySaveClosingTime }),
  });
  batch.update(doc(admin, 'attendanceDays', day), {
    revision: control!.revision + 1,
  });
  return batch.commit();
}

test('teachers and admins can save, only an admin resets, and saved copies must match the archive', async () => {
  await assertFails(saveTodayAttendance(schoolFor('DISPLAY'), day, 'DISPLAY'));

  // A teacher saves today (owner, 2026-12-25) and reads that it is saved.
  const teacher = schoolFor('TEACHER');
  const before = await liveRecords();
  await assertSucceeds(saveTodayAttendance(teacher, day, 'TEACHER'));
  expect(await readAttendanceSaveState(teacher, day)).toMatchObject({
    saved: true,
    manual: true,
  });
  expect(await liveRecords()).toEqual(before);
  // Teachers read only today's save state, never earlier archives.
  const [year, month, date] = day.split('-').map(Number);
  const yesterday = new Date(Date.UTC(year, month - 1, date - 1))
    .toISOString()
    .slice(0, 10);
  await assertFails(getDoc(doc(teacher, 'attendanceArchives', yesterday)));
  await assertFails(
    getDocs(collection(teacher, 'attendanceArchives', yesterday, 'records')),
  );
  // Only an administrator resets a save, the teacher's included.
  await assertFails(undoTodayAttendanceSave(teacher, day));
  const admin = schoolFor('ADMIN');
  await assertSucceeds(undoTodayAttendanceSave(admin, day));
  expect(await liveRecords()).toEqual(before);

  await saveTodayAttendance(admin, day, 'ADMIN');
  await assertFails(
    setDoc(
      doc(admin, 'attendanceArchives', day, 'scheduledRecords', 'g0_kid-c'),
      {
        studentId: 'kid-c',
        generation: 0,
        firstClockInAt: Timestamp.fromMillis(1000),
        clockInAt: Timestamp.fromMillis(1000),
        clockOutAt: null,
        archivedAt: Timestamp.fromMillis(1000),
        archiveSource: 'manual-reset',
        capturedRevision: 0,
      },
    ),
  );
});

test('reopening keeps live times and removes today’s frozen report', async () => {
  const before = await liveRecords();
  const admin = schoolFor('ADMIN');
  await saveTodayAttendance(admin, day, 'ADMIN');
  await assertFails(undoTodayAttendanceSave(schoolFor('TEACHER'), day));
  await assertSucceeds(undoTodayAttendanceSave(admin, day));

  expect(await liveRecords()).toEqual(before);
  expect(await readAttendanceSaveState(admin, day)).toMatchObject({
    saved: false,
    reopened: true,
  });
  const { header, records, frozen, control, display, clockOuts } =
    await asOwner(async (school) => {
      const archive = doc(school, 'attendanceArchives', day);
      return {
        header: (await getDoc(archive)).data(),
        records: await getDocs(collection(archive, 'records')),
        frozen: await getDocs(collection(archive, 'scheduledRecords')),
        control: (await getDoc(doc(school, 'attendanceDays', day))).data(),
        display: Object.fromEntries(
          (
            await getDocs(
              collection(school, 'displayAttendanceDays', day, 'records'),
            )
          ).docs.map((record) => [record.id, record.data().status]),
        ),
        clockOuts: Object.fromEntries(
          (
            await getDocs(
              collection(school, 'displayClockOutDays', day, 'records'),
            )
          ).docs.map((record) => [record.id, record.data()]),
        ),
      };
    });
  expect(header?.scheduledAt).toBeUndefined();
  expect(header?.frozen).toBeUndefined();
  expect(records.empty).toBe(true);
  expect(frozen.empty).toBe(true);
  expect(control?.resetAt).toBeUndefined();
  expect(display).toEqual({ 'kid-a': 'pickedUp', 'kid-b': 'pickedUp' });
  for (const kid of ['kid-a', 'kid-b'])
    expect(clockOuts[kid]).toEqual({
      clockInAt: before[kid].clockInAt,
      clockOutAt: before[kid].clockOutAt,
    });

  // The day can be updated and saved again.
  await saveAttendance(
    schoolFor('TEACHER'),
    day,
    'kid-c',
    'in',
    undefined,
    'TEACHER',
  );
  await clockOut('kid-c');
  await assertSucceeds(saveTodayAttendance(admin, day, 'ADMIN'));
  const frozenAgain = await asOwner(async (school) =>
    getDocs(collection(school, 'attendanceArchives', day, 'scheduledRecords')),
  );
  expect(frozenAgain.docs.map(({ id }) => id).sort()).toEqual([
    'g0_kid-a',
    'g0_kid-b',
    'g0_kid-c',
  ]);
});

// Firestore rules allow a limited number of document lookups per request:
// 15 children on the board is the largest save and undo verified here.
test('a class of 15 can be saved and restored in one step', async () => {
  const extra = Array.from({ length: 13 }, (_, index) => `kid-x${index}`);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    for (const kid of extra) {
      batch.set(doc(school, 'students', kid), {
        displayName: `Sample ${kid}`,
        active: true,
      });
      batch.set(doc(school, 'displayRoster', kid), {
        label: `Sample ${kid}`,
        active: true,
      });
    }
    await batch.commit();
  });
  for (const kid of extra) {
    await saveAttendance(
      schoolFor('TEACHER'),
      day,
      kid,
      'in',
      undefined,
      'TEACHER',
    );
    await clockOut(kid);
  }
  const before = await liveRecords();
  expect(Object.keys(before)).toHaveLength(15);
  const admin = schoolFor('ADMIN');
  await assertSucceeds(saveTodayAttendance(admin, day, 'ADMIN'));
  expect(await liveRecords()).toEqual(before);
  await assertSucceeds(undoTodayAttendanceSave(admin, day));
  expect(await liveRecords()).toEqual(before);
});

test('manual save locks new and repeat check-in until admin reopens today', async () => {
  const admin = schoolFor('ADMIN');
  const before = await liveRecords();
  await saveTodayAttendance(admin, day, 'ADMIN');
  for (const uid of ['TEACHER', 'ADMIN']) {
    const staff = schoolFor(uid);
    await assertFails(
      saveAttendance(staff, day, 'kid-c', 'in', undefined, uid),
    );
    const prior = before['kid-a'];
    await assertFails(
      saveAttendance(
        staff,
        day,
        'kid-a',
        'in',
        {
          firstClockInAt: prior.firstClockInAt.toMillis(),
          clockInAt: prior.clockInAt.toMillis(),
          clockOut: { at: prior.clockOutAt.toMillis(), method: 'manual' },
        },
        uid,
      ),
    );
  }
  expect(await liveRecords()).toEqual(before);
  await assertSucceeds(undoTodayAttendanceSave(admin, day));
  await assertSucceeds(
    saveAttendance(admin, day, 'kid-c', 'in', undefined, 'ADMIN'),
  );
});

test('undo cannot forge times or bypass the lock', async () => {
  const admin = schoolFor('ADMIN');
  await saveTodayAttendance(admin, day, 'ADMIN');
  const db = admin.firestore;
  const control = await asOwner(async (school) =>
    (await getDoc(doc(school, 'attendanceDays', day))).data(),
  );

  function forgedUndo(clockInAt: Timestamp) {
    const batch = writeBatch(db);
    batch.update(doc(admin, 'attendanceArchives', day), {
      scheduledAt: deleteField(),
      frozen: deleteField(),
      savedBy: deleteField(),
      undoneAt: serverTimestamp(),
    });
    batch.update(doc(admin, 'attendanceDays', day), {
      revision: control!.revision + 1,
      resetAt: deleteField(),
      resetBy: deleteField(),
    });
    batch.set(doc(admin, 'attendanceDays', day, 'records', 'kid-c'), {
      firstClockInAt: clockInAt,
      clockInAt,
      clockOutAt: null,
    });
    batch.set(doc(admin, 'displayAttendanceDays', day, 'records', 'kid-c'), {
      status: 'checkedIn',
    });
    batch.set(doc(admin, 'displayClockOutDays', day, 'records', 'kid-c'), {
      clockInAt,
    });
    return batch.commit();
  }
  // kid-c was never saved: no record may appear for it with an old time.
  await assertFails(forgedUndo(Timestamp.fromMillis(1000)));

  // kid-b's saved record cannot come back with a different clock-out time.
  const saved = await asOwner(async (school) =>
    (
      await getDoc(
        doc(school, 'attendanceArchives', day, 'records', 'g0_kid-b'),
      )
    ).data(),
  );
  const forgedOut = Timestamp.fromMillis(saved!.clockOutAt.toMillis() + 60_000);
  const batch = writeBatch(db);
  batch.update(doc(admin, 'attendanceArchives', day), {
    scheduledAt: deleteField(),
    frozen: deleteField(),
    savedBy: deleteField(),
    undoneAt: serverTimestamp(),
  });
  batch.update(doc(admin, 'attendanceDays', day), {
    revision: control!.revision + 1,
    resetAt: deleteField(),
    resetBy: deleteField(),
  });
  batch.set(doc(admin, 'attendanceDays', day, 'records', 'kid-b'), {
    firstClockInAt: saved!.firstClockInAt,
    clockInAt: saved!.clockInAt,
    clockOutAt: forgedOut,
  });
  batch.set(doc(admin, 'displayAttendanceDays', day, 'records', 'kid-b'), {
    status: 'pickedUp',
  });
  batch.set(doc(admin, 'displayClockOutDays', day, 'records', 'kid-b'), {
    clockInAt: saved!.clockInAt,
    clockOutAt: forgedOut,
  });
  batch.delete(doc(admin, 'attendanceArchives', day, 'records', 'g0_kid-b'));
  await assertFails(batch.commit());

  // A teacher cannot unfreeze the saved report.
  await assertFails(
    setDoc(
      doc(schoolFor('TEACHER'), 'attendanceArchives', day),
      {
        scheduledAt: deleteField(),
        frozen: deleteField(),
        savedBy: deleteField(),
        undoneAt: serverTimestamp(),
      },
      { merge: true },
    ),
  );
});

test('automatic archive locks check-in and clock-out even when a child is still in', async () => {
  const admin = schoolFor('ADMIN');
  const teacher = schoolFor('TEACHER');
  await saveAttendance(teacher, day, 'kid-c', 'in', undefined, 'TEACHER');
  const before = await liveRecords();
  await asOwner(async (school) => {
    const archive = doc(school, 'attendanceArchives', day);
    const batch = writeBatch(school.firestore);
    for (const [studentId, value] of Object.entries(before)) {
      const record = {
        ...value,
        studentId,
        generation: 0,
        archivedAt: serverTimestamp(),
        archiveSource: 'scheduled',
      };
      for (const part of ['records', 'scheduledRecords'])
        batch.set(doc(archive, part, 'g0_' + studentId), record);
    }
    batch.set(archive, {
      day,
      archiveSource: 'scheduled',
      archivedBy: 'scheduled-archive',
      generation: 0,
      scheduledAt: serverTimestamp(),
      frozen: true,
    });
    await batch.commit();
  });
  const automatic = await readAttendanceSaveState(admin, day);
  expect(automatic).toMatchObject({ saved: true, manual: false });
  // A manual retry must not replace an automatic save, even when a child
  // still needs a clock-out. Check the archive before validating live times.
  await expect(
    saveTodayAttendanceNow(admin, day, 'ADMIN'),
  ).rejects.toBeInstanceOf(AttendanceAlreadySavedError);
  expect(await readAttendanceSaveState(admin, day)).toEqual(automatic);
  expect(await liveRecords()).toEqual(before);
  await assertFails(undoTodayAttendanceSave(teacher, day));
  await expect(
    archiveAndResetAttendance(admin, day, 'ADMIN'),
  ).rejects.toThrow();
  await assertFails(
    saveAttendance(
      teacher,
      day,
      'kid-a',
      'in',
      {
        firstClockInAt: before['kid-a'].firstClockInAt.toMillis(),
        clockInAt: before['kid-a'].clockInAt.toMillis(),
        clockOut: {
          at: before['kid-a'].clockOutAt.toMillis(),
          method: 'manual',
        },
      },
      'TEACHER',
    ),
  );
  // A stale client can submit a valid clock-out directly, without reading the header.
  const control = doc(admin, 'attendanceDays', day);
  const records = collection(
    admin,
    'attendanceArchives',
    day,
    'scheduledRecords',
  );
  const revision = (await getDoc(control)).data()!.revision;
  function directClockOut() {
    const batch = writeBatch(admin.firestore);
    batch.update(control, { revision: revision + 1 });
    batch.update(doc(control, 'records', 'kid-c'), {
      clockOutAt: serverTimestamp(),
      clockOutBy: 'ADMIN',
      clockOutByName: 'Sample ADMIN',
    });
    batch.set(doc(admin, 'displayAttendanceDays', day, 'records', 'kid-c'), {
      status: 'pickedUp',
    });
    batch.set(doc(admin, 'displayClockOutDays', day, 'records', 'kid-c'), {
      clockInAt: before['kid-c'].clockInAt,
      clockOutAt: serverTimestamp(),
    });
    return batch.commit();
  }
  await assertFails(directClockOut());
  await assertFails(clockOut('kid-c'));
  await assertFails(
    saveAttendance(
      admin,
      day,
      'kid-c',
      'out',
      {
        firstClockInAt: before['kid-c'].firstClockInAt.toMillis(),
        clockInAt: before['kid-c'].clockInAt.toMillis(),
      },
      'ADMIN',
    ),
  );
  expect(await liveRecords()).toEqual(before);
  await assertSucceeds(undoTodayAttendanceSave(admin, day));
  expect(await readAttendanceSaveState(admin, day)).toMatchObject({
    saved: false,
    reopened: true,
  });
  expect((await getDocs(records)).empty).toBe(true);
  expect(await liveRecords()).toEqual(before);
  await assertSucceeds(directClockOut());
  await assertSucceeds(saveTodayAttendance(admin, day, 'ADMIN'));
});

// Who clocked the child out (owner, 2026-12-25): the account and its member
// name at that moment, kept through the save, and never forged.
test('a clock-out records the staff account and name, and cannot forge them', async () => {
  const before = await liveRecords();
  for (const kid of ['kid-a', 'kid-b']) {
    expect(before[kid].clockOutBy).toBe('TEACHER');
    expect(before[kid].clockOutByName).toBe('Sample TEACHER');
  }

  await saveAttendance(
    schoolFor('TEACHER'),
    day,
    'kid-c',
    'in',
    undefined,
    'TEACHER',
  );
  const live = (await liveRecords())['kid-c'];
  const expected = {
    firstClockInAt: live.firstClockInAt.toMillis(),
    clockInAt: live.clockInAt.toMillis(),
  };
  // The client names its own account; another account is refused.
  await assertFails(
    saveAttendanceDuringHours(
      schoolFor('TEACHER'),
      day,
      'kid-c',
      'out',
      expected,
      'ADMIN',
    ),
  );

  async function clockOutDirect(fields: Record<string, unknown>) {
    const control = await asOwner(async (school) =>
      (await getDoc(doc(school, 'attendanceDays', day))).data(),
    );
    const school = schoolFor('TEACHER');
    const batch = writeBatch(school.firestore);
    batch.update(doc(school, 'attendanceDays', day, 'records', 'kid-c'), {
      clockOutAt: serverTimestamp(),
      ...fields,
    });
    batch.set(doc(school, 'displayAttendanceDays', day, 'records', 'kid-c'), {
      status: 'pickedUp',
    });
    batch.set(doc(school, 'displayClockOutDays', day, 'records', 'kid-c'), {
      clockInAt: live.clockInAt,
      clockOutAt: serverTimestamp(),
    });
    batch.update(doc(school, 'attendanceDays', day), {
      revision: (control?.revision ?? 0) + 1,
    });
    return batch.commit();
  }
  await assertFails(clockOutDirect({}));
  await assertFails(
    clockOutDirect({ clockOutBy: 'TEACHER', clockOutByName: 'Sample ADMIN' }),
  );
  await assertFails(
    clockOutDirect({ clockOutBy: 'ADMIN', clockOutByName: 'Sample ADMIN' }),
  );
  await assertSucceeds(
    clockOutDirect({ clockOutBy: 'TEACHER', clockOutByName: 'Sample TEACHER' }),
  );

  // Checking in again clears who clocked out; keeping it is refused.
  const out = (await liveRecords())['kid-c'];
  const school = schoolFor('TEACHER');
  const control = await asOwner(async (owner) =>
    (await getDoc(doc(owner, 'attendanceDays', day))).data(),
  );
  const again = writeBatch(school.firestore);
  again.set(doc(school, 'attendanceDays', day, 'records', 'kid-c'), {
    firstClockInAt: out.firstClockInAt,
    clockInAt: serverTimestamp(),
    clockOutAt: null,
    clockInBy: 'TEACHER',
    clockInByName: 'Sample TEACHER',
    clockOutBy: 'TEACHER',
    clockOutByName: 'Sample TEACHER',
  });
  again.set(doc(school, 'displayAttendanceDays', day, 'records', 'kid-c'), {
    status: 'checkedIn',
  });
  again.set(
    doc(school, 'displayClockOutDays', day, 'records', 'kid-c'),
    { clockInAt: serverTimestamp() },
    { merge: true },
  );
  again.update(doc(school, 'attendanceDays', day), {
    revision: (control?.revision ?? 0) + 1,
  });
  await assertFails(again.commit());

  // A rename later does not change the saved name; the save keeps it.
  await asOwner((owner) =>
    setDoc(
      doc(owner, 'members', 'TEACHER'),
      { displayName: 'Sample Renamed' },
      { merge: true },
    ),
  );
  await saveTodayAttendance(schoolFor('ADMIN'), day, 'ADMIN');
  const archived = await asOwner(async (owner) =>
    getDocs(collection(owner, 'attendanceArchives', day, 'records')),
  );
  expect(
    archived.docs.map((record) => record.data().clockOutByName).sort(),
  ).toEqual(['Sample TEACHER', 'Sample TEACHER', 'Sample TEACHER']);
  await assertSucceeds(undoTodayAttendanceSave(schoolFor('ADMIN'), day));
  expect((await liveRecords())['kid-c'].clockOutByName).toBe('Sample TEACHER');
});

// Who checked the child in (owner, 2026-12-26): the account and its member
// name, set at every check-in, kept through clock-out, the save and undo.
test('a check-in records the staff account and name, and cannot forge or change them', async () => {
  const before = await liveRecords();
  for (const kid of ['kid-a', 'kid-b']) {
    expect(before[kid].clockInBy).toBe('TEACHER');
    expect(before[kid].clockInByName).toBe('Sample TEACHER');
  }
  await setClosing('23:59');

  async function writeDirect(
    uid: string,
    record: Record<string, unknown>,
    status: 'checkedIn' | 'pickedUp',
    create: boolean,
  ) {
    const control = await asOwner(async (school) =>
      (await getDoc(doc(school, 'attendanceDays', day))).data(),
    );
    const school = schoolFor(uid);
    const batch = writeBatch(school.firestore);
    const path = doc(school, 'attendanceDays', day, 'records', 'kid-c');
    if (create) batch.set(path, record);
    else batch.update(path, record);
    batch.set(doc(school, 'displayAttendanceDays', day, 'records', 'kid-c'), {
      status,
    });
    batch.set(
      doc(school, 'displayClockOutDays', day, 'records', 'kid-c'),
      status === 'checkedIn'
        ? { clockInAt: serverTimestamp() }
        : { clockInAt: record.clockInAt, clockOutAt: serverTimestamp() },
      { merge: true },
    );
    batch.update(doc(school, 'attendanceDays', day), {
      revision: (control?.revision ?? 0) + 1,
    });
    return batch.commit();
  }
  const checkIn = (fields: Record<string, unknown>) =>
    writeDirect(
      'TEACHER',
      {
        firstClockInAt: serverTimestamp(),
        clockInAt: serverTimestamp(),
        clockOutAt: null,
        ...fields,
      },
      'checkedIn',
      true,
    );
  await assertFails(checkIn({}));
  await assertFails(
    checkIn({ clockInBy: 'ADMIN', clockInByName: 'Sample ADMIN' }),
  );
  await assertFails(
    checkIn({ clockInBy: 'TEACHER', clockInByName: 'Sample ADMIN' }),
  );
  await assertSucceeds(
    checkIn({ clockInBy: 'TEACHER', clockInByName: 'Sample TEACHER' }),
  );

  // Clocking out cannot rewrite who checked the child in.
  const live = (await liveRecords())['kid-c'];
  await assertFails(
    writeDirect(
      'ADMIN',
      {
        clockInAt: live.clockInAt,
        clockOutAt: serverTimestamp(),
        clockOutBy: 'ADMIN',
        clockOutByName: 'Sample ADMIN',
        clockInBy: 'ADMIN',
        clockInByName: 'Sample ADMIN',
      },
      'pickedUp',
      false,
    ),
  );
  const expected = {
    firstClockInAt: live.firstClockInAt.toMillis(),
    clockInAt: live.clockInAt.toMillis(),
  };
  await saveAttendance(
    schoolFor('ADMIN'),
    day,
    'kid-c',
    'out',
    expected,
    'ADMIN',
  );
  const out = (await liveRecords())['kid-c'];
  expect(out).toMatchObject({
    clockInBy: 'TEACHER',
    clockInByName: 'Sample TEACHER',
    clockOutBy: 'ADMIN',
    clockOutByName: 'Sample ADMIN',
  });

  // Checking in again names the new account.
  await saveAttendance(
    schoolFor('ADMIN'),
    day,
    'kid-c',
    'in',
    {
      firstClockInAt: out.firstClockInAt.toMillis(),
      clockInAt: out.clockInAt.toMillis(),
      clockOut: { at: out.clockOutAt.toMillis(), method: 'manual' },
    },
    'ADMIN',
  );
  await clockOut('kid-c');
  expect((await liveRecords())['kid-c']).toMatchObject({
    clockInBy: 'ADMIN',
    clockInByName: 'Sample ADMIN',
    clockOutBy: 'TEACHER',
  });

  // The save and its undo keep both names.
  await saveTodayAttendance(schoolFor('ADMIN'), day, 'ADMIN');
  const archived = await asOwner(async (owner) =>
    getDocs(collection(owner, 'attendanceArchives', day, 'records')),
  );
  expect(
    archived.docs.map((record) => record.data().clockInByName).sort(),
  ).toEqual(['Sample ADMIN', 'Sample TEACHER', 'Sample TEACHER']);
  await assertSucceeds(undoTodayAttendanceSave(schoolFor('ADMIN'), day));
  expect((await liveRecords())['kid-c']).toMatchObject({
    clockInBy: 'ADMIN',
    clockInByName: 'Sample ADMIN',
  });
});
