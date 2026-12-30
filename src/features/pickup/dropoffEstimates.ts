import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentData,
  type DocumentReference,
} from 'firebase/firestore';
import {
  parseRelationship,
  type RelationshipChoice,
} from './guardianRelationship';
import {
  staffMessages,
  watchMessageReceipt,
  writePrivateMessage,
  type MessageReceipt,
} from './privateMessages';
import { pickupRelationship } from './firebasePickupRequests';

/**
 * Drop-off estimate (owner, 2026-12-27): before check-in a linked parent
 * can send a time, a private message or both. Family and display clients
 * receive times only. Staff read the two collections together.
 */
export const maximumDropoffMinutes = 240;
export const maximumDropoffCharacters = 20;

export function validDropoffMessage(message: string) {
  return (
    Array.from(message).length <= maximumDropoffCharacters &&
    !/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(message)
  );
}

export function dropoffEstimateDocument(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  return doc(school, 'dropoffEstimateDays', day, 'times', studentId);
}

/** A time, a message, or both: a message needs no time (owner, 2026-12-27). */
export type DropoffEstimate = {
  expectedAt?: number;
  arrived?: true;
  relationship: RelationshipChoice;
  message?: string;
  /** A different guardian may report arrival after a message was sent. */
  messageRelationship?: RelationshipChoice;
  /** Administrators only (owner, 2026-12-28). */
  adminOnly?: boolean;
  /** When the message was sent: a reply names it (owner, 2026-12-28). */
  messageAt?: number;
};

export function parseDropoffEstimate(
  data: DocumentData | undefined,
): DropoffEstimate | null {
  const { submittedAt, message } = data ?? {};
  if (!(submittedAt instanceof Timestamp)) return null;
  const timing = parseTime(data);
  const said =
    typeof message === 'string' &&
    message !== '' &&
    validDropoffMessage(message);
  if (!timing && !said) return null;
  return {
    ...(timing ?? { relationship: parseRelationship(data ?? {}) }),
    ...(said && { message }),
    ...(said && data?.adminOnly === true && { adminOnly: true }),
    ...(said && { messageAt: submittedAt.toMillis() }),
  };
}

/** Staff-only documents, including messages from before the time was split out. */
export function dropoffMessageDocument(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  return doc(school, 'dropoffEstimateDays', day, 'records', studentId);
}

export type DropoffTime = {
  arrived?: true;
  expectedAt: number;
  relationship: RelationshipChoice;
};
export type ParentDropoff = {
  arrived?: true;
  expectedAt?: number;
  receipt?: MessageReceipt;
};

function parseTime(data: DocumentData | undefined): DropoffTime | null {
  const { minutes, submittedAt, arrived } = data ?? {};
  if (!(submittedAt instanceof Timestamp)) return null;
  if (arrived === true && minutes === undefined)
    return {
      arrived: true,
      expectedAt: submittedAt.toMillis(),
      relationship: parseRelationship(data ?? {}),
    };
  if (arrived !== undefined || !Number.isInteger(minutes)) return null;
  return {
    expectedAt: submittedAt.toMillis() + minutes * 60_000,
    relationship: parseRelationship(data ?? {}),
  };
}

/** Public arrival times are a separate projection. No message document is fetched. */
export function watchDropoffTimes(
  school: DocumentReference,
  day: string,
  onTimes: (values: ReadonlyMap<string, DropoffTime> | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    collection(school, 'dropoffEstimateDays', day, 'times'),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache) return onTimes(undefined);
      if (snapshot.metadata.hasPendingWrites) return;
      const times = new Map<string, DropoffTime>();
      for (const record of snapshot.docs) {
        const time = parseTime(record.data());
        if (time) times.set(record.id, time);
      }
      onTimes(times);
    },
    onError,
  );
}

/** Only staff subscribe to the original collection, which can contain text. */
export function watchDropoffEstimates(
  school: DocumentReference,
  day: string,
  onEstimates: (
    estimates: ReadonlyMap<string, DropoffEstimate> | undefined,
  ) => void,
  onError: () => void,
  includeAdminOnly = false,
) {
  let times: ReadonlyMap<string, DropoffTime> | undefined;
  let messages: ReadonlyMap<string, DropoffEstimate> | undefined;
  function publish() {
    if (!times || !messages) return onEstimates(undefined);
    const combined = new Map<string, DropoffEstimate>(times);
    for (const [id, message] of messages) {
      const time = times.get(id);
      if (time?.arrived) {
        combined.set(id, {
          ...message,
          ...time,
          messageRelationship: message.relationship,
        });
      } else {
        combined.set(
          id,
          time ? { ...message, expectedAt: time.expectedAt } : message,
        );
      }
    }
    onEstimates(combined);
  }
  const stopTimes = watchDropoffTimes(
    school,
    day,
    (values) => {
      times = values;
      publish();
    },
    onError,
  );
  const stopMessages = onSnapshot(
    staffMessages(school, 'dropoffEstimateDays', day, includeAdminOnly),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache) {
        messages = undefined;
        publish();
        return;
      }
      if (snapshot.metadata.hasPendingWrites) return;
      const next = new Map<string, DropoffEstimate>();
      for (const record of snapshot.docs) {
        const estimate = parseDropoffEstimate(record.data());
        if (estimate) next.set(record.id, estimate);
      }
      messages = next;
      publish();
    },
    onError,
  );
  return () => {
    stopMessages();
    stopTimes();
  };
}

/** Parents see only time and their own receipt, even when the child has several guardians. */
export function watchChildDropoffEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
  onEstimate: (estimate: ParentDropoff | null | undefined) => void,
  onError: () => void,
) {
  let time: DropoffTime | null | undefined;
  let receipt: MessageReceipt | null | undefined;
  function publish() {
    if (time === undefined || receipt === undefined)
      return onEstimate(undefined);
    onEstimate(
      time || receipt
        ? {
            ...(time && { expectedAt: time.expectedAt }),
            ...(time?.arrived && { arrived: true }),
            ...(receipt && { receipt }),
          }
        : null,
    );
  }
  const stopTime = onSnapshot(
    dropoffEstimateDocument(school, day, studentId),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      time = snapshot.metadata.fromCache
        ? undefined
        : parseTime(snapshot.data());
      publish();
    },
    onError,
  );
  const stopReceipt = watchMessageReceipt(
    school,
    'dropoffEstimateDays',
    day,
    studentId,
    (value) => {
      receipt = value;
      publish();
    },
    () => {
      // Another linked guardian's receipt is private; keep the shared time visible.
      receipt = null;
      publish();
    },
  );
  return () => {
    stopTime();
    stopReceipt();
  };
}

/** Resolves once the server has the estimate; never queued offline. */
export async function submitDropoffEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
  guardianUid: string,
  arrival: number | 'arrived',
) {
  if (
    arrival !== 'arrived' &&
    (!Number.isInteger(arrival) ||
      arrival < 1 ||
      arrival > maximumDropoffMinutes)
  )
    throw new RangeError('The drop-off estimate is out of range.');
  const grant = doc(school, 'guardians', studentId, 'grants', guardianUid);
  const record = dropoffEstimateDocument(school, day, studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const grantSnapshot = await transaction.get(grant);
    transaction.set(record, {
      ...pickupRelationship(grantSnapshot.data() ?? {}),
      ...(arrival === 'arrived' ? { arrived: true } : { minutes: arrival }),
      submittedAt: serverTimestamp(),
    });
  });
}

/** Changing a message does not change the arrival time. */
export async function saveDropoffMessage(
  school: DocumentReference,
  day: string,
  studentId: string,
  guardianUid: string,
  expected: ParentDropoff | undefined,
  message: string,
  adminOnly = false,
) {
  const trimmed = message.trim();
  if (!validDropoffMessage(trimmed))
    throw new RangeError('Invalid drop-off message.');
  await writePrivateMessage(
    school,
    'dropoffEstimateDays',
    day,
    studentId,
    guardianUid,
    expected?.receipt,
    trimmed,
    adminOnly,
  );
}

/** Withdrawing a public time leaves the private message alone. */
export async function cancelDropoffEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  const record = dropoffEstimateDocument(school, day, studentId);
  await runTransaction(school.firestore, async (transaction) => {
    if ((await transaction.get(record)).exists()) transaction.delete(record);
  });
}
