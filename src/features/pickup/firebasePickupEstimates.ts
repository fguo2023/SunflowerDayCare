import {
  collection,
  doc,
  onSnapshot,
  query,
  Timestamp,
  where,
  type DocumentData,
  type DocumentReference,
} from 'firebase/firestore';
import {
  parseRelationship,
  type RelationshipChoice,
} from './guardianRelationship';
import { pickupEstimateFromMinutes } from './schoolPickupTime';

export const maximumPickupMinutes = 1_440;

function pickupEstimates(school: DocumentReference, day: string) {
  return collection(school, 'pickupEstimateDays', day, 'records');
}

export function pickupEstimateDocument(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  return doc(pickupEstimates(school, day), studentId);
}

export function pickupEstimateOwnerDocument(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  return doc(school, 'pickupEstimateDays', day, 'owners', studentId);
}

export function watchOwnPickupEstimates(
  school: DocumentReference,
  day: string,
  uid: string,
  onOwners: (owners: ReadonlySet<string> | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    query(
      collection(school, 'pickupEstimateDays', day, 'owners'),
      where('guardianUid', '==', uid),
    ),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      onOwners(
        snapshot.metadata.fromCache
          ? undefined
          : new Set(snapshot.docs.map(({ id }) => id)),
      );
    },
    onError,
  );
}

export type PickupEstimate = { expectedAt: Date; claimed: boolean };

function expectedArrival(data?: DocumentData) {
  const { minutes, submittedAt } = data ?? {};
  return Number.isInteger(minutes) && submittedAt instanceof Timestamp
    ? pickupEstimateFromMinutes(minutes, submittedAt.toMillis())
    : null;
}

export function watchPickupEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
  onEstimate: (estimate: PickupEstimate | null | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    pickupEstimateDocument(school, day, studentId),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const data = snapshot.data();
      const expectedAt = expectedArrival(data);
      onEstimate(
        snapshot.metadata.fromCache
          ? undefined
          : expectedAt
            ? {
                expectedAt,
                claimed: data?.claimed === true,
              }
            : null,
      );
    },
    onError,
  );
}

export type DisplayPickupEstimate = {
  expectedAt: Date;
  relationship: RelationshipChoice;
};

export function watchDisplayPickupEstimates(
  school: DocumentReference,
  day: string,
  onEstimates: (
    estimates: ReadonlyMap<string, DisplayPickupEstimate> | undefined,
  ) => void,
  onError: () => void,
) {
  return onSnapshot(
    pickupEstimates(school, day),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache) {
        onEstimates(undefined);
        return;
      }
      const estimates = new Map<string, DisplayPickupEstimate>();
      for (const record of snapshot.docs) {
        const data = record.data();
        const expectedAt = expectedArrival(data);
        if (expectedAt)
          estimates.set(record.id, {
            expectedAt,
            relationship: parseRelationship(data),
          });
      }
      onEstimates(estimates);
    },
    onError,
  );
}
