import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';

/**
 * Ready for pickup (owner, 2026-12-27): staff mark a checked-in child ready
 * and a linked parent sees it when opening the app. A notice only: it is
 * never proof for a handoff, and staff still check the adult in person.
 * Clock-out deletes it. There is no push on the Spark plan.
 */
export function pickupReadyDocument(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  return doc(school, 'pickupReadyDays', day, 'records', studentId);
}

function readyAt(data: unknown) {
  const at = (data as { readyAt?: unknown } | undefined)?.readyAt;
  return at instanceof Timestamp ? at.toMillis() : null;
}

/** Staff: when each child on today's list was marked ready. */
export function watchPickupReady(
  school: DocumentReference,
  day: string,
  onReady: (ready: ReadonlyMap<string, number> | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    collection(school, 'pickupReadyDays', day, 'records'),
    { includeMetadataChanges: true },
    (snapshot) => {
      // Only what the server confirmed.
      if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) {
        if (snapshot.metadata.fromCache) onReady(undefined);
        return;
      }
      const ready = new Map<string, number>();
      for (const record of snapshot.docs) {
        const at = readyAt(record.data());
        if (at !== null) ready.set(record.id, at);
      }
      onReady(ready);
    },
    onError,
  );
}

/** Parent: when one linked child was marked ready, or null. */
export function watchChildPickupReady(
  school: DocumentReference,
  day: string,
  studentId: string,
  onReady: (at: number | null | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    pickupReadyDocument(school, day, studentId),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      onReady(
        snapshot.metadata.fromCache ? undefined : readyAt(snapshot.data()),
      );
    },
    onError,
  );
}

export class NotCheckedInError extends Error {
  override name = 'NotCheckedInError';
}

/** Marks a checked-in child ready; resolves once the server has it. */
export async function markPickupReady(
  school: DocumentReference,
  day: string,
  studentId: string,
  actorUid: string,
) {
  const record = doc(school, 'attendanceDays', day, 'records', studentId);
  const ready = pickupReadyDocument(school, day, studentId);
  // A transaction, so nothing is queued offline.
  await runTransaction(school.firestore, async (transaction) => {
    const [attendance, current] = await Promise.all([
      transaction.get(record),
      transaction.get(ready),
    ]);
    const data = attendance.data();
    if (!data?.clockInAt || data.clockOutAt) throw new NotCheckedInError();
    if (current.exists()) return;
    transaction.set(ready, { readyAt: serverTimestamp(), readyBy: actorUid });
  });
}

export async function clearPickupReady(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  await runTransaction(school.firestore, async (transaction) => {
    transaction.delete(pickupReadyDocument(school, day, studentId));
  });
}
