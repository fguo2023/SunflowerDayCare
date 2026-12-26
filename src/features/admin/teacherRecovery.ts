import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
  type Transaction,
} from 'firebase/firestore';

export type RecoveryTarget = {
  requestId?: string;
  teacherId: string;
};

export function newTeacherRecoveryRequest(school: DocumentReference) {
  return doc(collection(school, 'teacherRecoveryRequests'));
}

export async function submitTeacherRecoveryRequest(
  request: DocumentReference,
  name: string,
  message: string,
) {
  const displayName = name.trim();
  const text = message.trim();
  if (!displayName || displayName.length > 100 || text.length > 240)
    throw new Error('Invalid request.');
  // A transaction never queues an offline message. The sender cannot read the inbox.
  await runTransaction(request.firestore, async (transaction) => {
    transaction.set(request, {
      displayName,
      message: text,
      status: 'pending',
      submittedAt: serverTimestamp(),
    });
  });
}

// Commit the link to the new account in the same transaction that grants access.
// A second reviewer must never grant another account for the same request.
export async function linkRecoveryAccount(
  transaction: Transaction,
  school: DocumentReference,
  actorUid: string,
  target: RecoveryTarget,
  newUid: string,
  name: string,
) {
  const roster = await transaction.get(
    doc(school, 'teacherRoster', target.teacherId),
  );
  const data = roster.data();
  if (data?.accessAccount !== true || data.displayName !== name)
    throw new Error('Teacher has changed.');
  // Carry the current private note across, including concurrent edits and clears.
  const note = typeof data.note === 'string' ? data.note : undefined;
  if (!target.requestId) return note;
  const request = doc(school, 'teacherRecoveryRequests', target.requestId);
  const [submission, member] = await Promise.all([
    transaction.get(request),
    transaction.get(doc(school, 'members', target.teacherId)),
  ]);
  if (
    submission.data()?.status !== 'pending' ||
    data.active === false ||
    member.data()?.role !== 'TEACHER' ||
    member.data()?.active !== true
  )
    throw new Error('Request or teacher is no longer available.');
  transaction.update(request, {
    status: 'issued',
    teacherUid: target.teacherId,
    newUid,
    issuedAt: serverTimestamp(),
    issuedBy: actorUid,
  });
  return note;
}

export async function closeRecoveryRequest(
  school: DocumentReference,
  id: string,
  actorUid: string,
  status: 'completed' | 'dismissed',
) {
  const request = doc(school, 'teacherRecoveryRequests', id);
  await runTransaction(school.firestore, async (transaction) => {
    const current = await transaction.get(request);
    if (
      current.data()?.status !== (status === 'completed' ? 'issued' : 'pending')
    )
      throw new Error('Request has changed.');
    transaction.update(request, {
      status,
      closedBy: actorUid,
      closedAt: serverTimestamp(),
    });
  });
}
