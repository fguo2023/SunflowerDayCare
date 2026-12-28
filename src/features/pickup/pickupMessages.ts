import {
  doc,
  onSnapshot,
  Timestamp,
  type DocumentData,
  type DocumentReference,
} from 'firebase/firestore';
import { validDropoffMessage } from './dropoffEstimates';
import {
  staffMessages,
  watchMessageReceipt,
  writePrivateMessage,
  type MessageReceipt,
} from './privateMessages';
import {
  parseRelationship,
  type RelationshipChoice,
} from './guardianRelationship';

/**
 * Pickup message (owner, 2026-12-28): one message of up to 20 characters
 * per child and day from a linked parent, with or without a countdown.
 * Teachers and the administrator see it; the display does not. Clock-out
 * deletes it. Same text rules as the drop-off message.
 */
export const validPickupMessage = validDropoffMessage;

export function pickupMessageDocument(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  return doc(school, 'pickupMessageDays', day, 'records', studentId);
}

export type PickupMessage = {
  message: string;
  submittedAt: number;
  relationship: RelationshipChoice;
  /** Administrators only (owner, 2026-12-28). */
  adminOnly?: boolean;
};

export function parsePickupMessage(
  data: DocumentData | undefined,
): PickupMessage | null {
  const { message, submittedAt } = data ?? {};
  return typeof message === 'string' &&
    message !== '' &&
    validPickupMessage(message) &&
    submittedAt instanceof Timestamp
    ? {
        message,
        submittedAt: submittedAt.toMillis(),
        relationship: parseRelationship(data ?? {}),
        ...(data?.adminOnly === true && { adminOnly: true }),
      }
    : null;
}

/** Staff: today's pickup messages by student. */
export function watchPickupMessages(
  school: DocumentReference,
  day: string,
  onMessages: (
    messages: ReadonlyMap<string, PickupMessage> | undefined,
  ) => void,
  onError: () => void,
  includeAdminOnly = false,
) {
  return onSnapshot(
    staffMessages(school, 'pickupMessageDays', day, includeAdminOnly),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache) {
        onMessages(undefined);
        return;
      }
      if (snapshot.metadata.hasPendingWrites) return;
      const messages = new Map<string, PickupMessage>();
      for (const record of snapshot.docs) {
        const message = parsePickupMessage(record.data());
        if (message) messages.set(record.id, message);
      }
      onMessages(messages);
    },
    onError,
  );
}

/** The sender watches their own receipt, with a copy of their message. */
export function watchChildPickupMessage(
  school: DocumentReference,
  day: string,
  studentId: string,
  onMessage: (receipt: MessageReceipt | null | undefined) => void,
  onError: () => void,
) {
  return watchMessageReceipt(
    school,
    'pickupMessageDays',
    day,
    studentId,
    onMessage,
    onError,
  );
}

export async function savePickupMessage(
  school: DocumentReference,
  day: string,
  studentId: string,
  guardianUid: string,
  expected: MessageReceipt | undefined,
  message: string,
  adminOnly = false,
) {
  const trimmed = message.trim();
  if (!validPickupMessage(trimmed))
    throw new RangeError('Invalid pickup message.');
  await writePrivateMessage(
    school,
    'pickupMessageDays',
    day,
    studentId,
    guardianUid,
    expected,
    trimmed,
    adminOnly,
  );
}
