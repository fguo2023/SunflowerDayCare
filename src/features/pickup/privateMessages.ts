import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { pickupRelationship } from './firebasePickupRequests';

export type MessageDay = 'dropoffEstimateDays' | 'pickupMessageDays';
/** The sender's own copy of the text (owner, 2026-12-28); only they read it. */
export type MessageReceipt = {
  submittedAt: number;
  message?: string;
  /** The parent chose administrators only (owner, 2026-12-28). */
  adminOnly?: boolean;
};

/**
 * Staff read today's messages. Teachers may only query messages not marked
 * for administrators, which the rules enforce (owner, 2026-12-28).
 */
export function staffMessages(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  includeAdminOnly: boolean,
) {
  const records = collection(school, kind, day, 'records');
  return includeAdminOnly
    ? records
    : query(records, where('adminOnly', '==', false));
}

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
                ...(snapshot.get('adminOnly') === true
                  ? { adminOnly: true }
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
  adminOnly = false,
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
      adminOnly,
      submittedAt,
    });
    transaction.set(owner, { guardianUid, submittedAt, message, adminOnly });
  });
}

/**
 * Staff delete a message for everyone (owner, 2026-12-28): the staff text
 * and the sender's receipt go together. Resolves only once the server has
 * it; a transaction is never queued offline.
 */
export async function deletePrivateMessage(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  studentId: string,
) {
  await runTransaction(school.firestore, async (transaction) => {
    transaction.delete(doc(school, kind, day, 'records', studentId));
    transaction.delete(messageOwnerDocument(school, kind, day, studentId));
  });
}
