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

test('an admin save freezes today like the 20:50 save and resets the board', async () => {
  const before = await liveRecords();
  const admin = schoolFor('ADMIN');
  await assertSucceeds(saveTodayAttendance(admin, day, 'ADMIN'));

  expect(await liveRecords()).toEqual({});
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
  expect(control?.resetAt).toBeInstanceOf(Timestamp);
  expect(display.empty).toBe(true);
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

  // A saved day cannot be saved again until the save is undone.
  await expect(saveTodayAttendance(admin, day, 'ADMIN')).rejects.toThrow();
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

test('the day cannot be saved before closing time or without one', async () => {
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
    // Bypassing the app: the rules refuse the save before closing time.
    await assertFails(bypassSave('23:59'));
  }
  await setClosing(undefined);
  await expect(
    saveTodayAttendanceNow(admin, day, 'ADMIN'),
  ).rejects.toBeInstanceOf(BeforeClosingError);
  expect(await liveRecords()).toEqual(before);
  expect(await readAttendanceSaveState(admin, day)).toEqual({ saved: false });
  await assertFails(bypassSaveWithoutClosing());

  // The same direct save succeeds after closing time.
  await assertSucceeds(bypassSave('00:00'));
});

async function bypassSaveWithoutClosing() {
  await setClosing(undefined);
  return bypassBatch();
}

// Saves only kid-c with direct writes, as a modified client could.
async function bypassSave(closingTime = '00:00') {
  await setClosing(closingTime);
  return bypassBatch();
}

async function bypassBatch() {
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
    archiveSource: 'manual-reset',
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
  batch.delete(doc(admin, 'attendanceDays', day, 'records', 'kid-c'));
  batch.delete(doc(admin, 'displayAttendanceDays', day, 'records', 'kid-c'));
  batch.delete(doc(admin, 'displayClockOutDays', day, 'records', 'kid-c'));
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
  });
  batch.set(doc(admin, 'attendanceDays', day), {
    generation: control!.generation + 1,
    revision: control!.revision + 1,
    resetAt: serverTimestamp(),
    resetBy: 'ADMIN',
  });
  return batch.commit();
}

test('only an admin can save, and saved copies must match the archive', async () => {
  await assertFails(saveTodayAttendance(schoolFor('TEACHER'), day, 'TEACHER'));
  await assertFails(saveTodayAttendance(schoolFor('DISPLAY'), day, 'DISPLAY'));

  const admin = schoolFor('ADMIN');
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

test('undo restores the saved check-ins and clock-outs to the board', async () => {
  const before = await liveRecords();
  const admin = schoolFor('ADMIN');
  await saveTodayAttendance(admin, day, 'ADMIN');
  await assertFails(undoTodayAttendanceSave(schoolFor('TEACHER'), day));
  await assertSucceeds(undoTodayAttendanceSave(admin, day));

  expect(await liveRecords()).toEqual(before);
  expect(await readAttendanceSaveState(admin, day)).toEqual({ saved: false });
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
    'g1_kid-a',
    'g1_kid-b',
    'g1_kid-c',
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
  expect(await liveRecords()).toEqual({});
  await assertSucceeds(undoTodayAttendanceSave(admin, day));
  expect(await liveRecords()).toEqual(before);
});

test('a child checked in after the save keeps the new record on undo', async () => {
  const admin = schoolFor('ADMIN');
  await saveTodayAttendance(admin, day, 'ADMIN');
  await saveAttendance(
    schoolFor('TEACHER'),
    day,
    'kid-a',
    'in',
    undefined,
    'TEACHER',
  );
  const fresh = (await liveRecords())['kid-a'];
  await undoTodayAttendanceSave(admin, day);

  const live = await liveRecords();
  expect(live['kid-a']).toEqual(fresh);
  expect(live['kid-b'].clockOutAt).toBeInstanceOf(Timestamp);
  const kept = await asOwner(async (school) =>
    getDoc(doc(school, 'attendanceArchives', day, 'records', 'g0_kid-a')),
  );
  expect(kept.exists()).toBe(true);
});

test('undo cannot forge times, and the 20:50 save cannot be undone', async () => {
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

  // The scheduled save has no savedBy: it stays frozen.
  await environment!.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), 'schools', schoolId, 'attendanceArchives', day),
      { savedBy: deleteField(), archivedBy: 'scheduled-archive' },
      { merge: true },
    );
  });
  expect(await readAttendanceSaveState(admin, day)).toMatchObject({
    saved: true,
    manual: false,
  });
  await expect(undoTodayAttendanceSave(admin, day)).rejects.toThrow();
  await assertFails(
    setDoc(
      doc(admin, 'attendanceArchives', day),
      {
        scheduledAt: deleteField(),
        frozen: deleteField(),
        undoneAt: serverTimestamp(),
      },
      { merge: true },
    ),
  );
});
