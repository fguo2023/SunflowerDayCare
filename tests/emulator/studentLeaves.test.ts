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
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  cancelStudentLeave,
  createStudentLeave,
  deleteExpiredLeave,
  leaveRetentionCutoff,
  leaveWindow,
  loadExpiredLeaves,
  returnFromLeave,
  updateLeaveReason,
  watchChildOnLeave,
} from '../../src/features/attendance/studentLeaves';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-student-leaves';
const today = schoolDayAt(Date.now());
const { earliest, latest } = leaveWindow(today);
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
  schoolId = `leave-school-${++schoolCount}`;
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
    batch.set(doc(school, 'students', 'kid-a'), {
      displayName: 'Sample kid-a',
      active: true,
    });
    // PARENT is linked to kid-a only; OTHER-PARENT to nobody.
    for (const uid of ['PARENT', 'OTHER-PARENT'])
      batch.set(doc(school, 'members', uid), { role: 'PARENT', active: true });
    batch.set(doc(school, 'guardians', 'kid-a', 'grants', 'PARENT'), {
      authorized: true,
      relationship: 'parent',
    });
    batch.set(doc(school, 'students', 'kid-b'), {
      displayName: 'Sample kid-b',
      active: true,
    });
    batch.set(doc(school, 'students', 'kid-off'), {
      displayName: 'Sample kid-off',
      active: false,
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

const range = { studentId: 'kid-a', startDate: today, endDate: today };

test('an archive freezes leave for today and still allows future leave', async () => {
  const admin = schoolFor('ADMIN');
  const actor = schoolFor('TEACHER');
  const id = await createStudentLeave(admin, 'ADMIN', {
    ...range,
    reason: 'Demo',
  });
  const tomorrow = new Date(Date.parse(today) + 86400000)
    .toISOString()
    .slice(0, 10);
  await environment!.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(
      doc(ctx.firestore(), 'schools', schoolId, 'attendanceArchives', today),
      { frozen: true, scheduledAt: serverTimestamp() },
    );
  });
  await assertFails(
    updateDoc(doc(admin, 'studentLeaves', id), { reason: 'Changed' }),
  );
  await assertFails(
    updateDoc(doc(actor, 'studentLeaves', id), { reason: 'Changed' }),
  );
  await assertFails(
    createStudentLeave(admin, 'ADMIN', {
      ...range,
      studentId: 'kid-b',
      reason: 'Other',
    }),
  );
  await assertSucceeds(
    createStudentLeave(admin, 'ADMIN', {
      ...range,
      studentId: 'kid-b',
      startDate: tomorrow,
      endDate: tomorrow,
      reason: 'Other',
    }),
  );
});

test('early return keeps past days, ends overlapping leave and leaves later trips alone', async () => {
  const teacher = schoolFor('TEACHER');
  const admin = schoolFor('ADMIN');
  const startDate = leaveWindow(today).earliest;
  const yesterday = new Date(Date.parse(today) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const ongoing = { ...range, startDate, endDate: latest, reason: 'Long trip' };
  const sameDay = { ...range, reason: 'Today' };
  const future = { ...range, startDate: latest, endDate: latest, reason: '' };
  const id = await createStudentLeave(teacher, 'TEACHER', ongoing);
  const second = await createStudentLeave(admin, 'ADMIN', sameDay);
  const later = await createStudentLeave(admin, 'ADMIN', future);
  const leaves = [
    { ...ongoing, id },
    { ...sameDay, id: second },
    { ...future, id: later },
  ];
  const staff = doc(admin, 'studentLeaves', id);
  const mirror = doc(schoolFor('DISPLAY'), 'displayLeaves', id);
  const before = (await getDoc(staff)).data();
  await assertFails(updateDoc(staff, { endDate: yesterday }));
  await assertFails(
    updateDoc(doc(teacher, 'displayLeaves', id), { endDate: yesterday }),
  );
  function shortenAs(uid: string, endDate: string, extra = {}) {
    const school = schoolFor(uid);
    const batch = writeBatch(school.firestore);
    batch.update(doc(school, 'studentLeaves', id), { endDate, ...extra });
    batch.update(doc(school, 'displayLeaves', id), { endDate });
    return batch.commit();
  }
  await assertFails(shortenAs('DISPLAY', yesterday));
  await assertFails(shortenAs('OUTSIDER', yesterday));
  await assertFails(shortenAs('ADMIN', startDate));
  await assertFails(shortenAs('TEACHER', '2099-12-31'));
  await assertFails(shortenAs('TEACHER', yesterday, { reason: 'Changed' }));
  await assertFails(shortenAs('TEACHER', yesterday, { studentId: 'kid-off' }));
  await expect(
    returnFromLeave(
      admin,
      'kid-a',
      [{ ...ongoing, id, endDate: today }],
      today,
    ),
  ).rejects.toThrow();
  expect((await getDoc(staff)).data()).toEqual(before);
  await assertSucceeds(returnFromLeave(teacher, 'kid-a', leaves, today));
  expect((await getDoc(staff)).data()).toEqual({
    ...before,
    endDate: yesterday,
  });
  expect((await getDoc(mirror)).data()).toEqual({
    studentId: 'kid-a',
    startDate,
    endDate: yesterday,
  });
  for (const path of ['studentLeaves', 'displayLeaves']) {
    expect((await getDoc(doc(admin, path, second))).exists()).toBe(false);
    expect((await getDoc(doc(admin, path, later))).data()?.startDate).toBe(
      latest,
    );
  }
  // Ended leave: teachers cannot change it; the administrator may correct
  // the reason (owner's request, 2026-12-25).
  await assertFails(
    updateDoc(doc(teacher, 'studentLeaves', id), { reason: 'Past leave' }),
  );
  await assertSucceeds(updateDoc(staff, { reason: 'Past leave' }));
  await expect(
    returnFromLeave(admin, 'kid-a', leaves, today),
  ).rejects.toThrow();
});

test('a planned early return keeps today on leave and shortens both copies until the day before return', async () => {
  const admin = schoolFor('ADMIN');
  const teacher = schoolFor('TEACHER');
  const after = (days: number) =>
    new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
  const leave = {
    ...range,
    startDate: earliest,
    endDate: after(25),
    reason: 'Trip',
  };
  const id = await createStudentLeave(admin, 'ADMIN', leave);
  const booking = { ...leave, id };
  const staff = doc(teacher, 'studentLeaves', id);
  const display = doc(teacher, 'displayLeaves', id);
  const before = (await getDoc(staff)).data();
  for (const date of [after(-1), after(26), '']) {
    await expect(
      returnFromLeave(teacher, 'kid-a', [booking], today, date),
    ).rejects.toThrow();
  }
  await assertFails(updateDoc(staff, { endDate: after(5) }));
  await assertSucceeds(
    returnFromLeave(teacher, 'kid-a', [booking], today, after(6)),
  );
  expect((await getDoc(staff)).data()).toEqual({
    ...before,
    endDate: after(5),
  });
  expect((await getDoc(display)).data()).toEqual({
    studentId: 'kid-a',
    startDate: earliest,
    endDate: after(5),
  });
  const extend = writeBatch(teacher.firestore);
  extend.update(staff, { endDate: after(7) });
  extend.update(display, { endDate: after(7) });
  await assertFails(extend.commit());
  const shorter = { ...booking, endDate: after(5) };
  await assertSucceeds(
    returnFromLeave(admin, 'kid-a', [shorter], today, after(1)),
  );
  expect((await getDoc(staff)).data()?.endDate).toBe(today);
  expect((await getDoc(display)).data()?.endDate).toBe(today);
});

// Writes a leave and mirror directly, bypassing the app helper.
function rawLeave(
  school: DocumentReference,
  leaveId: string,
  leave: Record<string, unknown>,
  mirror: Record<string, unknown> | null,
) {
  return runTransaction(school.firestore, async (transaction) => {
    transaction.set(doc(school, 'studentLeaves', leaveId), leave);
    if (mirror) transaction.set(doc(school, 'displayLeaves', leaveId), mirror);
  });
}

const validLeave = (uid: string) => ({
  ...range,
  reason: '',
  createdBy: uid,
  createdAt: serverTimestamp(),
});

test('admins and teachers record leave; the display sees dates but never the reason', async () => {
  const admin = schoolFor('ADMIN');
  const teacher = schoolFor('TEACHER');
  const display = schoolFor('DISPLAY');
  const leaveId = await assertSucceeds(
    createStudentLeave(teacher, 'TEACHER', {
      ...range,
      endDate: latest,
      reason: 'Family trip',
    }),
  );
  await assertSucceeds(
    createStudentLeave(admin, 'ADMIN', { ...range, reason: '' }),
  );

  const staffView = await getDoc(doc(admin, 'studentLeaves', leaveId));
  expect(staffView.data()).toMatchObject({
    reason: 'Family trip',
    createdBy: 'TEACHER',
  });
  const mirror = await assertSucceeds(
    getDoc(doc(display, 'displayLeaves', leaveId)),
  );
  expect(mirror.data()).toEqual({
    studentId: 'kid-a',
    startDate: today,
    endDate: latest,
  });
  expect((await getDocs(collection(display, 'displayLeaves'))).size).toBe(2);
  await assertFails(getDoc(doc(display, 'studentLeaves', leaveId)));
  await assertFails(getDocs(collection(display, 'studentLeaves')));

  const outsider = schoolFor('OUTSIDER');
  await assertFails(getDocs(collection(outsider, 'displayLeaves')));
  await assertFails(getDoc(doc(outsider, 'studentLeaves', leaveId)));
});

test('leave without a matching mirror, or with bad fields, is refused', async () => {
  const teacher = schoolFor('TEACHER');
  // No mirror, or a mirror alone.
  await assertFails(rawLeave(teacher, 'a1', validLeave('TEACHER'), null));
  await assertFails(
    setDoc(doc(teacher, 'displayLeaves', 'a2'), {
      ...range,
    }),
  );
  // Mirror dates that differ from the leave.
  await assertFails(
    rawLeave(teacher, 'a3', validLeave('TEACHER'), {
      ...range,
      endDate: latest,
    }),
  );
  // Mirror carrying the reason.
  await assertFails(
    rawLeave(teacher, 'a4', validLeave('TEACHER'), {
      ...range,
      reason: '',
    }),
  );
  // Recorded under someone else's name.
  await assertFails(rawLeave(teacher, 'a5', validLeave('ADMIN'), range));
  // Reason over 200 characters.
  await assertFails(
    rawLeave(
      teacher,
      'a6',
      { ...validLeave('TEACHER'), reason: 'x'.repeat(201) },
      range,
    ),
  );
  // End before start.
  const backwards = { studentId: 'kid-a', startDate: latest, endDate: today };
  await assertFails(
    rawLeave(
      teacher,
      'a7',
      { ...validLeave('TEACHER'), ...backwards },
      backwards,
    ),
  );
  // Outside the 60-days-back to one-year-ahead window.
  const [year] = latest.split('-').map(Number);
  const tooLate = { ...range, endDate: `${year + 1}-12-31` };
  await assertFails(
    rawLeave(teacher, 'a8', { ...validLeave('TEACHER'), ...tooLate }, tooLate),
  );
  const tooEarly = { ...range, startDate: '2000-01-01' };
  await assertFails(
    rawLeave(
      teacher,
      'a9',
      { ...validLeave('TEACHER'), ...tooEarly },
      tooEarly,
    ),
  );
  // An inactive student, an unknown field, a client-chosen time.
  const inactive = { ...range, studentId: 'kid-off' };
  await assertFails(
    rawLeave(
      teacher,
      'a10',
      { ...validLeave('TEACHER'), ...inactive },
      inactive,
    ),
  );
  await assertFails(
    rawLeave(
      teacher,
      'a11',
      { ...validLeave('TEACHER'), approved: true },
      range,
    ),
  );
  await assertFails(
    rawLeave(
      teacher,
      'a12',
      { ...validLeave('TEACHER'), createdAt: new Date() },
      range,
    ),
  );
  // The display and outsiders cannot record leave.
  await assertFails(
    rawLeave(schoolFor('DISPLAY'), 'a13', validLeave('DISPLAY'), range),
  );
  await assertFails(
    rawLeave(schoolFor('OUTSIDER'), 'a14', validLeave('OUTSIDER'), range),
  );
  // The earliest allowed start is accepted.
  const oldest = { ...range, startDate: earliest };
  await assertSucceeds(
    rawLeave(teacher, 'a15', { ...validLeave('TEACHER'), ...oldest }, oldest),
  );
});

test('staff only correct the reason of current leave; the rest is never edited', async () => {
  const teacher = schoolFor('TEACHER');
  const admin = schoolFor('ADMIN');
  const leaveId = await createStudentLeave(teacher, 'TEACHER', {
    ...range,
    reason: 'Doctor visit',
  });
  const leaveRef = (school: DocumentReference) =>
    doc(school, 'studentLeaves', leaveId);
  const before = (await getDoc(leaveRef(admin))).data();

  // Teachers and administrators correct the reason through the app helper.
  await assertSucceeds(updateLeaveReason(teacher, leaveId, ' Dentist visit '));
  await assertSucceeds(updateLeaveReason(admin, leaveId, ''));
  await assertSucceeds(updateDoc(leaveRef(admin), { reason: 'Dentist' }));
  const after = (await getDoc(leaveRef(admin))).data();
  expect(after).toEqual({ ...before, reason: 'Dentist' });

  // The display, outsiders and other fields are refused.
  await assertFails(updateLeaveReason(schoolFor('DISPLAY'), leaveId, 'x'));
  await assertFails(updateLeaveReason(schoolFor('OUTSIDER'), leaveId, 'x'));
  await assertFails(updateDoc(leaveRef(teacher), { reason: 'x'.repeat(201) }));
  await assertFails(updateDoc(leaveRef(teacher), { reason: 7 }));
  await assertFails(updateDoc(leaveRef(teacher), { endDate: latest }));
  await assertFails(updateDoc(leaveRef(teacher), { studentId: 'kid-off' }));
  await assertFails(
    updateDoc(leaveRef(teacher), { reason: 'x', createdBy: 'ADMIN' }),
  );
  await assertFails(
    updateDoc(leaveRef(teacher), { reason: 'x', createdAt: serverTimestamp() }),
  );
  await assertFails(updateDoc(leaveRef(teacher), { note: 'extra' }));
  await assertFails(
    updateDoc(doc(teacher, 'displayLeaves', leaveId), { endDate: latest }),
  );

  // Leave that has ended keeps its reason for teachers; only the
  // administrator corrects it (owner's request, 2026-12-25).
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    await setDoc(doc(school, 'studentLeaves', 'ended'), {
      ...range,
      startDate: earliest,
      endDate: earliest,
      reason: 'Old',
      createdBy: 'ADMIN',
      createdAt: serverTimestamp(),
    });
  });
  await assertFails(updateLeaveReason(teacher, 'ended', 'Changed'));
  await assertSucceeds(updateLeaveReason(admin, 'ended', 'Changed'));
  // One half alone cannot go.
  await assertFails(deleteDoc(doc(teacher, 'studentLeaves', leaveId)));
  await assertFails(deleteDoc(doc(teacher, 'displayLeaves', leaveId)));
  await assertFails(cancelStudentLeave(schoolFor('DISPLAY'), leaveId));
  await assertSucceeds(cancelStudentLeave(schoolFor('ADMIN'), leaveId));
  expect((await getDoc(doc(teacher, 'displayLeaves', leaveId))).exists()).toBe(
    false,
  );
});

test('ended leave is kept a year, then only an administrator deletes it with an activity entry', async () => {
  const cutoff = leaveRetentionCutoff(today);
  const dayAfter = (day: string) =>
    new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000)
      .toISOString()
      .slice(0, 10);
  const leaves = {
    expired: { studentId: 'kid-a', startDate: '2020-01-02', endDate: cutoff },
    kept: {
      studentId: 'kid-a',
      startDate: '2020-01-02',
      endDate: dayAfter(cutoff),
    },
    ended: { studentId: 'kid-off', startDate: earliest, endDate: earliest },
  };
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    for (const [id, leave] of Object.entries(leaves)) {
      batch.set(doc(school, 'studentLeaves', id), {
        ...leave,
        reason: '',
        createdBy: 'TEACHER',
        createdAt: serverTimestamp(),
      });
      batch.set(doc(school, 'displayLeaves', id), leave);
    }
    await batch.commit();
  });
  const admin = schoolFor('ADMIN');
  const teacher = schoolFor('TEACHER');

  // Ended leave can no longer be cancelled, by anyone.
  for (const id of ['expired', 'kept', 'ended']) {
    await assertFails(cancelStudentLeave(teacher, id));
    await assertFails(cancelStudentLeave(admin, id));
  }
  // Only expired leave is listed and deletable, by an administrator.
  expect((await loadExpiredLeaves(admin, today)).map(({ id }) => id)).toEqual([
    'expired',
  ]);
  await assertFails(deleteExpiredLeave(teacher, 'TEACHER', 'expired'));
  await expect(deleteExpiredLeave(admin, 'ADMIN', 'kept')).rejects.toThrow();
  // Without an activity entry, or with a false one, the rules refuse.
  const forged = (fields: Record<string, unknown>) =>
    runTransaction(admin.firestore, async (transaction) => {
      transaction.delete(doc(admin, 'studentLeaves', 'expired'));
      transaction.delete(doc(admin, 'displayLeaves', 'expired'));
      const event = doc(
        collection(admin, 'managementActivityDays', today, 'events'),
      );
      transaction.set(event, {
        kind: 'student-leave-deleted',
        subjectId: 'expired',
        actorUid: 'ADMIN',
        at: serverTimestamp(),
        name: `2020-01-02 – ${cutoff}`,
        relatedId: 'kid-a',
        ...fields,
      });
      transaction.set(doc(admin, 'managementActivityHeads', 'ADMIN'), {
        day: today,
        eventId: event.id,
        at: serverTimestamp(),
      });
    });
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      transaction.delete(doc(admin, 'studentLeaves', 'expired'));
      transaction.delete(doc(admin, 'displayLeaves', 'expired'));
    }),
  );
  await assertFails(forged({ name: 'other dates' }));
  await assertFails(forged({ relatedId: 'kid-off' }));
  await assertFails(forged({ relatedName: 'Someone else' }));
  await assertFails(forged({ extra: true }));
  await assertSucceeds(deleteExpiredLeave(admin, 'ADMIN', 'expired'));
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    for (const path of ['studentLeaves', 'displayLeaves'])
      expect((await getDoc(doc(school, path, 'expired'))).exists()).toBe(false);
    const events = await getDocs(
      collection(school, 'managementActivityDays', today, 'events'),
    );
    expect(events.docs.map((event) => event.data())).toEqual([
      expect.objectContaining({
        kind: 'student-leave-deleted',
        subjectId: 'expired',
        name: `2020-01-02 – ${cutoff}`,
        relatedId: 'kid-a',
        relatedName: 'Sample kid-a',
      }),
    ]);
    expect((await getDoc(doc(school, 'studentLeaves', 'kept'))).exists()).toBe(
      true,
    );
  });
});

test("a linked parent sees only their own child's leave dates and hears an early return at once", async () => {
  const teacher = schoolFor('TEACHER');
  await createStudentLeave(teacher, 'TEACHER', {
    ...range,
    endDate: latest,
    reason: 'Family trip',
  });
  await createStudentLeave(teacher, 'TEACHER', {
    ...range,
    studentId: 'kid-b',
    reason: 'Sample other reason',
  });
  const parent = schoolFor('PARENT');
  const own = await assertSucceeds(
    getDocs(
      query(
        collection(parent, 'displayLeaves'),
        where('studentId', '==', 'kid-a'),
      ),
    ),
  );
  expect(own.docs.map((entry) => entry.data())).toEqual([
    { studentId: 'kid-a', startDate: today, endDate: latest },
  ]);
  // Not another child, not the whole list, never the reason.
  await assertFails(
    getDocs(
      query(
        collection(parent, 'displayLeaves'),
        where('studentId', '==', 'kid-b'),
      ),
    ),
  );
  await assertFails(getDocs(collection(parent, 'displayLeaves')));
  await assertFails(
    getDocs(
      query(
        collection(parent, 'studentLeaves'),
        where('studentId', '==', 'kid-a'),
      ),
    ),
  );
  // A parent without a grant sees nothing.
  await assertFails(
    getDocs(
      query(
        collection(schoolFor('OTHER-PARENT'), 'displayLeaves'),
        where('studentId', '==', 'kid-a'),
      ),
    ),
  );

  const heard: boolean[] = [];
  const stop = watchChildOnLeave(
    parent,
    'kid-a',
    today,
    (value) => heard.push(value),
    () => heard.push(false),
  );
  try {
    await expect.poll(() => heard.at(-1)).toBe(true);
    // The teacher records the early return: today's leave is cancelled.
    const leaves = (
      await getDocs(
        query(
          collection(teacher, 'studentLeaves'),
          where('studentId', '==', 'kid-a'),
        ),
      )
    ).docs.map((entry) => ({
      id: entry.id,
      ...(entry.data() as {
        studentId: string;
        startDate: string;
        endDate: string;
      }),
    }));
    await returnFromLeave(teacher, 'kid-a', leaves, today);
    await expect.poll(() => heard.at(-1)).toBe(false);
  } finally {
    stop();
  }
});
