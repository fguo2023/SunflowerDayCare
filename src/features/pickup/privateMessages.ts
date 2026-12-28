import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentData,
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
  /** The school's one reply to this message (owner, 2026-12-28). */
  reply?: string;
  /** A teacher or administrator tapped Read on it (owner, 2026-12-28). */
  seen?: boolean;
};

/**
 * A teacher or administrator may answer a message once, in up to 20
 * characters (owner, 2026-12-28). The reply names the message it answers by
 * its time, so a changed message never shows an old reply.
 */
export type MessageReply = {
  reply: string;
  repliedAt: number;
  messageAt: number;
};
export const maximumReplyCharacters = 20;

export function validReply(reply: string) {
  return (
    reply.trim() !== '' &&
    Array.from(reply).length <= maximumReplyCharacters &&
    !/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(reply)
  );
}

export class AlreadyRepliedError extends Error {}

export function messageReplyDocument(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  studentId: string,
) {
  return doc(school, kind, day, 'replies', studentId);
}

/** Staff marked the message read (owner, 2026-12-28). */
export function messageSeenDocument(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  studentId: string,
) {
  return doc(school, kind, day, 'seen', studentId);
}

function parseSeen(data: DocumentData | undefined): number | null {
  const messageAt: unknown = data?.messageAt;
  return messageAt instanceof Timestamp ? messageAt.toMillis() : null;
}

/**
 * Staff tell the sender the message was read. Resolves only once the server
 * has it; nothing is queued offline. A changed message is not marked.
 */
export async function markMessageSeen(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  studentId: string,
  actorUid: string,
  messageAt: number,
) {
  const record = doc(school, kind, day, 'records', studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const message = await transaction.get(record);
    const submittedAt = message.get('submittedAt');
    if (
      !(submittedAt instanceof Timestamp) ||
      submittedAt.toMillis() !== messageAt
    )
      throw new Error('The message has changed.');
    transaction.set(messageSeenDocument(school, kind, day, studentId), {
      seenAt: serverTimestamp(),
      seenBy: actorUid,
      adminOnly: message.get('adminOnly') === true,
      messageAt: submittedAt,
    });
  });
}

function parseReply(data: DocumentData | undefined): MessageReply | null {
  const { reply, repliedAt, messageAt } = data ?? {};
  return typeof reply === 'string' &&
    validReply(reply) &&
    repliedAt instanceof Timestamp &&
    messageAt instanceof Timestamp
    ? {
        reply,
        repliedAt: repliedAt.toMillis(),
        messageAt: messageAt.toMillis(),
      }
    : null;
}

/** Staff: today's replies by student, filtered like the messages. */
export function watchStaffReplies(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  includeAdminOnly: boolean,
  onReplies: (replies: ReadonlyMap<string, MessageReply> | undefined) => void,
) {
  const replies = collection(school, kind, day, 'replies');
  return onSnapshot(
    includeAdminOnly
      ? replies
      : query(replies, where('adminOnly', '==', false)),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache) return onReplies(undefined);
      if (snapshot.metadata.hasPendingWrites) return;
      const next = new Map<string, MessageReply>();
      for (const document of snapshot.docs) {
        const reply = parseReply(document.data());
        if (reply) next.set(document.id, reply);
      }
      onReplies(next);
    },
    () => onReplies(undefined),
  );
}

/**
 * Staff answer the message as it is now. Resolves only once the server has
 * the reply; a second reply to the same message is refused.
 */
export async function replyToMessage(
  school: DocumentReference,
  kind: MessageDay,
  day: string,
  studentId: string,
  actorUid: string,
  messageAt: number,
  reply: string,
) {
  const trimmed = reply.trim();
  if (!validReply(trimmed)) throw new RangeError('Invalid reply.');
  const record = doc(school, kind, day, 'records', studentId);
  const replyDocument = messageReplyDocument(school, kind, day, studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const message = await transaction.get(record);
    const submittedAt = message.get('submittedAt');
    if (
      !(submittedAt instanceof Timestamp) ||
      submittedAt.toMillis() !== messageAt
    )
      throw new Error('The message has changed.');
    if ((await transaction.get(replyDocument)).exists())
      throw new AlreadyRepliedError('The message already has a reply.');
    transaction.set(replyDocument, {
      reply: trimmed,
      repliedAt: serverTimestamp(),
      repliedBy: actorUid,
      adminOnly: message.get('adminOnly') === true,
      messageAt: submittedAt,
    });
  });
}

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
  let receipt: MessageReceipt | null | undefined;
  let reply: MessageReply | null | undefined;
  let stopReply: (() => void) | undefined;
  // The time of the message staff marked read, if any.
  let seenAt: number | null | undefined;
  let stopSeen: (() => void) | undefined;
  function publish() {
    if (!receipt) return onReceipt(receipt);
    // Wait for the reply and the read mark, so one already there is not
    // taken for a new one.
    if (reply === undefined || seenAt === undefined) return;
    // A reply or read mark for an earlier message is not shown.
    const answered = reply && reply.messageAt === receipt.submittedAt;
    onReceipt({
      ...receipt,
      ...(answered ? { reply: reply!.reply } : {}),
      ...(seenAt === receipt.submittedAt ? { seen: true } : {}),
    });
  }
  function followSeen() {
    if (receipt && !stopSeen)
      stopSeen = onSnapshot(
        messageSeenDocument(school, kind, day, studentId),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.fromCache) return;
          seenAt = parseSeen(snapshot.data());
          publish();
        },
        () => {
          // Without the read mark the message still shows.
          seenAt = null;
          publish();
        },
      );
    else if (!receipt && stopSeen) {
      stopSeen();
      stopSeen = undefined;
      seenAt = undefined;
    }
  }
  // The sender reads the reply only while their receipt exists.
  function followReply() {
    if (receipt && !stopReply)
      stopReply = onSnapshot(
        messageReplyDocument(school, kind, day, studentId),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.fromCache) return;
          reply = parseReply(snapshot.data());
          publish();
        },
        () => {
          // Without the reply the message still shows.
          reply = null;
          publish();
        },
      );
    else if (!receipt && stopReply) {
      stopReply();
      stopReply = undefined;
      reply = undefined;
    }
  }
  const stopReceipt = onSnapshot(
    messageOwnerDocument(school, kind, day, studentId),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const submittedAt = snapshot.get('submittedAt');
      const message: unknown = snapshot.get('message');
      receipt = snapshot.metadata.fromCache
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
          : null;
      followReply();
      followSeen();
      publish();
    },
    onError,
  );
  return () => {
    stopReceipt();
    stopReply?.();
    stopSeen?.();
  };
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
    // A reply and a read mark belong to one message: they go when the
    // message changes.
    const reply = messageReplyDocument(school, kind, day, studentId);
    const seen = messageSeenDocument(school, kind, day, studentId);
    if (!message) {
      if (receipt.exists()) {
        transaction.delete(record);
        transaction.delete(owner);
        transaction.delete(reply);
        transaction.delete(seen);
      }
      return;
    }
    // Every read comes before the first write.
    const grantSnapshot = await transaction.get(grant);
    if (receipt.exists()) {
      transaction.delete(reply);
      transaction.delete(seen);
    }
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
    transaction.delete(messageReplyDocument(school, kind, day, studentId));
    transaction.delete(messageSeenDocument(school, kind, day, studentId));
  });
}
