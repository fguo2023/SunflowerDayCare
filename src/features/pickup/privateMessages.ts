import {
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { pickupRelationship } from './firebasePickupRequests';

export type MessageDay = 'dropoffEstimateDays' | 'pickupMessageDays';
/** The sender's own copy of the text (owner, 2026-12-28); only they read it. */
export type MessageReceipt = { submittedAt: number; message?: string };

export function messageOwnerDocument(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  studentId: string,
) {
  return doc(school, kind, day, 'owners', studentId);
}

/** The sender reads their own receipt with a copy of the text, never the
 * staff document. Another guardian of the child cannot read it. */
export function watchMessageReceipt(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  studentId: string,
  onReceipt: (receipt: MessageReceipt | null | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    messageOwnerDocument(school, kind, day, studentId),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const submittedAt = snapshot.get('submittedAt');
      const message: unknown = snapshot.get('message');
      onReceipt(
        snapshot.metadata.fromCache
          ? undefined
          : submittedAt instanceof Timestamp
            ? {
                submittedAt: submittedAt.toMillis(),
                ...(typeof message === 'string' && message !== ''
                  ? { message }
                  : {}),
              }
            : null,
      );
    },
    onError,
  );
}

/** Compare the receipt's time before replacing or withdrawing a message. */
export async function writePrivateMessage(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  studentId: string,
  guardianUid: string,
  expected: MessageReceipt | undefined,
  message: string,
) {
  const owner = messageOwnerDocument(school, kind, day, studentId);
  const record = doc(school, kind, day, 'records', studentId);
  const grant = doc(school, 'guardians', studentId, 'grants', guardianUid);
  await runTransaction(school.firestore, async (transaction) => {
    const receipt = await transaction.get(owner);
    const sentAt = receipt.get('submittedAt');
    if (
      receipt.exists() !== (expected !== undefined) ||
      (receipt.exists() &&
        (!(sentAt instanceof Timestamp) ||
          sentAt.toMillis() !== expected?.submittedAt))
    )
      throw new Error('The message has changed.');
    if (!message) {
      if (receipt.exists()) {
        transaction.delete(record);
        transaction.delete(owner);
      }
      return;
    }
    const grantSnapshot = await transaction.get(grant);
    const submittedAt = serverTimestamp();
    transaction.set(record, {
      ...pickupRelationship(grantSnapshot.data() ?? {}),
      message,
      submittedAt,
    });
    transaction.set(owner, { guardianUid, submittedAt, message });
  });
}
