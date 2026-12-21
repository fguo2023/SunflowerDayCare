import {
  collection,
  doc,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type DocumentReference,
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
export type StudentLeave = LeaveRange & { reason: string; createdBy: string };

export const maxLeaveReasonLength = 200;
/** The rules accept leave that starts up to 60 days back and ends within a year. */
export const leavePastDays = 60;
export const leaveFutureDays = 365;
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

export type LeaveProblem = 'dates' | 'order' | 'range' | 'reason';

export function leaveProblem(
  draft: { startDate: string; endDate: string; reason: string },
  today: string,
): LeaveProblem | undefined {
  if (!dayPattern.test(draft.startDate) || !dayPattern.test(draft.endDate))
    return 'dates';
  if (draft.startDate > draft.endDate) return 'order';
  const { earliest, latest } = leaveWindow(today);
  if (draft.startDate < earliest || draft.endDate > latest) return 'range';
  if (draft.reason.trim().length > maxLeaveReasonLength) return 'reason';
  return undefined;
}

export function onLeaveDay(leave: LeaveRange, day: string) {
  return leave.startDate <= day && day <= leave.endDate;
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

export async function cancelStudentLeave(
  school: DocumentReference,
  leaveId: string,
) {
  await runTransaction(school.firestore, async (transaction) => {
    transaction.delete(doc(school, 'studentLeaves', leaveId));
    transaction.delete(doc(school, 'displayLeaves', leaveId));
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
  studentName?: string,
) {
  const leaveRef = doc(school, 'studentLeaves', leaveId);
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(leaveRef)).data();
    const leave = data && parseRange(leaveId, data);
    if (!leave) throw new Error('The leave is missing.');
    if (!leaveRetentionExpired(leave, schoolDayAt(Date.now())))
      throw new Error('This leave is still within the retention period.');
    transaction.delete(leaveRef);
    transaction.delete(doc(school, 'displayLeaves', leaveId));
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'student-leave-deleted',
      subjectId: leaveId,
      name: `${leave.startDate} – ${leave.endDate}`,
      relatedId: leave.studentId,
      ...(studentName ? { relatedName: studentName } : {}),
    });
  });
}
