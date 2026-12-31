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
  deleteDeclinedLeaveRequest,
  deleteExpiredLeaveRequest,
  LeaveRequestAnsweredError,
  loadRequestsPastRetention,
  updateLeaveRequestReason,
  watchLeaveRequests,
  watchPendingLeaveRequests,
  submitLeaveRequest,
  withdrawLeaveRequest,
} from '../../src/features/attendance/leaveRequests';
import {
  deleteLeave,
  leaveRequestWindow,
  leaveRetentionCutoff,
  leaveWindow,
  updateLeaveDates,
  updateLeaveReason,
} from '../../src/features/attendance/studentLeaves';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';
import { writeManagementActivity } from '../../src/features/admin/managementActivity';

const projectId = 'demo-sunflower-leave-requests';
const today = schoolDayAt(Date.now());
const { earliest, latest } = leaveWindow(today);
const requestLatest = leaveRequestWindow(today).latest;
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

test('archived attendance freezes pending requests for today, but a future request remains possible', async () => {
  const parent = schoolFor('PARENT');
  const admin = schoolFor('ADMIN');
  const id = await submitLeaveRequest(parent, 'PARENT', request);
  await environment!.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(
        context.firestore(),
        'schools',
        schoolId,
        'attendanceArchives',
        today,
      ),
      { scheduledAt: serverTimestamp(), frozen: true },
    );
  });
  await assertFails(submitLeaveRequest(parent, 'PARENT', request));
  await assertFails(updateLeaveRequestReason(parent, id, 'Another reason'));
  await assertFails(withdrawLeaveRequest(parent, id));
  await assertFails(decideLeaveRequest(admin, 'ADMIN', id, 'approved', ''));
  await assertFails(decideLeaveRequest(admin, 'ADMIN', id, 'declined', ''));
  expect((await getDoc(doc(parent, 'leaveRequests', id))).data()?.status).toBe(
    'pending',
  );
  await assertSucceeds(
    submitLeaveRequest(parent, 'PARENT', {
      ...request,
      startDate: requestLatest,
      endDate: requestLatest,
    }),
  );
});

test('a parent asks for leave for a linked child; only they, administrators and teachers (pending only) read it', async () => {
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
  for (const uid of ['OTHER-PARENT', 'DISPLAY', 'OUTSIDER']) {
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

test('a parent corrects only the reason of their own pending request', async () => {
  const parent = schoolFor('PARENT');
  const requestId = await submitLeaveRequest(parent, 'PARENT', request);
  await assertSucceeds(
    updateLeaveRequestReason(parent, requestId, '  Dentist  '),
  );
  const saved = await getDoc(
    doc(schoolFor('ADMIN'), 'leaveRequests', requestId),
  );
  expect(saved.data()).toMatchObject({ reason: 'Dentist', status: 'pending' });

  const own = doc(parent, 'leaveRequests', requestId);
  await assertFails(updateDoc(own, { reason: 'x'.repeat(201) }));
  await assertFails(updateDoc(own, { reason: 'Trip', endDate: latest }));
  await assertFails(updateDoc(own, { status: 'approved' }));
  await assertFails(updateDoc(own, { studentId: 'kid-b' }));
  await assertFails(
    updateDoc(doc(schoolFor('OTHER-PARENT'), 'leaveRequests', requestId), {
      reason: 'Not mine',
    }),
  );
  await assertFails(
    updateDoc(doc(schoolFor('TEACHER'), 'leaveRequests', requestId), {
      reason: 'Teacher',
    }),
  );

  // Once answered, the reason is fixed.
  await decideLeaveRequest(
    schoolFor('ADMIN'),
    'ADMIN',
    requestId,
    'declined',
    '',
  );
  await expect(
    updateLeaveRequestReason(parent, requestId, 'Late'),
  ).rejects.toBeInstanceOf(LeaveRequestAnsweredError);
  await assertFails(updateDoc(own, { reason: 'Late' }));

  // A parent whose link to the child was removed cannot edit either.
  const other = await submitLeaveRequest(parent, 'PARENT', request);
  await environment!.withSecurityRulesDisabled((context) =>
    deleteDoc(
      doc(
        context.firestore(),
        'schools',
        schoolId,
        'guardians',
        'kid-a',
        'grants',
        'PARENT',
      ),
    ),
  );
  await assertFails(
    updateDoc(doc(parent, 'leaveRequests', other), { reason: 'Gone' }),
  );
});

test('approval records the leave and its display copy in the same write', async () => {
  const parent = schoolFor('PARENT');
  const admin = schoolFor('ADMIN');
  const requestId = await submitLeaveRequest(parent, 'PARENT', {
    ...request,
    endDate: requestLatest,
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
    endDate: requestLatest,
    reason: 'Fever',
    createdBy: 'ADMIN',
  });
  expect(
    (
      await getDoc(
        doc(schoolFor('DISPLAY'), 'displayLeaves', answered!.leaveId as string),
      )
    ).data(),
  ).toEqual({ studentId: 'kid-a', startDate: today, endDate: requestLatest });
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
      // Approved and still kept: a declined one may now go at any time.
      ['recent', 'approved', earliest],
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
  const live = await new Promise<string[]>((resolve, reject) => {
    const stop = watchLeaveRequests(
      admin,
      today,
      (requests) => {
        stop();
        resolve(requests.map(({ id }) => id).sort());
      },
      () => {
        stop();
        reject(new Error('Could not watch requests.'));
      },
    );
  });
  expect(live).toEqual(['old-pending', 'recent']);
  expect(
    (await loadRequestsPastRetention(admin, today)).map(({ id }) => id),
  ).toEqual(['old-answered']);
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
    deleteExpiredLeaveRequest(admin, 'ADMIN', 'old-answered'),
  );
  expect(
    (await getDoc(doc(admin, 'leaveRequests', 'old-answered'))).exists(),
  ).toBe(false);
});

function shiftDay(day: string, days: number) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days))
    .toISOString()
    .slice(0, 10);
}

test('parents ask for leave from today to 30 days ahead', async () => {
  const parent = schoolFor('PARENT');
  const window = leaveRequestWindow(today);
  expect(window).toEqual({ earliest: today, latest: shiftDay(today, 30) });
  const raw = (startDate: string, endDate = startDate) =>
    setDoc(doc(collection(parent, 'leaveRequests')), {
      ...request,
      startDate,
      endDate,
      parentUid: 'PARENT',
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  await assertSucceeds(raw(today));
  await assertFails(raw(shiftDay(today, -1)));
  await assertSucceeds(raw(today, shiftDay(today, 30)));
  await assertFails(raw(today, shiftDay(today, 31)));
});

test('the administrator deletes past leave with the parent request, and corrects any reason', async () => {
  const start = shiftDay(today, -10);
  const end = shiftDay(today, -8);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(doc(school, 'studentLeaves', 'past'), {
      studentId: 'kid-a',
      startDate: start,
      endDate: end,
      reason: 'Fever',
      createdBy: 'ADMIN',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(school, 'displayLeaves', 'past'), {
      studentId: 'kid-a',
      startDate: start,
      endDate: end,
    });
    batch.set(doc(school, 'leaveRequests', 'asked'), {
      ...request,
      startDate: start,
      endDate: end,
      parentUid: 'PARENT',
      status: 'approved',
      createdAt: serverTimestamp(),
      decidedBy: 'ADMIN',
      decidedAt: serverTimestamp(),
      reply: '',
      leaveId: 'past',
    });
    await batch.commit();
  });
  const admin = schoolFor('ADMIN');
  const teacher = schoolFor('TEACHER');
  // Teachers keep to current leave; the administrator corrects past ones.
  await assertFails(updateLeaveReason(teacher, 'past', 'Cold'));
  await assertSucceeds(updateLeaveReason(admin, 'past', 'Cold'));
  await assertFails(
    updateDoc(doc(admin, 'studentLeaves', 'past'), { endDate: start }),
  );
  // The request cannot go on its own while its leave stays.
  await assertFails(deleteDoc(doc(admin, 'leaveRequests', 'asked')));
  await assertFails(deleteLeave(teacher, 'TEACHER', 'past'));
  // Without an activity entry the administrator cannot delete it either.
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      transaction.delete(doc(admin, 'studentLeaves', 'past'));
      transaction.delete(doc(admin, 'displayLeaves', 'past'));
    }),
  );
  await assertSucceeds(deleteLeave(admin, 'ADMIN', 'past'));
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    for (const path of [
      ['studentLeaves', 'past'],
      ['displayLeaves', 'past'],
      ['leaveRequests', 'asked'],
    ])
      expect(
        (await getDoc(doc(school, path[0], path[1]))).exists(),
        path.join('/'),
      ).toBe(false);
  });
  // The parent's own list no longer has it.
  const own = await getDocs(
    query(
      collection(schoolFor('PARENT'), 'leaveRequests'),
      where('parentUid', '==', 'PARENT'),
    ),
  );
  expect(own.size).toBe(0);
});

test('a student with a preferred name: deleting today’s approved leave names the record’s displayName', async () => {
  // Lists show the preferred name; the activity rules check displayName.
  // Passing the shown name once refused the whole deletion (2026-12-25).
  await environment!.withSecurityRulesDisabled(async (context) => {
    await updateDoc(
      doc(context.firestore(), 'schools', schoolId, 'students', 'kid-a'),
      { preferredName: 'Kiki' },
    );
  });
  const admin = schoolFor('ADMIN');
  const requestId = await submitLeaveRequest(
    schoolFor('PARENT'),
    'PARENT',
    request,
  );
  await decideLeaveRequest(admin, 'ADMIN', requestId, 'approved', '');
  const leaveId = (await getDoc(doc(admin, 'leaveRequests', requestId))).data()
    ?.leaveId as string;
  await assertSucceeds(deleteLeave(admin, 'ADMIN', leaveId));
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    expect((await getDoc(doc(school, 'studentLeaves', leaveId))).exists()).toBe(
      false,
    );
    expect(
      (await getDoc(doc(school, 'leaveRequests', requestId))).exists(),
    ).toBe(false);
    const head = (
      await getDoc(doc(school, 'managementActivityHeads', 'ADMIN'))
    ).data();
    const event = (
      await getDoc(
        doc(
          school,
          'managementActivityDays',
          head?.day as string,
          'events',
          head?.eventId as string,
        ),
      )
    ).data();
    expect(event?.kind).toBe('student-leave-deleted');
    expect(event?.relatedName).toBe('Sample kid-a');
  });
});

async function activityKinds(admin: ReturnType<typeof schoolFor>) {
  const events = await getDocs(
    collection(admin, 'managementActivityDays', today, 'events'),
  );
  return events.docs.map((event) => event.data());
}

// Owner, 2026-12-25: a declined request recorded no leave and may be
// deleted at any time by an administrator, with an activity entry.
test('an administrator deletes a declined request at any time, with an activity entry', async () => {
  const admin = schoolFor('ADMIN');
  const declinedId = await submitLeaveRequest(
    schoolFor('PARENT'),
    'PARENT',
    request,
  );
  await decideLeaveRequest(admin, 'ADMIN', declinedId, 'declined', '');
  const approvedId = await submitLeaveRequest(
    schoolFor('PARENT'),
    'PARENT',
    request,
  );
  await decideLeaveRequest(admin, 'ADMIN', approvedId, 'approved', '');

  await assertFails(
    deleteDoc(doc(schoolFor('PARENT'), 'leaveRequests', declinedId)),
  );
  await assertFails(
    deleteDeclinedLeaveRequest(schoolFor('TEACHER'), 'TEACHER', declinedId),
  );
  await assertFails(deleteDoc(doc(admin, 'leaveRequests', declinedId)));
  // An approved one keeps its leave: the declined path refuses it.
  await expect(
    deleteDeclinedLeaveRequest(admin, 'ADMIN', approvedId),
  ).rejects.toThrow();
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      transaction.delete(doc(admin, 'leaveRequests', approvedId));
      writeManagementActivity(transaction, admin, 'ADMIN', {
        kind: 'leave-request-deleted',
        subjectId: approvedId,
        name: `${today} – ${today}`,
        relatedId: 'kid-a',
      });
    }),
  );

  await assertSucceeds(deleteDeclinedLeaveRequest(admin, 'ADMIN', declinedId));
  expect((await getDoc(doc(admin, 'leaveRequests', declinedId))).exists()).toBe(
    false,
  );
  expect(await activityKinds(admin)).toContainEqual(
    expect.objectContaining({
      kind: 'leave-request-deleted',
      subjectId: declinedId,
      name: `${today} – ${today}`,
      relatedId: 'kid-a',
      relatedName: 'Sample kid-a',
    }),
  );
});

// Owner, 2026-12-25: the administrator changes an approved leave's dates;
// the display copy follows and the activity names both ranges.
test('an administrator changes an approved leave’s dates with its display copy and an activity entry', async () => {
  const admin = schoolFor('ADMIN');
  const requestId = await submitLeaveRequest(
    schoolFor('PARENT'),
    'PARENT',
    request,
  );
  await decideLeaveRequest(admin, 'ADMIN', requestId, 'approved', '');
  const leaveId = (await getDoc(doc(admin, 'leaveRequests', requestId))).data()!
    .leaveId as string;
  const end = shiftDay(today, 2);

  await assertFails(
    updateLeaveDates(schoolFor('TEACHER'), 'TEACHER', leaveId, today, end),
  );
  // Without the display copy, or without an activity entry: refused.
  await assertFails(
    updateDoc(doc(admin, 'studentLeaves', leaveId), { endDate: end }),
  );
  await assertFails(
    runTransaction(admin.firestore, async (transaction) => {
      transaction.update(doc(admin, 'studentLeaves', leaveId), {
        endDate: end,
      });
      transaction.update(doc(admin, 'displayLeaves', leaveId), {
        endDate: end,
      });
    }),
  );
  // Outside the window new leave may use.
  await assertFails(
    updateLeaveDates(admin, 'ADMIN', leaveId, shiftDay(earliest, -1), end),
  );
  await expect(
    updateLeaveDates(admin, 'ADMIN', leaveId, end, today),
  ).rejects.toThrow();

  await assertSucceeds(updateLeaveDates(admin, 'ADMIN', leaveId, today, end));
  expect(
    (await getDoc(doc(admin, 'studentLeaves', leaveId))).data(),
  ).toMatchObject({
    studentId: 'kid-a',
    startDate: today,
    endDate: end,
    reason: 'Fever',
  });
  expect(
    (await getDoc(doc(schoolFor('DISPLAY'), 'displayLeaves', leaveId))).data(),
  ).toEqual({ studentId: 'kid-a', startDate: today, endDate: end });
  // The parent's request keeps the dates asked for.
  expect(
    (await getDoc(doc(admin, 'leaveRequests', requestId))).data(),
  ).toMatchObject({ startDate: today, endDate: today, status: 'approved' });
  expect(await activityKinds(admin)).toContainEqual(
    expect.objectContaining({
      kind: 'student-leave-dates-changed',
      subjectId: leaveId,
      name: `${today} – ${end}`,
      previousName: `${today} – ${today}`,
      relatedId: 'kid-a',
    }),
  );
});

test('teachers read only pending requests, through the pending query, and cannot decide them', async () => {
  const parent = schoolFor('PARENT');
  const teacher = schoolFor('TEACHER');
  const pendingId = await submitLeaveRequest(parent, 'PARENT', request);
  const answeredId = await submitLeaveRequest(parent, 'PARENT', {
    ...request,
    reason: 'Answered',
  });
  await decideLeaveRequest(
    schoolFor('ADMIN'),
    'ADMIN',
    answeredId,
    'declined',
    '',
  );
  await assertSucceeds(getDoc(doc(teacher, 'leaveRequests', pendingId)));
  await assertFails(getDoc(doc(teacher, 'leaveRequests', answeredId)));
  // A query that could return answered requests is refused.
  await assertFails(getDocs(collection(teacher, 'leaveRequests')));
  const pending = await new Promise<string[]>((resolve, reject) => {
    const stop = watchPendingLeaveRequests(
      teacher,
      (list) => {
        stop();
        resolve(list.map(({ id }) => id));
      },
      () => reject(new Error('refused')),
    );
  });
  expect(pending).toEqual([pendingId]);
  await assertFails(
    decideLeaveRequest(teacher, 'TEACHER', pendingId, 'declined', ''),
  );
  await assertFails(
    updateDoc(doc(teacher, 'leaveRequests', pendingId), { reason: 'Changed' }),
  );
  await assertFails(deleteDoc(doc(teacher, 'leaveRequests', pendingId)));
});
