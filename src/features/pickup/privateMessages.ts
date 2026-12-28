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
export type MessageReceipt = { submittedAt: number };

export function messageOwnerDocument(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  studentId: string,
) {
  return doc(school, kind, day, 'owners', studentId);
}

/** The sender sees a confirmation timestamp, never the staff document. */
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
      onReceipt(
        snapshot.metadata.fromCache
          ? undefined
          : submittedAt instanceof Timestamp
            ? { submittedAt: submittedAt.toMillis() }
            : null,
      );
    },
    onError,
  );
}

/** Compare the text-free receipt before replacing or withdrawing a message. */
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
    transaction.set(owner, { guardianUid, submittedAt });
  });
}
