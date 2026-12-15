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
  onEstimate: (estimate: Date | null | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    pickupEstimateDocument(school, day, studentId),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      onEstimate(
        snapshot.metadata.fromCache
          ? undefined
          : expectedArrival(snapshot.data()),
      );
    },
    onError,
  );
}

export function watchDisplayPickupEstimates(
  school: DocumentReference,
  day: string,
  onEstimates: (estimates: ReadonlyMap<string, Date> | undefined) => void,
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
      const estimates = new Map<string, Date>();
      for (const record of snapshot.docs) {
        const time = expectedArrival(record.data());
        if (time) estimates.set(record.id, time);
      }
      onEstimates(estimates);
    },
    onError,
  );
}

export async function submitPickupEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
  minutes: number,
) {
  await runTransaction(school.firestore, async (transaction) => {
    const activePickup = doc(school, 'activePickups', studentId);
    const existingPickup = await transaction.get(activePickup);
    if (existingPickup.exists() && existingPickup.data().day === day) {
      throw new Error('Cancel the active pickup before setting a countdown.');
    }
    transaction.set(pickupEstimateDocument(school, day, studentId), {
      minutes,
      submittedAt: serverTimestamp(),
    });
  });
}
