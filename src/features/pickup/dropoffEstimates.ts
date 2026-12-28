import {
  collection,
  deleteField,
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
import { pickupRelationship } from './firebasePickupRequests';

/**
 * Drop-off estimate (owner, 2026-12-27): before check-in a linked parent
 * tells staff how many minutes until arrival. The teacher and administrator
 * attendance lists and the display show it, with no voice; check-in
 * deletes the estimate and optional message together.
 */
export const maximumDropoffMinutes = 240;
export const maximumDropoffCharacters = 10;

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
  return doc(school, 'dropoffEstimateDays', day, 'records', studentId);
}

export type DropoffEstimate = {
  expectedAt: number;
  relationship: RelationshipChoice;
  message?: string;
};

export function parseDropoffEstimate(
  data: DocumentData | undefined,
): DropoffEstimate | null {
  const { minutes, submittedAt, message } = data ?? {};
  if (!Number.isInteger(minutes) || !(submittedAt instanceof Timestamp))
    return null;
  return {
    expectedAt: submittedAt.toMillis() + (minutes as number) * 60_000,
    relationship: parseRelationship(data ?? {}),
    ...(typeof message === 'string' &&
      validDropoffMessage(message) && {
        message,
      }),
  };
}

/** Staff and the display: today's estimates by student. */
export function watchDropoffEstimates(
  school: DocumentReference,
  day: string,
  onEstimates: (
    estimates: ReadonlyMap<string, DropoffEstimate> | undefined,
  ) => void,
  onError: () => void,
) {
  return onSnapshot(
    collection(school, 'dropoffEstimateDays', day, 'records'),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache) {
        onEstimates(undefined);
        return;
      }
      if (snapshot.metadata.hasPendingWrites) return;
      const estimates = new Map<string, DropoffEstimate>();
      for (const record of snapshot.docs) {
        const estimate = parseDropoffEstimate(record.data());
        if (estimate) estimates.set(record.id, estimate);
      }
      onEstimates(estimates);
    },
    onError,
  );
}

/** Parent: one linked child's estimate, or null. */
export function watchChildDropoffEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
  onEstimate: (estimate: DropoffEstimate | null | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    dropoffEstimateDocument(school, day, studentId),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      onEstimate(
        snapshot.metadata.fromCache
          ? undefined
          : parseDropoffEstimate(snapshot.data()),
      );
    },
    onError,
  );
}

/** Resolves once the server has the estimate; never queued offline. */
export async function submitDropoffEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
  guardianUid: string,
  minutes: number,
) {
  if (
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > maximumDropoffMinutes
  )
    throw new RangeError('The drop-off estimate is out of range.');
  const grant = doc(school, 'guardians', studentId, 'grants', guardianUid);
  const record = dropoffEstimateDocument(school, day, studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const [grantSnapshot, previous] = await Promise.all([
      transaction.get(grant),
      transaction.get(record),
    ]);
    const relationship = pickupRelationship(grantSnapshot.data() ?? {});
    const estimate = parseDropoffEstimate(previous.data());
    // A time change keeps the message only for the same relationship.
    const keepMessage =
      estimate?.relationship.relationship === relationship.relationship &&
      estimate.relationship.relationshipNote === relationship.relationshipNote;
    transaction.set(record, {
      ...relationship,
      ...(keepMessage && estimate.message && { message: estimate.message }),
      minutes,
      submittedAt: serverTimestamp(),
    });
  });
}

/** Update only the message. Re-sending the minutes would restart the timer. */
export async function saveDropoffMessage(
  school: DocumentReference,
  day: string,
  studentId: string,
  estimate: DropoffEstimate,
  message: string,
) {
  const trimmed = message.trim();
  if (!validDropoffMessage(trimmed))
    throw new RangeError('Invalid drop-off message.');
  const record = dropoffEstimateDocument(school, day, studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const current = parseDropoffEstimate(
      (await transaction.get(record)).data(),
    );
    if (
      current?.expectedAt !== estimate.expectedAt ||
      current.message !== estimate.message
    )
      throw new Error('The drop-off estimate changed.');
    transaction.update(record, { message: trimmed || deleteField() });
  });
}

export async function cancelDropoffEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  await runTransaction(school.firestore, async (transaction) => {
    transaction.delete(dropoffEstimateDocument(school, day, studentId));
  });
}
