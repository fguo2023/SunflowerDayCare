import {
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import { validSchoolName } from './schoolName';

/** An administrator's pending request for the owner to open another school. */
export type SchoolRequest = { name: string; requestedAt?: Date };

function requestRef(db: Firestore, uid: string) {
  return doc(db, 'schoolRequests', uid);
}

/**
 * Watches the account's request: null when there is none, undefined while
 * loading or when the server has not answered (cached data is not shown).
 */
export function watchSchoolRequest(
  db: Firestore,
  uid: string,
  onRequest: (request: SchoolRequest | null | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    requestRef(db, uid),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
        onRequest(undefined);
        return;
      }
      const data = snapshot.data();
      if (!data) {
        onRequest(null);
        return;
      }
      const name: unknown = data.name;
      const at: unknown = data.requestedAt;
      onRequest({
        name: typeof name === 'string' ? name : '',
        requestedAt:
          at && typeof (at as { toDate?: unknown }).toDate === 'function'
            ? (at as { toDate: () => Date }).toDate()
            : undefined,
      });
    },
    onError,
  );
}

/**
 * Sends the request. A transaction fails at once when offline, so the
 * request is never queued; it resolves only after the server accepts it.
 */
export async function requestSchool(
  from: DocumentReference,
  uid: string,
  value: string,
) {
  const name = value.trim();
  if (!validSchoolName(name)) throw new Error('Invalid school name.');
  const ref = requestRef(from.firestore, uid);
  await runTransaction(from.firestore, async (transaction) => {
    if ((await transaction.get(ref)).exists()) {
      throw new Error('A request is already pending.');
    }
    transaction.set(ref, {
      name,
      requestedFrom: from.id,
      requestedAt: serverTimestamp(),
    });
  });
}

/** Withdraws the request; like sending, it is never queued offline. */
export function withdrawSchoolRequest(db: Firestore, uid: string) {
  const ref = requestRef(db, uid);
  return runTransaction(db, async (transaction) => {
    if ((await transaction.get(ref)).exists()) transaction.delete(ref);
  });
}
