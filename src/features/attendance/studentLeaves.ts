import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type DocumentReference,
  type Transaction,
} from 'firebase/firestore';
import { writeManagementActivity } from '../admin/managementActivity';
import { schoolDayAt } from '../pickup/schoolPickupTime';

/** A leave as the display sees it: no reason, no author. */
export type LeaveRange = {
  id: string;
  studentId: string;
  startDate: string;
  endDate: string;
};

/** A leave as staff see it. The reason is optional and may be ''. */
export type StudentLeave = LeaveRange & {
  reason: string;
  createdBy: string;
  /** When the leave was recorded (server time), if known. */
  createdAt?: number;
};

export const maxLeaveReasonLength = 200;
/** The rules accept leave that starts up to 60 days back and ends within a year. */
export const leavePastDays = 60;
export const leaveFutureDays = 365;
/**
 * Parents' leave requests (owner's decision, 2026-12-25). Test version: from
 * 30 days back to a year ahead. Before launch this becomes today to 30 days
 * ahead, here and in firestore.rules (see docs/DECISIONS.md).
 */
export const leaveRequestPastDays = 30;
export const leaveRequestFutureDays = 365;
/**
 * The owner's retention policy: leave is kept for a year after its last
 * day; then an administrator deletes it by hand. The rules check the same.
 */
export const leaveRetentionYears = 1;

/** The latest last day of leave that may be deleted today. */
export function leaveRetentionCutoff(today: string) {
  return `${Number(today.slice(0, 4)) - leaveRetentionYears}${today.slice(4)}`;
}

export function leaveRetentionExpired(leave: LeaveRange, today: string) {
  return leave.endDate <= leaveRetentionCutoff(today);
}

const dayPattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function shiftDay(day: string, days: number) {
  const [year, month, date] = day.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, date + days));
  return shifted.toISOString().slice(0, 10);
}

export function leaveWindow(today: string) {
  return {
    earliest: shiftDay(today, -leavePastDays),
    latest: shiftDay(today, leaveFutureDays),
  };
}

/** The days a parent may ask leave for. */
export function leaveRequestWindow(today: string) {
  return {
    earliest: shiftDay(today, -leaveRequestPastDays),
    latest: shiftDay(today, leaveRequestFutureDays),
  };
}

export type LeaveProblem = 'dates' | 'order' | 'range' | 'reason';

export function leaveProblem(
  draft: { startDate: string; endDate: string; reason: string },
  today: string,
  window = leaveWindow(today),
): LeaveProblem | undefined {
  if (!dayPattern.test(draft.startDate) || !dayPattern.test(draft.endDate))
    return 'dates';
  if (draft.startDate > draft.endDate) return 'order';
  const { earliest, latest } = window;
  if (draft.startDate < earliest || draft.endDate > latest) return 'range';
  if (draft.reason.trim().length > maxLeaveReasonLength) return 'reason';
  return undefined;
}

export function onLeaveDay(leave: LeaveRange, day: string) {
  return leave.startDate <= day && day <= leave.endDate;
}

/** Show each student once. For overlapping leave, show the last day away. */
export function leavesForDay(leaves: readonly StudentLeave[], day: string) {
  const byStudent = new Map<string, StudentLeave>();
  for (const leave of leaves) {
    if (!onLeaveDay(leave, day)) continue;
    const existing = byStudent.get(leave.studentId);
    if (!existing || leave.endDate > existing.endDate)
      byStudent.set(leave.studentId, leave);
  }
  return byStudent;
}

/**
 * Leave that starts after `day` and no later than `days` days on, earliest
 * first, for the teacher's look ahead. Leave already running shows as today's.
 */
export function upcomingLeaves(
  leaves: readonly StudentLeave[],
  day: string,
  days = 7,
) {
  const [year, month, date] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month - 1, date + days))
    .toISOString()
    .slice(0, 10);
  return leaves
    .filter(({ startDate }) => startDate > day && startDate <= last)
    .sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        a.studentId.localeCompare(b.studentId) ||
        a.id.localeCompare(b.id),
    );
}

/** The ids of students on leave on the given day. */
export function studentsOnLeave(leaves: readonly LeaveRange[], day: string) {
  return new Set(
    leaves.filter((leave) => onLeaveDay(leave, day)).map((l) => l.studentId),
  );
}

function parseRange(id: string, data: Record<string, unknown>) {
  const { studentId, startDate, endDate } = data;
  if (
    typeof studentId !== 'string' ||
    typeof startDate !== 'string' ||
    typeof endDate !== 'string'
  )
    return undefined;
  return { id, studentId, startDate, endDate } satisfies LeaveRange;
}

function sortLeaves<T extends LeaveRange>(leaves: T[]) {
  return leaves.sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id),
  );
}

/**
 * Watches leave that has not ended before `fromDay`. Cached snapshots are
 * skipped so a leave is shown only once the server has it.
 */
function watchLeaves<T extends LeaveRange>(
  school: DocumentReference,
  path: 'studentLeaves' | 'displayLeaves',
  fromDay: string,
  parse: (id: string, data: Record<string, unknown>) => T | undefined,
  onLeaves: (leaves: T[]) => void,
  onError: () => void,
) {
  return onSnapshot(
    query(collection(school, path), where('endDate', '>=', fromDay)),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      onLeaves(
        sortLeaves(
          snapshot.docs.flatMap((entry) => {
            const leave = parse(entry.id, entry.data());
            return leave ? [leave] : [];
          }),
        ),
      );
    },
    onError,
  );
}

/** Staff only: includes the reason. */
export function watchStudentLeaves(
  school: DocumentReference,
  fromDay: string,
  onLeaves: (leaves: StudentLeave[]) => void,
  onError: () => void,
) {
  return watchLeaves(
    school,
    'studentLeaves',
    fromDay,
    (id, data) => {
      const range = parseRange(id, data);
      if (!range) return undefined;
      return {
        ...range,
        reason: typeof data.reason === 'string' ? data.reason : '',
        createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
        ...(data.createdAt instanceof Timestamp && {
          createdAt: data.createdAt.toMillis(),
        }),
      };
    },
    onLeaves,
    onError,
  );
}

/** Staff and display: dates only. */
export function watchDisplayLeaves(
  school: DocumentReference,
  fromDay: string,
  onLeaves: (leaves: LeaveRange[]) => void,
  onError: () => void,
) {
  return watchLeaves(
    school,
    'displayLeaves',
    fromDay,
    parseRange,
    onLeaves,
    onError,
  );
}

/**
 * A linked parent: whether one child is on leave on `day`, from the dated
 * mirror (no reason). Only that child's leave is asked for, as the rules
 * require. Cached snapshots are skipped, so the answer is the server's.
 */
export function watchChildOnLeave(
  school: DocumentReference,
  studentId: string,
  day: string,
  onLeave: (onLeave: boolean) => void,
  onError: () => void,
) {
  return onSnapshot(
    query(
      collection(school, 'displayLeaves'),
      where('studentId', '==', studentId),
    ),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      onLeave(
        snapshot.docs.some((entry) => {
          const leave = parseRange(entry.id, entry.data());
          return leave !== undefined && onLeaveDay(leave, day);
        }),
      );
    },
    onError,
  );
}

/**
 * Records leave and its display mirror together. A transaction is used so the
 * write is never queued offline: it either reaches the server or fails.
 */
export async function createStudentLeave(
  school: DocumentReference,
  actorUid: string,
  leave: {
    studentId: string;
    startDate: string;
    endDate: string;
    reason: string;
  },
) {
  const leaveRef = doc(collection(school, 'studentLeaves'));
  const range = {
    studentId: leave.studentId,
    startDate: leave.startDate,
    endDate: leave.endDate,
  };
  await runTransaction(school.firestore, async (transaction) => {
    transaction.set(leaveRef, {
      ...range,
      reason: leave.reason.trim(),
      createdBy: actorUid,
      createdAt: serverTimestamp(),
    });
    transaction.set(doc(school, 'displayLeaves', leaveRef.id), range);
  });
  return leaveRef.id;
}

/**
 * Staff change the reason of leave that has not ended; the dates, student
 * and who recorded it stay as they were. A transaction so the change is
 * never queued offline: it reaches the server or fails.
 */
export async function updateLeaveReason(
  school: DocumentReference,
  leaveId: string,
  reason: string,
) {
  const leaveRef = doc(school, 'studentLeaves', leaveId);
  await runTransaction(school.firestore, async (transaction) => {
    const saved = await transaction.get(leaveRef);
    if (!saved.exists()) throw new Error('The leave no longer exists.');
    transaction.update(leaveRef, { reason: reason.trim() });
  });
}

export async function cancelStudentLeave(
  school: DocumentReference,
  leaveId: string,
) {
  await runTransaction(school.firestore, async (transaction) => {
    transaction.delete(doc(school, 'studentLeaves', leaveId));
    transaction.delete(doc(school, 'displayLeaves', leaveId));
  });
}

/** The return day is the first day back, not the final day of leave. */
export function lastLeaveDay(returnDay: string, today: string) {
  if (!dayPattern.test(returnDay) || returnDay < today) return undefined;
  const date = new Date(returnDay);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== returnDay
  )
    return undefined;
  return shiftDay(returnDay, -1);
}

/** End leave covering the selected return date. If it starts that day,
 * there are no earlier days to keep, so cancel it. Other trips stay as booked.
 */
export async function returnFromLeave(
  school: DocumentReference,
  studentId: string,
  leaves: readonly LeaveRange[],
  today: string,
  returnDay = today,
) {
  const endDate = lastLeaveDay(returnDay, today);
  if (!endDate) throw new Error('Invalid return date.');
  const current = leaves.filter(
    (leave) => leave.studentId === studentId && onLeaveDay(leave, returnDay),
  );
  if (!current.length) throw new Error('No leave on the return date.');
  await runTransaction(school.firestore, async (transaction) => {
    const student = await transaction.get(doc(school, 'students', studentId));
    if (student.data()?.active !== true || schoolDayAt(Date.now()) !== today)
      throw new Error('Check the roster and date again.');
    const saved = await Promise.all(
      current.map(({ id }) =>
        transaction.get(doc(school, 'studentLeaves', id)),
      ),
    );
    for (const [index, snapshot] of saved.entries()) {
      const range = snapshot.data();
      if (
        !range ||
        range.studentId !== studentId ||
        range.startDate !== current[index].startDate ||
        range.endDate !== current[index].endDate
      )
        throw new Error('Leave has changed.');
      const mirror = doc(school, 'displayLeaves', snapshot.id);
      if (range.startDate === returnDay) {
        transaction.delete(snapshot.ref);
        transaction.delete(mirror);
      } else {
        transaction.update(snapshot.ref, { endDate });
        transaction.update(mirror, { endDate });
      }
    }
  });
}

/**
 * Administrator only (owner's request, 2026-12-25): deletes any leave still
 * kept, past ones included, with its display copy and the parent's approved
 * request that created it, so the parent page and the teachers' lists drop
 * it at once. One activity entry names its dates and student. Never queued
 * offline. Deleting past leave turns those days back into absences.
 */
/**
 * The student named in an activity entry as the rules check it: the record's
 * displayName, never the preferred name shown in lists (a preferred name
 * failed the whole deletion, 2026-12-25). Read inside the transaction.
 */
export async function activityStudentName(
  transaction: Transaction,
  school: DocumentReference,
  studentId: string,
) {
  const name = (
    await transaction.get(doc(school, 'students', studentId))
  ).data()?.displayName;
  return typeof name === 'string' ? { relatedName: name } : {};
}

export async function deleteLeave(
  school: DocumentReference,
  actorUid: string,
  leaveId: string,
) {
  const leaveRef = doc(school, 'studentLeaves', leaveId);
  // A transaction cannot query, so the linked requests are found first and
  // read again inside it.
  const linked = await getDocs(
    query(collection(school, 'leaveRequests'), where('leaveId', '==', leaveId)),
  );
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(leaveRef)).data();
    const leave = data && parseRange(leaveId, data);
    if (!leave) throw new Error('The leave is missing.');
    const requests = await Promise.all(
      linked.docs.map(({ ref }) => transaction.get(ref)),
    );
    const named = await activityStudentName(
      transaction,
      school,
      leave.studentId,
    );
    transaction.delete(leaveRef);
    transaction.delete(doc(school, 'displayLeaves', leaveId));
    for (const request of requests)
      if (request.data()?.leaveId === leaveId) transaction.delete(request.ref);
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'student-leave-deleted',
      subjectId: leaveId,
      name: `${leave.startDate} – ${leave.endDate}`,
      relatedId: leave.studentId,
      ...named,
    });
  });
}

/**
 * Administrator only (owner, 2026-12-25): changes the dates of a leave, with
 * its display copy and an activity entry naming the new and previous range.
 * The parent's request keeps the dates it asked for. Never queued offline.
 */
export async function updateLeaveDates(
  school: DocumentReference,
  actorUid: string,
  leaveId: string,
  startDate: string,
  endDate: string,
) {
  if (!dayPattern.test(startDate) || !dayPattern.test(endDate))
    throw new Error('Invalid dates.');
  if (startDate > endDate) throw new Error('The leave ends before it starts.');
  const leaveRef = doc(school, 'studentLeaves', leaveId);
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(leaveRef)).data();
    const leave = data && parseRange(leaveId, data);
    if (!leave) throw new Error('The leave is missing.');
    if (leave.startDate === startDate && leave.endDate === endDate) return;
    const named = await activityStudentName(
      transaction,
      school,
      leave.studentId,
    );
    transaction.update(leaveRef, { startDate, endDate });
    transaction.update(doc(school, 'displayLeaves', leaveId), {
      startDate,
      endDate,
    });
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'student-leave-dates-changed',
      subjectId: leaveId,
      name: `${startDate} – ${endDate}`,
      previousName: `${leave.startDate} – ${leave.endDate}`,
      relatedId: leave.studentId,
      ...named,
    });
  });
}

/** Staff only: leave whose retention year has passed, read from the server. */
export async function loadExpiredLeaves(
  school: DocumentReference,
  today: string,
) {
  const snapshot = await getDocsFromServer(
    query(
      collection(school, 'studentLeaves'),
      where('endDate', '<=', leaveRetentionCutoff(today)),
    ),
  );
  return sortLeaves(
    snapshot.docs.flatMap((entry) => {
      const range = parseRange(entry.id, entry.data());
      return range ? [range] : [];
    }),
  );
}

/**
 * Administrator only: deletes one expired leave and its display copy, with
 * an activity entry naming its dates and student. Never queued offline.
 */
export async function deleteExpiredLeave(
  school: DocumentReference,
  actorUid: string,
  leaveId: string,
) {
  const leaveRef = doc(school, 'studentLeaves', leaveId);
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(leaveRef)).data();
    const leave = data && parseRange(leaveId, data);
    if (!leave) throw new Error('The leave is missing.');
    if (!leaveRetentionExpired(leave, schoolDayAt(Date.now())))
      throw new Error('This leave is still within the retention period.');
    const named = await activityStudentName(
      transaction,
      school,
      leave.studentId,
    );
    transaction.delete(leaveRef);
    transaction.delete(doc(school, 'displayLeaves', leaveId));
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'student-leave-deleted',
      subjectId: leaveId,
      name: `${leave.startDate} – ${leave.endDate}`,
      relatedId: leave.studentId,
      ...named,
    });
  });
}
