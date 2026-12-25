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
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  decideLeaveRequest,
  deleteExpiredLeaveRequest,
  submitLeaveRequest,
  withdrawLeaveRequest,
} from '../../src/features/attendance/leaveRequests';
import {
  leaveRetentionCutoff,
  leaveWindow,
} from '../../src/features/attendance/studentLeaves';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';

const projectId = 'demo-sunflower-leave-requests';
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
  schoolId = `leave-request-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true });
    for (const [uid, role] of [
      ['ADMIN', 'ADMIN'],
      ['TEACHER', 'TEACHER'],
      ['DISPLAY', 'DISPLAY'],
      ['PARENT', 'PARENT'],
      ['OTHER-PARENT', 'PARENT'],
    ])
      batch.set(doc(school, 'members', uid), {
        role,
        active: true,
        displayName: `Sample ${uid}`,
      });
    for (const id of ['kid-a', 'kid-b'])
      batch.set(doc(school, 'students', id), {
        displayName: `Sample ${id}`,
        active: true,
      });
    // PARENT cares for kid-a only; OTHER-PARENT for kid-b only.
    batch.set(doc(school, 'guardians', 'kid-a', 'grants', 'PARENT'), {
      authorized: true,
      relationship: 'guardian',
    });
    batch.set(doc(school, 'guardians', 'kid-b', 'grants', 'OTHER-PARENT'), {
      authorized: true,
      relationship: 'guardian',
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

const request = {
  studentId: 'kid-a',
  startDate: today,
  endDate: today,
  reason: 'Fever',
};

test('a parent asks for leave for a linked child; only they and administrators read it', async () => {
  const parent = schoolFor('PARENT');
  const requestId = await assertSucceeds(
    submitLeaveRequest(parent, 'PARENT', request),
  );
  const own = await getDocs(
    query(
      collection(parent, 'leaveRequests'),
      where('parentUid', '==', 'PARENT'),
    ),
  );
  expect(own.docs.map((entry) => entry.data())).toMatchObject([
    { ...request, parentUid: 'PARENT', status: 'pending' },
  ]);
  const admin = schoolFor('ADMIN');
  await assertSucceeds(getDocs(collection(admin, 'leaveRequests')));
  await assertSucceeds(getDoc(doc(admin, 'leaveRequests', requestId)));
  for (const uid of ['OTHER-PARENT', 'TEACHER', 'DISPLAY', 'OUTSIDER']) {
    await assertFails(getDoc(doc(schoolFor(uid), 'leaveRequests', requestId)));
    await assertFails(getDocs(collection(schoolFor(uid), 'leaveRequests')));
  }
});

test('parents cannot ask for other children, answer themselves or add fields', async () => {
  const parent = schoolFor('PARENT');
  const raw = (fields: Record<string, unknown>) =>
    setDoc(doc(collection(parent, 'leaveRequests')), {
      ...request,
      parentUid: 'PARENT',
      status: 'pending',
      createdAt: serverTimestamp(),
      ...fields,
    });
  await assertSucceeds(raw({}));
  await assertFails(raw({ studentId: 'kid-b' }));
  await assertFails(raw({ parentUid: 'OTHER-PARENT' }));
  await assertFails(raw({ status: 'approved' }));
  await assertFails(raw({ reason: 'x'.repeat(201) }));
  await assertFails(raw({ startDate: latest, endDate: today }));
  await assertFails(raw({ endDate: '2099-01-01' }));
  await assertFails(raw({ leaveId: 'made-up' }));
  await assertFails(
    submitLeaveRequest(schoolFor('TEACHER'), 'TEACHER', request),
  );
  await assertFails(
    submitLeaveRequest(schoolFor('OUTSIDER'), 'OUTSIDER', request),
  );
});

test('a parent withdraws only their own pending request', async () => {
  const parent = schoolFor('PARENT');
  const first = await submitLeaveRequest(parent, 'PARENT', request);
  await assertFails(
    deleteDoc(doc(schoolFor('OTHER-PARENT'), 'leaveRequests', first)),
  );
  await assertSucceeds(withdrawLeaveRequest(parent, first));
  expect(
    (await getDoc(doc(schoolFor('ADMIN'), 'leaveRequests', first))).exists(),
  ).toBe(false);

  const second = await submitLeaveRequest(parent, 'PARENT', request);
  await decideLeaveRequest(schoolFor('ADMIN'), 'ADMIN', second, 'declined', '');
  await assertFails(deleteDoc(doc(parent, 'leaveRequests', second)));
});

test('approval records the leave and its display copy in the same write', async () => {
  const parent = schoolFor('PARENT');
  const admin = schoolFor('ADMIN');
  const requestId = await submitLeaveRequest(parent, 'PARENT', {
    ...request,
    endDate: latest,
  });
  await assertFails(
    decideLeaveRequest(
      schoolFor('TEACHER'),
      'TEACHER',
      requestId,
      'approved',
      '',
    ),
  );
  await assertFails(
    updateDoc(doc(parent, 'leaveRequests', requestId), {
      status: 'approved',
      decidedBy: 'PARENT',
      decidedAt: serverTimestamp(),
      reply: '',
    }),
  );
  await assertSucceeds(
    decideLeaveRequest(admin, 'ADMIN', requestId, 'approved', ' Get well '),
  );
  const answered = (
    await getDoc(doc(parent, 'leaveRequests', requestId))
  ).data();
  expect(answered).toMatchObject({
    status: 'approved',
    decidedBy: 'ADMIN',
    reply: 'Get well',
  });
  const leave = (
    await getDoc(doc(admin, 'studentLeaves', answered!.leaveId as string))
  ).data();
  expect(leave).toMatchObject({
    studentId: 'kid-a',
    startDate: today,
    endDate: latest,
    reason: 'Fever',
    createdBy: 'ADMIN',
  });
  expect(
    (
      await getDoc(
        doc(schoolFor('DISPLAY'), 'displayLeaves', answered!.leaveId as string),
      )
    ).data(),
  ).toEqual({ studentId: 'kid-a', startDate: today, endDate: latest });
  // Answered once only (written directly: the app helper refuses first).
  await assertFails(
    updateDoc(doc(admin, 'leaveRequests', requestId), {
      status: 'declined',
      decidedBy: 'ADMIN',
      decidedAt: serverTimestamp(),
      reply: '',
    }),
  );
});

test('approval must point at a matching new leave; a decline records none', async () => {
  const admin = schoolFor('ADMIN');
  const requestId = await submitLeaveRequest(
    schoolFor('PARENT'),
    'PARENT',
    request,
  );
  const reference = doc(admin, 'leaveRequests', requestId);
  const answer = {
    decidedBy: 'ADMIN',
    decidedAt: serverTimestamp(),
    reply: '',
  };
  // Approved without recording the leave.
  await assertFails(
    updateDoc(reference, { ...answer, status: 'approved', leaveId: 'none' }),
  );
  // Approved with a leave for other dates.
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      const leaveRef = doc(collection(admin, 'studentLeaves'));
      const range = { studentId: 'kid-a', startDate: today, endDate: latest };
      transaction.set(leaveRef, {
        ...range,
        reason: 'Fever',
        createdBy: 'ADMIN',
        createdAt: serverTimestamp(),
      });
      transaction.set(doc(admin, 'displayLeaves', leaveRef.id), range);
      transaction.update(reference, {
        ...answer,
        status: 'approved',
        leaveId: leaveRef.id,
      });
    }),
  );
  await assertFails(
    updateDoc(reference, { ...answer, status: 'declined', leaveId: 'x' }),
  );
  await assertFails(
    updateDoc(reference, { ...answer, status: 'declined', reason: 'Changed' }),
  );
  await assertFails(
    updateDoc(reference, { ...answer, status: 'declined', decidedBy: 'X' }),
  );
  await assertSucceeds(
    decideLeaveRequest(admin, 'ADMIN', requestId, 'declined', 'Please call'),
  );
  expect((await getDoc(reference)).data()).toMatchObject({
    status: 'declined',
    reply: 'Please call',
  });
  expect((await getDocs(collection(admin, 'studentLeaves'))).size).toBe(0);
});

test('answered requests are kept a year, then an administrator deletes them with an activity entry', async () => {
  const ended = leaveRetentionCutoff(today);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    for (const [id, status, endDate] of [
      ['old-answered', 'declined', ended],
      ['old-pending', 'pending', ended],
      ['recent', 'declined', earliest],
    ])
      await setDoc(doc(school, 'leaveRequests', id), {
        ...request,
        startDate: endDate,
        endDate,
        parentUid: 'PARENT',
        status,
        createdAt: serverTimestamp(),
      });
  });
  const admin = schoolFor('ADMIN');
  // Without an activity entry, or still kept, or pending: refused.
  await assertFails(deleteDoc(doc(admin, 'leaveRequests', 'old-answered')));
  // Written directly with an activity entry: the app helper refuses first.
  const rawDelete = (requestId: string, day: string) =>
    runTransaction(admin.firestore, async (transaction) => {
      transaction.delete(doc(admin, 'leaveRequests', requestId));
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'leave-request-deleted',
        subjectId: requestId,
        name: `${day} – ${day}`,
        relatedId: 'kid-a',
      });
    });
  await assertFails(rawDelete('recent', earliest));
  await assertFails(rawDelete('old-pending', ended));
  await assertFails(
    deleteExpiredLeaveRequest(schoolFor('TEACHER'), 'TEACHER', 'old-answered'),
  );
  await assertSucceeds(
    deleteExpiredLeaveRequest(admin, 'ADMIN', 'old-answered', 'Sample kid-a'),
  );
  expect(
    (await getDoc(doc(admin, 'leaveRequests', 'old-answered'))).exists(),
  ).toBe(false);
});
