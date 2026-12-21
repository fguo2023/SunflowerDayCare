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
  updateDoc,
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

test('leave is never edited; it is cancelled together with its mirror', async () => {
  const teacher = schoolFor('TEACHER');
  const leaveId = await createStudentLeave(teacher, 'TEACHER', {
    ...range,
    reason: 'Doctor visit',
  });
  await assertFails(
    updateDoc(doc(teacher, 'studentLeaves', leaveId), { reason: 'Changed' }),
  );
  await assertFails(
    updateDoc(doc(teacher, 'displayLeaves', leaveId), { endDate: latest }),
  );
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
  await assertSucceeds(
    deleteExpiredLeave(admin, 'ADMIN', 'expired', 'Sample kid-a'),
  );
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
