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
import { pickupRelationship } from './firebasePickupRequests';

/**
 * Drop-off estimate (owner, 2026-12-27): before check-in a linked parent
 * tells staff how many minutes until arrival. Only the attendance list
 * shows it, with no display or voice; check-in deletes it.
 */
export const maximumDropoffMinutes = 240;

export function dropoffEstimateDocument(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  return doc(school, 'dropoffEstimateDays', day, 'records', studentId);
}

export type DropoffEstimate = {
  expectedAt: number;
  guardianUid: string;
  relationship: RelationshipChoice;
};

export function parseDropoffEstimate(
  data: DocumentData | undefined,
): DropoffEstimate | null {
  const { minutes, submittedAt, guardianUid } = data ?? {};
  if (
    !Number.isInteger(minutes) ||
    !(submittedAt instanceof Timestamp) ||
    typeof guardianUid !== 'string'
  )
    return null;
  return {
    expectedAt: submittedAt.toMillis() + (minutes as number) * 60_000,
    guardianUid,
    relationship: parseRelationship(data ?? {}),
  };
}

/** Staff: today's estimates by student. */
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
  await runTransaction(school.firestore, async (transaction) => {
    const grantSnapshot = await transaction.get(grant);
    transaction.set(dropoffEstimateDocument(school, day, studentId), {
      ...pickupRelationship(grantSnapshot.data() ?? {}),
      minutes,
      submittedAt: serverTimestamp(),
      guardianUid,
    });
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
