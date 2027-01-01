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
  getDocs,
  collection,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import {
  submitPickupArrival,
  cancelPickupArrival,
  submitPickupEstimate,
} from '../../src/features/pickup/firebasePickupRequests';
import { savePickupMessage } from '../../src/features/pickup/pickupMessages';
import {
  saveTodayAttendance,
  undoTodayAttendanceSave,
} from '../../src/features/attendance/firebaseAttendance';
import { saveAttendance } from '../../src/features/attendance/firebaseAttendance';
import {
  clearPickupReady,
  markPickupReady,
  NotCheckedInError,
  pickupReadyDocument,
} from '../../src/features/attendance/pickupReady';
import {
  cancelDropoffEstimate,
  dropoffEstimateDocument,
  dropoffMessageDocument,
  parseDropoffEstimate,
  saveDropoffMessage,
  submitDropoffEstimate,
  watchDropoffEstimates,
} from '../../src/features/pickup/dropoffEstimates';
import {
  deletePrivateMessage,
  messageOwnerDocument,
  staffMessages,
} from '../../src/features/pickup/privateMessages';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-ready-dropoff';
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

/** One school: an administrator, a teacher, a display, two parents (one
 * linked to kid-1 as mother, one linked to kid-2), and two students. */
async function seed() {
  schoolId = `ready-school-${++schoolCount}`;
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true });
    for (const [uid, role] of [
      ['ADMIN', 'ADMIN'],
      ['TEACHER', 'TEACHER'],
      ['DISPLAY', 'DISPLAY'],
      ['PARENT', 'PARENT'],
      ['OTHER_PARENT', 'PARENT'],
      ['LINKED', 'PARENT'],
    ])
      batch.set(doc(school, 'members', uid), {
        role,
        active: true,
        displayName: `Sample ${uid}`,
      });
    for (const id of ['kid-1', 'kid-2'])
      batch.set(doc(school, 'students', id), {
        active: true,
        displayName: 'Sample ' + id,
      });
    batch.set(doc(school, 'guardians', 'kid-1', 'grants', 'PARENT'), {
      authorized: true,
      relationship: 'mother',
      relationshipNote: '',
    });
    batch.set(doc(school, 'guardians', 'kid-2', 'grants', 'OTHER_PARENT'), {
      authorized: true,
      relationship: 'father',
      relationshipNote: '',
    });
    batch.set(doc(school, 'guardians', 'kid-1', 'grants', 'LINKED'), {
      authorized: true,
      relationship: 'mother',
      relationshipNote: '',
    });
    await batch.commit();
  });
}

async function serverDoc(path: string[]) {
  let data: Record<string, unknown> | undefined;
  await environment!.withSecurityRulesDisabled(async (context) => {
    const [first, ...rest] = path;
    data = (
      await getDoc(
        doc(doc(context.firestore(), 'schools', schoolId), first, ...rest),
      )
    ).data();
  });
  return data;
}

async function checkIn(studentId: string) {
  const admin = schoolFor('ADMIN');
  await saveAttendance(admin, today, studentId, 'in', undefined, 'ADMIN');
  const record = await serverDoc([
    'attendanceDays',
    today,
    'records',
    studentId,
  ]);
  return {
    clockInAt: (record!.clockInAt as Timestamp).toMillis(),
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
  await seed();
});

afterAll(async () => {
  await environment?.cleanup();
});

test('pickup before check-in permits a verified same-day first check-in and keeps the pickup open', async () => {
  const parent = schoolFor('PARENT');
  const teacher = schoolFor('TEACHER');
  const student = 'kid-1';
  const minute = Math.floor(Date.now() / 60_000) * 60_000;
  const checkInAt = (at: number) =>
    saveAttendance(teacher, today, student, 'in', undefined, 'TEACHER', at);
  await assertFails(checkInAt(minute));
  await submitDropoffEstimate(parent, today, student, 'PARENT', 'arrived');
  await assertFails(checkInAt(minute));
  await submitPickupArrival(parent, today, student, 'PARENT');
  await assertFails(checkInAt(minute + 60 * 60_000));
  await assertFails(checkInAt(minute - 25 * 60 * 60_000));
  await assertFails(checkInAt(minute - 1));
  await assertFails(
    saveAttendance(parent, today, student, 'in', undefined, 'PARENT', minute),
  );
  await assertFails(
    saveAttendance(teacher, today, 'kid-2', 'in', undefined, 'TEACHER', minute),
  );
  await assertSucceeds(checkInAt(minute));
  const entry = await serverDoc(['attendanceDays', today, 'records', student]);
  const selected = Timestamp.fromMillis(minute);
  expect(entry?.firstClockInAt).toEqual(selected);
  expect(entry?.clockInAt).toEqual(selected);
  expect(entry?.clockOutAt).toBeNull();
  expect(entry?.clockInBy).toBe('TEACHER');
  expect(
    (await serverDoc(['displayClockOutDays', today, 'records', student]))
      ?.clockInAt,
  ).toEqual(selected);
  expect(
    await serverDoc(['dropoffEstimateDays', today, 'records', student]),
  ).toBeUndefined();
  expect((await serverDoc(['activePickups', student]))?.status).toBe('arrived');
  await expect(checkInAt(minute)).rejects.toThrow('Attendance changed');
  await assertSucceeds(
    saveAttendance(
      teacher,
      today,
      student,
      'out',
      { clockInAt: minute },
      'TEACHER',
    ),
  );
  expect(await serverDoc(['activePickups', student])).toBeUndefined();
});

test('pickup countdown permits explicit time and blank make-up records server time', async () => {
  const teacher = schoolFor('TEACHER');
  const minute = Math.floor(Date.now() / 60_000) * 60_000;
  await submitPickupEstimate(schoolFor('PARENT'), today, 'kid-1', 'PARENT', 10);
  await assertSucceeds(
    saveAttendance(teacher, today, 'kid-1', 'in', undefined, 'TEACHER', minute),
  );
  await submitPickupArrival(
    schoolFor('OTHER_PARENT'),
    today,
    'kid-2',
    'OTHER_PARENT',
  );
  const before = Date.now();
  await assertSucceeds(
    saveAttendance(teacher, today, 'kid-2', 'in', undefined, 'TEACHER'),
  );
  const entry = await serverDoc(['attendanceDays', today, 'records', 'kid-2']);
  expect((entry?.clockInAt as Timestamp).toMillis()).toBeGreaterThanOrEqual(
    before,
  );
  expect(entry?.firstClockInAt).toEqual(entry?.clockInAt);
});

test('manual save closes both directions and parents see only the lock until admin reopens', async () => {
  const parent = schoolFor('PARENT');
  const admin = schoolFor('ADMIN');
  const flag = doc(parent, 'displayAttendanceDays', today);
  const header = doc(parent, 'attendanceArchives', today);
  const arrive = () => submitPickupArrival(parent, today, 'kid-1', 'PARENT');
  const estimate = () =>
    submitPickupEstimate(parent, today, 'kid-1', 'PARENT', 10);
  const dropoff = () =>
    submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 15);
  await assertSucceeds(dropoff());
  await assertSucceeds(estimate());
  expect((await getDoc(flag)).exists()).toBe(false);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const ref = doc(context.firestore(), 'schools', schoolId);
    await setDoc(doc(ref, 'settings', 'opening'), {
      openingTime: '00:00',
      closingTime: '00:01',
    });
  });
  await assertSucceeds(saveTodayAttendance(admin, today, 'ADMIN', '00:01'));
  expect((await getDoc(flag)).data()).toEqual({ locked: true });
  await assertFails(getDoc(header));
  await assertFails(getDocs(collection(parent, 'displayAttendanceDays')));
  await assertFails(deleteDoc(flag));
  await assertFails(setDoc(flag, { locked: false }));
  await assertFails(dropoff());
  await assertFails(
    submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 'arrived'),
  );
  await assertFails(cancelDropoffEstimate(parent, today, 'kid-1'));
  await assertFails(estimate());
  await assertFails(arrive());
  await assertFails(
    saveDropoffMessage(parent, today, 'kid-1', 'PARENT', undefined, 'Demo'),
  );
  await assertFails(
    savePickupMessage(parent, today, 'kid-1', 'PARENT', undefined, 'Demo'),
  );
  await assertSucceeds(undoTodayAttendanceSave(admin, today));
  expect((await getDoc(flag)).exists()).toBe(false);
  await assertSucceeds(estimate());
  const request = await assertSucceeds(arrive());
  const cancel = () => cancelPickupArrival(parent, 'kid-1', request, 'PARENT');
  await assertSucceeds(saveTodayAttendance(admin, today, 'ADMIN', '00:01'));
  await assertFails(cancel());
  await assertSucceeds(undoTodayAttendanceSave(admin, today));
  await assertSucceeds(cancel());
});

test('an automatic archive blocks family pickup updates, messaging and staff readiness', async () => {
  const parent = schoolFor('PARENT');
  const admin = schoolFor('ADMIN');
  await checkIn('kid-1');
  await markPickupReady(admin, today, 'kid-1', 'ADMIN');
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    'Sample',
  );
  const ref = doc(admin, 'attendanceArchives', today);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    await setDoc(doc(school, 'attendanceArchives', today), {
      day: today,
      scheduledAt: serverTimestamp(),
      archiveSource: 'scheduled',
      frozen: true,
    });
  });
  await assertFails(clearPickupReady(admin, today, 'kid-1'));
  await assertFails(
    deleteDoc(doc(admin, 'pickupMessageDays', today, 'records', 'kid-1')),
  );
  await assertFails(submitPickupEstimate(parent, today, 'kid-1', 'PARENT', 10));
  await assertFails(submitPickupArrival(parent, today, 'kid-1', 'PARENT'));
  expect((await getDoc(ref)).data()?.frozen).toBe(true);
  await assertSucceeds(undoTodayAttendanceSave(admin, today));
  await assertSucceeds(clearPickupReady(admin, today, 'kid-1'));
  await assertSucceeds(
    deleteDoc(doc(admin, 'pickupMessageDays', today, 'records', 'kid-1')),
  );
});

test('staff mark a checked-in child ready; a linked parent reads it; clock-out ends it', async () => {
  const teacher = schoolFor('TEACHER');
  const admin = schoolFor('ADMIN');
  // Not checked in yet: refused by the app and by the rules.
  await expect(
    markPickupReady(teacher, today, 'kid-1', 'TEACHER'),
  ).rejects.toBeInstanceOf(NotCheckedInError);
  await assertFails(
    setDoc(pickupReadyDocument(teacher, today, 'kid-1'), {
      readyAt: serverTimestamp(),
      readyBy: 'TEACHER',
    }),
  );
  const expected = await checkIn('kid-1');
  await markPickupReady(teacher, today, 'kid-1', 'TEACHER');
  const ready = await serverDoc(['pickupReadyDays', today, 'records', 'kid-1']);
  expect(ready?.readyBy).toBe('TEACHER');
  expect(ready?.readyAt).toBeInstanceOf(Timestamp);

  // The linked parent reads it; another parent and the display do not.
  await assertSucceeds(
    getDoc(pickupReadyDocument(schoolFor('PARENT'), today, 'kid-1')),
  );
  await assertFails(
    getDoc(pickupReadyDocument(schoolFor('OTHER_PARENT'), today, 'kid-1')),
  );
  await assertFails(
    getDoc(pickupReadyDocument(schoolFor('DISPLAY'), today, 'kid-1')),
  );
  await assertFails(
    getDocs(
      collection(schoolFor('PARENT'), 'pickupReadyDays', today, 'records'),
    ),
  );
  await assertSucceeds(
    getDocs(collection(admin, 'pickupReadyDays', today, 'records')),
  );

  // A parent can neither mark nor clear it.
  await assertFails(
    deleteDoc(pickupReadyDocument(schoolFor('PARENT'), today, 'kid-1')),
  );

  // Undo, then mark again by the administrator.
  await clearPickupReady(teacher, today, 'kid-1');
  expect(
    await serverDoc(['pickupReadyDays', today, 'records', 'kid-1']),
  ).toBeUndefined();
  await markPickupReady(admin, today, 'kid-1', 'ADMIN');

  await saveAttendance(admin, today, 'kid-1', 'out', expected, 'ADMIN');
  expect(
    await serverDoc(['pickupReadyDays', today, 'records', 'kid-1']),
  ).toBeUndefined();
  // After clock-out it cannot be marked again.
  await assertFails(
    setDoc(pickupReadyDocument(teacher, today, 'kid-1'), {
      readyAt: serverTimestamp(),
      readyBy: 'TEACHER',
    }),
  );
});

test('the rules refuse forged ready records', async () => {
  await checkIn('kid-1');
  const teacher = schoolFor('TEACHER');
  const ready = pickupReadyDocument(teacher, today, 'kid-1');
  // Someone else's uid, a client time, an extra field, another day, a parent.
  await assertFails(
    setDoc(ready, { readyAt: serverTimestamp(), readyBy: 'ADMIN' }),
  );
  await assertFails(
    setDoc(ready, { readyAt: Timestamp.now(), readyBy: 'TEACHER' }),
  );
  await assertFails(
    setDoc(ready, {
      readyAt: serverTimestamp(),
      readyBy: 'TEACHER',
      note: 'x',
    }),
  );
  await assertFails(
    setDoc(pickupReadyDocument(teacher, yesterday, 'kid-1'), {
      readyAt: serverTimestamp(),
      readyBy: 'TEACHER',
    }),
  );
  await assertFails(
    setDoc(pickupReadyDocument(schoolFor('PARENT'), today, 'kid-1'), {
      readyAt: serverTimestamp(),
      readyBy: 'PARENT',
    }),
  );
  await assertFails(
    setDoc(pickupReadyDocument(schoolFor('DISPLAY'), today, 'kid-1'), {
      readyAt: serverTimestamp(),
      readyBy: 'DISPLAY',
    }),
  );
  await assertSucceeds(
    setDoc(ready, { readyAt: serverTimestamp(), readyBy: 'TEACHER' }),
  );
});

test('drop-off arrival replaces the estimate without requesting pickup or checking in', async () => {
  const parent = schoolFor('PARENT');
  const time = dropoffEstimateDocument(parent, today, 'kid-1');
  const arrive = () =>
    submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 'arrived');
  await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 15);
  await saveDropoffMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '测试留言',
  );
  await assertSucceeds(arrive());
  const record = (await getDoc(time)).data()!;
  expect(record).toEqual({
    arrived: true,
    submittedAt: expect.any(Timestamp),
    relationship: 'mother',
    relationshipNote: '',
  });
  expect(parseDropoffEstimate(record)).toMatchObject({
    arrived: true,
    expectedAt: record.submittedAt.toMillis(),
  });
  expect(await serverDoc(['activePickups', 'kid-1'])).toBeUndefined();
  expect(
    (await getDocs(collection(schoolFor('TEACHER'), 'pickupRequests'))).empty,
  ).toBe(true);
  expect(
    await serverDoc(['attendanceDays', today, 'records', 'kid-1']),
  ).toBeUndefined();
  await cancelDropoffEstimate(parent, today, 'kid-1');
  expect((await getDoc(time)).exists()).toBe(false);
  expect(
    await serverDoc(['dropoffEstimateDays', today, 'records', 'kid-1']),
  ).toMatchObject({ message: '测试留言' });
  await arrive();
  await checkIn('kid-1');
  expect((await getDoc(time)).exists()).toBe(false);
  await assertFails(arrive());
  await assertSucceeds(submitPickupArrival(parent, today, 'kid-1', 'PARENT'));
  expect(await serverDoc(['activePickups', 'kid-1'])).toMatchObject({
    status: 'arrived',
  });
});

test('a linked parent sends a drop-off estimate before check-in; check-in ends it', async () => {
  const parent = schoolFor('PARENT');
  await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 15);
  const saved = await serverDoc([
    'dropoffEstimateDays',
    today,
    'times',
    'kid-1',
  ]);
  expect(saved).toMatchObject({
    minutes: 15,
    relationship: 'mother',
    relationshipNote: '',
  });
  // The display never receives a guardian account id.
  expect(saved).not.toHaveProperty('guardianUid');
  // A new estimate replaces it.
  await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 5);
  expect(
    (await serverDoc(['dropoffEstimateDays', today, 'times', 'kid-1']))
      ?.minutes,
  ).toBe(5);

  // Staff and the display read the list; the parent reads only their own
  // child's record.
  await assertSucceeds(
    getDocs(
      collection(schoolFor('TEACHER'), 'dropoffEstimateDays', today, 'times'),
    ),
  );
  await assertFails(
    getDocs(collection(parent, 'dropoffEstimateDays', today, 'times')),
  );
  await assertSucceeds(
    getDocs(
      collection(schoolFor('DISPLAY'), 'dropoffEstimateDays', today, 'times'),
    ),
  );
  // The display only reads.
  await assertFails(
    deleteDoc(dropoffEstimateDocument(schoolFor('DISPLAY'), today, 'kid-1')),
  );
  await assertFails(
    getDoc(dropoffEstimateDocument(schoolFor('OTHER_PARENT'), today, 'kid-1')),
  );

  // The parent can withdraw it.
  await cancelDropoffEstimate(parent, today, 'kid-1');
  expect(
    await serverDoc(['dropoffEstimateDays', today, 'times', 'kid-1']),
  ).toBeUndefined();

  await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 10);
  const expected = await checkIn('kid-1');
  expect(
    await serverDoc(['dropoffEstimateDays', today, 'times', 'kid-1']),
  ).toBeUndefined();
  // Once checked in (and after clock-out) no estimate is accepted.
  await expect(
    submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 10),
  ).rejects.toThrow();
  await saveAttendance(
    schoolFor('ADMIN'),
    today,
    'kid-1',
    'out',
    expected,
    'ADMIN',
  );
  await expect(
    submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 10),
  ).rejects.toThrow();
});

test('an open administrator attendance list receives the time, message and withdrawal live', async () => {
  const parent = schoolFor('PARENT');
  const updates = vi.fn();
  const failed = vi.fn();
  const stop = watchDropoffEstimates(
    schoolFor('ADMIN'),
    today,
    updates,
    failed,
  );
  try {
    await vi.waitFor(() => expect(updates).toHaveBeenLastCalledWith(new Map()));
    await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 15);
    const estimate = parseDropoffEstimate(
      (await getDoc(dropoffEstimateDocument(parent, today, 'kid-1'))).data(),
    )!;
    await vi.waitFor(() =>
      expect(updates).toHaveBeenLastCalledWith(new Map([['kid-1', estimate]])),
    );
    await saveDropoffMessage(
      parent,
      today,
      'kid-1',
      'PARENT',
      estimate,
      '交通堵塞',
    );
    await vi.waitFor(() =>
      expect(updates).toHaveBeenLastCalledWith(
        new Map([
          [
            'kid-1',
            {
              ...estimate,
              message: '交通堵塞',
              // A staff reply names the message by its time.
              messageAt: expect.any(Number),
            },
          ],
        ]),
      ),
    );
    await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 'arrived');
    await vi.waitFor(() =>
      expect(updates).toHaveBeenLastCalledWith(
        new Map([
          [
            'kid-1',
            expect.objectContaining({
              arrived: true,
              messageRelationship: estimate.relationship,
              expectedAt: expect.any(Number),
              message: '交通堵塞',
            }),
          ],
        ]),
      ),
    );
    // Withdrawing the time keeps the message; deleting it leaves nothing.
    await cancelDropoffEstimate(parent, today, 'kid-1');
    const messageOnly = {
      relationship: estimate.relationship,
      message: '交通堵塞',
      messageAt: expect.any(Number),
    };
    await vi.waitFor(() =>
      expect(updates).toHaveBeenLastCalledWith(
        new Map([['kid-1', messageOnly]]),
      ),
    );
    await saveDropoffMessage(
      parent,
      today,
      'kid-1',
      'PARENT',
      await confirmation(parent),
      '',
    );
    await vi.waitFor(() => expect(updates).toHaveBeenLastCalledWith(new Map()));
    expect(failed).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

async function confirmation(parent: ReturnType<typeof schoolFor>) {
  const receipt = await getDoc(
    messageOwnerDocument(parent, 'dropoffEstimateDays', today, 'kid-1'),
  );
  return {
    receipt: {
      submittedAt: (receipt.get('submittedAt') as Timestamp).toMillis(),
    },
  };
}

test('only staff can read private drop-off text, even with a shared student and a display time', async () => {
  const parent = schoolFor('PARENT');
  const message = (role: string) =>
    dropoffMessageDocument(schoolFor(role), today, 'kid-1');
  const time = (role: string) =>
    dropoffEstimateDocument(schoolFor(role), today, 'kid-1');
  await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 15);
  const original = (await getDoc(time('DISPLAY'))).data();
  const text = '路上堵车可能迟到五分';
  await saveDropoffMessage(parent, today, 'kid-1', 'PARENT', undefined, text);
  for (const role of ['ADMIN', 'TEACHER']) {
    expect((await getDoc(message(role))).data()).toMatchObject({
      message: text,
      relationship: 'mother',
    });
    await assertSucceeds(
      getDocs(
        staffMessages(
          schoolFor(role),
          'dropoffEstimateDays',
          today,
          role === 'ADMIN',
        ),
      ),
    );
  }
  // Teachers must leave out administrators-only messages (owner, 2026-12-28).
  await assertFails(
    getDocs(
      collection(schoolFor('TEACHER'), 'dropoffEstimateDays', today, 'records'),
    ),
  );
  for (const role of ['DISPLAY', 'PARENT', 'LINKED', 'OTHER_PARENT']) {
    await assertFails(getDoc(message(role)));
    await assertFails(
      getDocs(
        collection(schoolFor(role), 'dropoffEstimateDays', today, 'records'),
      ),
    );
    await assertFails(updateDoc(message(role), { message: '改动' }));
    await assertFails(deleteDoc(message(role)));
  }
  for (const role of ['DISPLAY', 'PARENT', 'LINKED']) {
    expect((await getDoc(time(role))).data()).toEqual(original);
    await assertFails(updateDoc(time(role), { message: text }));
  }
  const preview = await getDocs(
    collection(schoolFor('DISPLAY'), 'dropoffEstimateDays', today, 'times'),
  );
  expect(preview.docs.map((d) => d.data())).toEqual([original]);
  await assertFails(
    getDoc(
      messageOwnerDocument(
        schoolFor('LINKED'),
        'dropoffEstimateDays',
        today,
        'kid-1',
      ),
    ),
  );
  await expect(
    saveDropoffMessage(
      schoolFor('LINKED'),
      today,
      'kid-1',
      'LINKED',
      undefined,
      '改动',
    ),
  ).rejects.toThrow();
  const first = await confirmation(parent);
  await expect(
    saveDropoffMessage(parent, today, 'kid-1', 'PARENT', undefined, '旧留言'),
  ).rejects.toThrow();
  await saveDropoffMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    first,
    '迟到5分钟',
  );
  expect((await getDoc(time('DISPLAY'))).data()).toEqual(original);
  // The sender, and only the sender, reads back the text (owner, 2026-12-28).
  expect(
    (
      await getDoc(
        messageOwnerDocument(parent, 'dropoffEstimateDays', today, 'kid-1'),
      )
    ).get('message'),
  ).toBe('迟到5分钟');
  await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 20);
  expect((await getDoc(time('DISPLAY'))).data()).toMatchObject({ minutes: 20 });
  expect((await getDoc(message('TEACHER'))).get('message')).toBe('迟到5分钟');
  await checkIn('kid-1');
  expect((await getDoc(message('ADMIN'))).exists()).toBe(false);
  expect((await getDoc(time('DISPLAY'))).exists()).toBe(false);
  expect(
    (
      await getDoc(
        messageOwnerDocument(parent, 'dropoffEstimateDays', today, 'kid-1'),
      )
    ).exists(),
  ).toBe(false);
  await expect(
    saveDropoffMessage(parent, today, 'kid-1', 'PARENT', undefined, '迟到'),
  ).rejects.toThrow();
});

test('message-only drop-offs never appear in display queries, including legacy records', async () => {
  const parent = schoolFor('PARENT');
  const record = dropoffMessageDocument(schoolFor('ADMIN'), today, 'kid-1');
  await saveDropoffMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '今天晚到',
  );
  expect((await getDoc(record)).get('message')).toBe('今天晚到');
  expect(
    (
      await getDocs(
        collection(schoolFor('DISPLAY'), 'dropoffEstimateDays', today, 'times'),
      )
    ).empty,
  ).toBe(true);
  await expect(
    saveDropoffMessage(parent, today, 'kid-1', 'PARENT', undefined, '另一条'),
  ).rejects.toThrow();
  await saveDropoffMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    await confirmation(parent),
    '十分钟后到',
  );
  await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 10);
  await cancelDropoffEstimate(parent, today, 'kid-1');
  expect((await getDoc(record)).get('message')).toBe('十分钟后到');
  await saveDropoffMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    await confirmation(parent),
    '',
  );
  expect((await getDoc(record)).exists()).toBe(false);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    await setDoc(dropoffMessageDocument(school, today, 'kid-1'), {
      minutes: 5,
      submittedAt: serverTimestamp(),
      message: '旧版留言',
    });
  });
  for (const role of ['PARENT', 'DISPLAY', 'LINKED'])
    await assertFails(
      getDoc(dropoffMessageDocument(schoolFor(role), today, 'kid-1')),
    );
});

test('staff delete a drop-off message for everyone and keep the time', async () => {
  const parent = schoolFor('PARENT');
  await submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 15);
  await saveDropoffMessage(parent, today, 'kid-1', 'PARENT', undefined, '迟到');
  await assertFails(
    deletePrivateMessage(
      schoolFor('DISPLAY'),
      'dropoffEstimateDays',
      today,
      'kid-1',
    ),
  );
  await deletePrivateMessage(
    schoolFor('TEACHER'),
    'dropoffEstimateDays',
    today,
    'kid-1',
  );
  expect(
    await serverDoc(['dropoffEstimateDays', today, 'records', 'kid-1']),
  ).toBeUndefined();
  expect(
    await serverDoc(['dropoffEstimateDays', today, 'owners', 'kid-1']),
  ).toBeUndefined();
  expect(
    await serverDoc(['dropoffEstimateDays', today, 'times', 'kid-1']),
  ).toMatchObject({ minutes: 15 });
});

test('the rules refuse forged drop-off estimates', async () => {
  const parent = schoolFor('PARENT');
  const estimate = (extra: Record<string, unknown> = {}) => ({
    minutes: 10,
    submittedAt: serverTimestamp(),
    relationship: 'mother',
    relationshipNote: '',
    ...extra,
  });
  const record = dropoffEstimateDocument(parent, today, 'kid-1');
  await assertFails(updateDoc(record, { message: '交通堵塞' }));
  for (const message of [
    '一二三四五六七八九十一二三四五六七八九十多',
    '   ',
    'a\nb',
    5,
    null,
    ['abc'],
  ])
    await assertFails(setDoc(record, estimate({ message })));
  await assertFails(setDoc(record, estimate({ guardianUid: 'PARENT' })));
  await assertFails(setDoc(record, estimate({ relationship: 'father' })));
  await assertFails(setDoc(record, estimate({ arrived: true })));
  const arrival = {
    arrived: true,
    submittedAt: serverTimestamp(),
    relationship: 'mother',
    relationshipNote: '',
  };
  await assertFails(setDoc(record, { ...arrival, arrived: false }));
  await assertFails(
    setDoc(record, { ...arrival, submittedAt: Timestamp.fromMillis(1) }),
  );
  await assertFails(setDoc(record, { ...arrival, guardianUid: 'PARENT' }));
  await assertFails(
    setDoc(
      dropoffEstimateDocument(schoolFor('OTHER_PARENT'), today, 'kid-1'),
      arrival,
    ),
  );
  await assertFails(setDoc(record, estimate({ minutes: 0 })));
  await assertFails(setDoc(record, estimate({ minutes: 241 })));
  await assertFails(setDoc(record, estimate({ minutes: 2.5 })));
  await assertFails(setDoc(record, estimate({ submittedAt: Timestamp.now() })));
  await assertFails(setDoc(record, estimate({ claimed: true })));
  await assertFails(
    setDoc(dropoffEstimateDocument(parent, yesterday, 'kid-1'), estimate()),
  );
  // A parent of another child, and staff, cannot send one.
  await assertFails(
    setDoc(
      dropoffEstimateDocument(schoolFor('OTHER_PARENT'), today, 'kid-1'),
      estimate({ relationship: 'father' }),
    ),
  );
  await assertFails(
    setDoc(
      dropoffEstimateDocument(schoolFor('TEACHER'), today, 'kid-1'),
      estimate(),
    ),
  );
  await assertSucceeds(setDoc(record, estimate()));
  await assertFails(
    updateDoc(record, {
      message: '一二三四五六七八九十一二三四五六七八九十多',
    }),
  );
  // Even a valid message is forbidden on the public time document.
  await assertFails(updateDoc(record, { message: '迟到' }));
  // A public record needs a time.
  await assertFails(
    setDoc(record, {
      submittedAt: serverTimestamp(),
      relationship: 'mother',
      relationshipNote: '',
    }),
  );
  await assertFails(updateDoc(record, { message: '堵车', minutes: 30 }));
  // Another child's parent cannot delete it.
  await assertFails(
    deleteDoc(
      dropoffEstimateDocument(schoolFor('OTHER_PARENT'), today, 'kid-1'),
    ),
  );
});
