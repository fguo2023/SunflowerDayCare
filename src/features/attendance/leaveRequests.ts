import {
  collection,
  doc,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { writeManagementActivity } from '../admin/managementActivity';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import {
  activityStudentName,
  leaveRetentionCutoff,
  maxLeaveReasonLength,
  type LeaveRange,
} from './studentLeaves';

/**
 * A parent's request for leave. An administrator approves it, which records
 * the leave itself, or declines it; either way with an optional reply.
 * Kept, like leave, for a year after its last day (owner's decision,
 * 2026-12-24), then deleted by hand by an administrator.
 */
export type LeaveRequest = LeaveRange & {
  reason: string;
  parentUid: string;
  status: 'pending' | 'approved' | 'declined';
  createdAt?: number;
  decidedAt?: number;
  reply?: string;
  /** The leave recorded on approval. */
  leaveId?: string;
};

export const maxLeaveReplyLength = 200;

const statuses = ['pending', 'approved', 'declined'] as const;
const millis = (value: unknown) =>
  value instanceof Timestamp ? value.toMillis() : undefined;

function parseRequest(
  id: string,
  data: Record<string, unknown>,
): LeaveRequest | undefined {
  const { studentId, startDate, endDate, reason, parentUid, status } = data;
  if (
    typeof studentId !== 'string' ||
    typeof startDate !== 'string' ||
    typeof endDate !== 'string' ||
    typeof parentUid !== 'string' ||
    !statuses.includes(status as LeaveRequest['status'])
  )
    return undefined;
  const createdAt = millis(data.createdAt);
  const decidedAt = millis(data.decidedAt);
  return {
    id,
    studentId,
    startDate,
    endDate,
    reason: typeof reason === 'string' ? reason : '',
    parentUid,
    status: status as LeaveRequest['status'],
    ...(createdAt !== undefined && { createdAt }),
    ...(decidedAt !== undefined && { decidedAt }),
    ...(typeof data.reply === 'string' && { reply: data.reply }),
    ...(typeof data.leaveId === 'string' && { leaveId: data.leaveId }),
  };
}

/** Pending first, then newest submitted first. */
export function sortLeaveRequests(requests: LeaveRequest[]) {
  return requests.sort(
    (a, b) =>
      Number(b.status === 'pending') - Number(a.status === 'pending') ||
      (b.createdAt ?? 0) - (a.createdAt ?? 0) ||
      a.id.localeCompare(b.id),
  );
}

function watchRequests(
  source: ReturnType<typeof query>,
  onRequests: (requests: LeaveRequest[]) => void,
  onError: () => void,
) {
  return onSnapshot(
    source,
    { includeMetadataChanges: true },
    (snapshot) => {
      // Only what the server has confirmed is shown.
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      onRequests(
        sortLeaveRequests(
          snapshot.docs.flatMap((entry) => {
            const request = parseRequest(
              entry.id,
              entry.data() as Record<string, unknown>,
            );
            return request ? [request] : [];
          }),
        ),
      );
    },
    onError,
  );
}

/** Requests awaiting a decision: all a teacher may read. */
export function watchPendingLeaveRequests(
  school: DocumentReference,
  onRequests: (requests: LeaveRequest[]) => void,
  onError: () => void,
) {
  return watchRequests(
    query(
      collection(school, 'leaveRequests'),
      where('status', '==', 'pending'),
    ),
    onRequests,
    onError,
  );
}

/** A parent's own requests. */
export function watchOwnLeaveRequests(
  school: DocumentReference,
  parentUid: string,
  onRequests: (requests: LeaveRequest[]) => void,
  onError: () => void,
) {
  return watchRequests(
    query(
      collection(school, 'leaveRequests'),
      where('parentUid', '==', parentUid),
    ),
    onRequests,
    onError,
  );
}

/**
 * Every pending request (it still needs a decision, even after the
 * retention year) and every request within the retention year.
 *
 * Two queries merged here, not one `or()` query: the range on endDate
 * orders the whole query by endDate, so the pending half would need a
 * composite index (status, endDate). The emulator does not check indexes,
 * but the cloud project has none, so that query failed there and the
 * administrator saw no requests (2026-12-26). Each query below uses only
 * the automatic single-field index.
 */
export function watchLeaveRequests(
  school: DocumentReference,
  today: string,
  onRequests: (requests: LeaveRequest[]) => void,
  onError: () => void,
) {
  let pending: LeaveRequest[] | undefined;
  let recent: LeaveRequest[] | undefined;
  let failed = false;
  const publish = () => {
    if (failed || !pending || !recent) return;
    const byId = new Map<string, LeaveRequest>();
    // A request only moves from pending to answered, so while the two
    // listeners catch up, the answered copy is the newer one.
    for (const request of [...pending, ...recent]) {
      const seen = byId.get(request.id);
      if (!seen || seen.status === 'pending') byId.set(request.id, request);
    }
    onRequests(sortLeaveRequests([...byId.values()]));
  };
  const fail = () => {
    if (failed) return;
    failed = true;
    onError();
  };
  const requests = collection(school, 'leaveRequests');
  const stopPending = watchRequests(
    query(requests, where('status', '==', 'pending')),
    (list) => {
      pending = list;
      publish();
    },
    fail,
  );
  const stopRecent = watchRequests(
    query(requests, where('endDate', '>', leaveRetentionCutoff(today))),
    (list) => {
      recent = list;
      publish();
    },
    fail,
  );
  return () => {
    stopPending();
    stopRecent();
  };
}

/**
 * A parent asks for leave for one of their linked children. A transaction,
 * so the request is never queued offline: it reaches the school or fails.
 */
export async function submitLeaveRequest(
  school: DocumentReference,
  parentUid: string,
  request: {
    studentId: string;
    startDate: string;
    endDate: string;
    reason: string;
  },
) {
  const reference = doc(collection(school, 'leaveRequests'));
  await runTransaction(school.firestore, async (transaction) => {
    transaction.set(reference, {
      studentId: request.studentId,
      startDate: request.startDate,
      endDate: request.endDate,
      reason: request.reason.trim().slice(0, maxLeaveReasonLength),
      parentUid,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  });
  return reference.id;
}

/** A parent withdraws a request nobody has handled yet. */
export async function withdrawLeaveRequest(
  school: DocumentReference,
  requestId: string,
) {
  const reference = doc(school, 'leaveRequests', requestId);
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(reference)).data();
    if (!data) return;
    if (data.status !== 'pending')
      throw new Error('The school has already answered this request.');
    transaction.delete(reference);
  });
}

export class LeaveRequestAnsweredError extends Error {}

/**
 * A parent corrects the reason of a request nobody has handled yet. A
 * transaction, so it reaches the school or fails; never queued offline.
 */
export async function updateLeaveRequestReason(
  school: DocumentReference,
  requestId: string,
  reason: string,
) {
  const reference = doc(school, 'leaveRequests', requestId);
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(reference)).data();
    if (!data || data.status !== 'pending')
      throw new LeaveRequestAnsweredError(
        'The school has already answered this request.',
      );
    transaction.update(reference, {
      reason: reason.trim().slice(0, maxLeaveReasonLength),
    });
  });
}

/**
 * Administrator: approves a pending request, recording the leave (and its
 * display copy) in the same step, or declines it. The reply is optional.
 */
export async function decideLeaveRequest(
  school: DocumentReference,
  adminUid: string,
  requestId: string,
  decision: 'approved' | 'declined',
  reply: string,
) {
  const reference = doc(school, 'leaveRequests', requestId);
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(reference)).data();
    const request = data && parseRequest(requestId, data);
    if (!request) throw new Error('The request no longer exists.');
    if (request.status !== 'pending') throw new LeaveRequestAnsweredError();
    const answer = {
      status: decision,
      decidedBy: adminUid,
      decidedAt: serverTimestamp(),
      reply: reply.trim().slice(0, maxLeaveReplyLength),
    };
    if (decision === 'declined') {
      transaction.update(reference, answer);
      return;
    }
    const leaveRef = doc(collection(school, 'studentLeaves'));
    const range = {
      studentId: request.studentId,
      startDate: request.startDate,
      endDate: request.endDate,
    };
    transaction.set(leaveRef, {
      ...range,
      reason: request.reason,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
    });
    transaction.set(doc(school, 'displayLeaves', leaveRef.id), range);
    transaction.update(reference, { ...answer, leaveId: leaveRef.id });
  });
}

/** Administrator: answered requests whose retention year has passed. */
export async function loadRequestsPastRetention(
  school: DocumentReference,
  today: string,
) {
  const snapshot = await getDocsFromServer(
    query(
      collection(school, 'leaveRequests'),
      where('endDate', '<=', leaveRetentionCutoff(today)),
    ),
  );
  return snapshot.docs.flatMap((entry) => {
    const request = parseRequest(entry.id, entry.data());
    return request && request.status !== 'pending' ? [request] : [];
  });
}

/** Administrator: deletes one expired, answered request, with an activity entry. */
export function deleteExpiredLeaveRequest(
  school: DocumentReference,
  adminUid: string,
  requestId: string,
) {
  return deleteAnsweredLeaveRequest(school, adminUid, requestId, 'expired');
}

/**
 * Administrator (owner, 2026-12-25): deletes a declined request at any time;
 * it recorded no leave. The parent's list drops it. One activity entry.
 */
export function deleteDeclinedLeaveRequest(
  school: DocumentReference,
  adminUid: string,
  requestId: string,
) {
  return deleteAnsweredLeaveRequest(school, adminUid, requestId, 'declined');
}

async function deleteAnsweredLeaveRequest(
  school: DocumentReference,
  adminUid: string,
  requestId: string,
  allowed: 'expired' | 'declined',
) {
  const reference = doc(school, 'leaveRequests', requestId);
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(reference)).data();
    const request = data && parseRequest(requestId, data);
    if (!request) throw new Error('The request is missing.');
    if (
      allowed === 'declined'
        ? request.status !== 'declined'
        : request.status === 'pending' ||
          request.endDate > leaveRetentionCutoff(schoolDayAt(Date.now()))
    )
      throw new Error('This request is still kept.');
    const named = await activityStudentName(
      transaction,
      school,
      request.studentId,
    );
    transaction.delete(reference);
    writeManagementActivity(transaction, school, adminUid, {
      kind: 'leave-request-deleted',
      subjectId: requestId,
      name: `${request.startDate} – ${request.endDate}`,
      relatedId: request.studentId,
      ...named,
    });
  });
}
