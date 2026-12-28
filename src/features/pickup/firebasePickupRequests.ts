import {
  parseRelationship,
  type RelationshipChoice,
} from './guardianRelationship';
import { FirebaseError } from 'firebase/app';
import {
  collection,
  doc,
  getDocFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type DocumentData,
  type DocumentReference,
  type Transaction,
} from 'firebase/firestore';
import { studentDisplayLabel } from '../attendance/studentDisplayLabel';
import { studentName } from '../attendance/studentName';
import type { DemoAttendance } from '../attendance/demoAttendance';
import {
  pickupEstimateDocument,
  pickupEstimateOwnerDocument,
} from './firebasePickupEstimates';

export class PickupAlreadyHandledError extends Error {}

/**
 * Staff: who reported each of today's arrivals, by pickup request. The
 * parent's name lives only here, which the display cannot read.
 */
export function watchPickupGuardians(
  school: DocumentReference,
  day: string,
  onGuardians: (
    guardians: ReadonlyMap<
      string,
      { guardianName: string; relationship: RelationshipChoice }
    >,
  ) => void,
  onError: () => void,
) {
  return onSnapshot(
    query(pickupRequests(school), where('day', '==', day)),
    (snapshot) => {
      if (snapshot.metadata.fromCache) return;
      onGuardians(
        new Map(
          snapshot.docs.flatMap((record) => {
            const data = record.data();
            return typeof data.guardianName === 'string' && data.guardianName
              ? [
                  [
                    record.id,
                    {
                      guardianName: data.guardianName,
                      relationship: parseRelationship(data),
                    },
                  ] as const,
                ]
              : [];
          }),
        ),
      );
    },
    onError,
  );
}

export type SharedPickup = Pick<ActivePickup, 'requestId' | 'status'>;

export type ActivePickup = {
  studentId: string;
  requestId: string;
  label: string;
  /** Who reported the arrival, as their link records it (owner, 2026-12-25). */
  relationship: RelationshipChoice;
  status: 'arrived' | 'reported';
  arrivedAt?: Date;
  parentCollectedAt?: number;
};

export type ParentPickupState = {
  status: 'arrived' | 'collected' | 'completed' | undefined;
  arrivedAt?: Date;
  parentCollectedAt?: number;
  requestId?: string;
};

export function parentPickupStatus(
  pickup: ParentPickupState | undefined,
  attendance: DemoAttendance[string],
  reopenedRequestId: string | undefined,
): ParentPickupState['status'] {
  if (attendance?.clockOut) return 'completed';
  if (
    pickup?.status === 'completed' &&
    pickup.requestId !== undefined &&
    pickup.requestId === reopenedRequestId &&
    attendance?.clockInAt !== undefined
  ) {
    return undefined;
  }
  return pickup?.status;
}

type PickupRequest = {
  day: string;
  studentId: string;
  guardianUid: string;
  status: 'arrived' | 'reported' | 'cancelled' | 'completed';
  arrivedAt?: Timestamp;
  parentCollectedAt?: Timestamp;
  cancelledAt?: Timestamp;
  completedAt?: Timestamp;
};

function activePickups(school: DocumentReference) {
  return collection(school, 'activePickups');
}

function pickupRequests(school: DocumentReference) {
  return collection(school, 'pickupRequests');
}

function activePickup(school: DocumentReference, studentId: string) {
  return doc(activePickups(school), studentId);
}

export function watchSharedPickup(
  school: DocumentReference,
  day: string,
  studentId: string,
  onPickup: (pickup: SharedPickup | undefined) => void,
) {
  return onSnapshot(
    activePickup(school, studentId),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const data = snapshot.data();
      onPickup(
        !snapshot.metadata.fromCache &&
          data?.day === day &&
          typeof data.requestId === 'string' &&
          (data.status === 'arrived' || data.status === 'reported')
          ? { requestId: data.requestId, status: data.status }
          : undefined,
      );
    },
    () => onPickup(undefined),
  );
}

function permissionDenied(error: unknown) {
  return error instanceof FirebaseError && error.code === 'permission-denied';
}

async function readOwnPickupRecord(
  transaction: Transaction,
  record: DocumentReference,
) {
  try {
    return (await transaction.get(record)).data();
  } catch (error) {
    if (permissionDenied(error)) throw new PickupAlreadyHandledError();
    throw error;
  }
}

async function writePickupRequest(
  lock: DocumentReference,
  day: string,
  requestId: string,
  write: (transaction: Transaction) => Promise<void>,
) {
  try {
    await runTransaction(lock.firestore, write);
  } catch (error) {
    if (permissionDenied(error)) {
      const after = (
        await getDocFromServer(lock).catch(() => undefined)
      )?.data();
      if (after?.day === day && after.requestId !== requestId) {
        throw new PickupAlreadyHandledError(
          'An active pickup already exists for this student.',
        );
      }
    }
    throw error;
  }
}

export function pickupRequestDocument(
  school: DocumentReference,
  requestId: string,
) {
  return doc(pickupRequests(school), requestId);
}

function timestampMillis(value: unknown) {
  return value instanceof Timestamp ? value.toMillis() : undefined;
}

export function watchActivePickups(
  school: DocumentReference,
  day: string,
  onPickups: (pickups: ActivePickup[] | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    query(activePickups(school), where('day', '==', day)),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        onPickups(undefined);
        return;
      }
      onPickups(
        snapshot.docs.flatMap((record) => {
          const data = record.data();
          const arrivedAt = timestampMillis(data.arrivedAt);
          const parentCollectedAt = timestampMillis(data.parentCollectedAt);
          if (
            typeof data.requestId !== 'string' ||
            typeof data.label !== 'string' ||
            (data.status !== 'arrived' && data.status !== 'reported') ||
            (arrivedAt === undefined && parentCollectedAt === undefined)
          )
            return [];
          return [
            {
              studentId: record.id,
              requestId: data.requestId,
              label: data.label,
              relationship: parseRelationship(data),
              status: data.status,
              ...(arrivedAt !== undefined && {
                arrivedAt: new Date(arrivedAt),
              }),
              ...(parentCollectedAt !== undefined && { parentCollectedAt }),
            },
          ];
        }),
      );
    },
    onError,
  );
}

export function watchParentPickupStates(
  school: DocumentReference,
  uid: string,
  day: string,
  onStates: (
    states: ReadonlyMap<string, ParentPickupState> | undefined,
  ) => void,
  onError: () => void,
) {
  return onSnapshot(
    query(pickupRequests(school), where('guardianUid', '==', uid)),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        onStates(undefined);
        return;
      }
      const latest = new Map<
        string,
        { arrivedAt: number; state: ParentPickupState }
      >();
      for (const record of snapshot.docs) {
        const data = record.data() as PickupRequest;
        if (data.day !== day || data.guardianUid !== uid) continue;
        const arrivedAt =
          timestampMillis(data.arrivedAt) ??
          timestampMillis(data.parentCollectedAt);
        if (arrivedAt === undefined) continue;
        const previous = latest.get(data.studentId);
        if (previous && previous.arrivedAt > arrivedAt) continue;
        const parentCollectedAt = timestampMillis(data.parentCollectedAt);
        latest.set(data.studentId, {
          arrivedAt,
          state: {
            status:
              data.status === 'completed'
                ? 'completed'
                : parentCollectedAt !== undefined
                  ? 'collected'
                  : data.status === 'arrived'
                    ? 'arrived'
                    : undefined,
            ...(timestampMillis(data.arrivedAt) !== undefined && {
              arrivedAt: new Date(timestampMillis(data.arrivedAt)!),
            }),
            ...(parentCollectedAt !== undefined && { parentCollectedAt }),
            requestId: record.id,
          },
        });
      }
      onStates(new Map([...latest].map(([id, value]) => [id, value.state])));
    },
    onError,
  );
}

export async function hasPickupReopened(
  school: DocumentReference,
  day: string,
  studentId: string,
  requestId: string,
) {
  const request = pickupRequestDocument(school, requestId);
  const attendance = doc(
    school,
    'displayAttendanceDays',
    day,
    'records',
    studentId,
  );
  return runTransaction(school.firestore, async (transaction) => {
    const [pickup, status] = await Promise.all([
      transaction.get(request),
      transaction.get(attendance),
    ]);
    return (
      pickup.data()?.day === day &&
      pickup.data()?.studentId === studentId &&
      pickup.data()?.status === 'completed' &&
      status.data()?.status === 'checkedIn'
    );
  });
}

export async function submitPickupArrival(
  school: DocumentReference,
  day: string,
  studentId: string,
  guardianUid: string,
) {
  const request = doc(pickupRequests(school));
  const lock = activePickup(school, studentId);
  const student = doc(school, 'students', studentId);
  const member = doc(school, 'members', guardianUid);
  const grant = doc(school, 'guardians', studentId, 'grants', guardianUid);
  await writePickupRequest(lock, day, request.id, async (transaction) => {
    const [existingLock, studentSnapshot, memberSnapshot, grantSnapshot] =
      await Promise.all([
        transaction.get(lock),
        transaction.get(student),
        transaction.get(member),
        transaction.get(grant),
      ]);
    if (existingLock.exists() && existingLock.data().day === day) {
      throw new PickupAlreadyHandledError(
        'An active pickup already exists for this student.',
      );
    }
    const data = studentSnapshot.data();
    if (data?.active !== true || typeof data.displayName !== 'string') {
      throw new Error('The student is not active.');
    }
    const label = studentDisplayLabel(
      studentName(data.displayName, data.preferredName),
    );
    // Staff see who reported the arrival; the rules check both copies. The
    // display's shared lock gets the relationship only, never the name.
    const relationship = pickupRelationship(grantSnapshot.data() ?? {});
    transaction.set(request, {
      day,
      studentId,
      guardianUid,
      guardianName: memberSnapshot.data()?.displayName ?? '',
      ...relationship,
      status: 'arrived',
      arrivedAt: serverTimestamp(),
    });
    transaction.set(lock, {
      day,
      requestId: request.id,
      studentId,
      label,
      ...relationship,
      status: 'arrived',
      arrivedAt: serverTimestamp(),
    });
  });
  return request.id;
}

export async function cancelPickupArrival(
  school: DocumentReference,
  studentId: string,
  requestId: string,
  guardianUid: string,
) {
  const lock = activePickup(school, studentId);
  const request = pickupRequestDocument(school, requestId);
  await runTransaction(school.firestore, async (transaction) => {
    const [currentLock, currentRequest] = await Promise.all([
      transaction.get(lock),
      transaction.get(request),
    ]);
    if (
      !currentLock.exists() ||
      currentLock.data().requestId !== requestId ||
      currentRequest.data()?.status !== 'arrived' ||
      currentRequest.data()?.guardianUid !== guardianUid
    )
      throw new Error('The pickup request is no longer active.');
    transaction.update(request, {
      status: 'cancelled',
      cancelledAt: serverTimestamp(),
    });
    transaction.delete(lock);
  });
}

// Snapshot the relationship on the student-specific link at submission.
export function pickupRelationship(grantData: DocumentData) {
  return {
    relationship:
      typeof grantData.relationship === 'string'
        ? grantData.relationship
        : 'guardian',
    relationshipNote:
      typeof grantData.relationshipNote === 'string'
        ? grantData.relationshipNote
        : '',
  };
}

export async function submitPickupEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
  guardianUid: string,
  minutes: number,
) {
  const lock = activePickup(school, studentId);
  const estimate = pickupEstimateDocument(school, day, studentId);
  const owner = pickupEstimateOwnerDocument(school, day, studentId);
  const grant = doc(school, 'guardians', studentId, 'grants', guardianUid);
  try {
    await runTransaction(school.firestore, async (transaction) => {
      const [lockSnapshot, estimateSnapshot, grantSnapshot] = await Promise.all(
        [
          transaction.get(lock),
          transaction.get(estimate),
          transaction.get(grant),
        ],
      );
      const currentLock = lockSnapshot.data();
      const claimed = estimateSnapshot.data()?.claimed === true;
      if (
        claimed &&
        (await readOwnPickupRecord(transaction, owner))?.guardianUid !==
          guardianUid
      )
        throw new PickupAlreadyHandledError();
      if (currentLock?.day === day) {
        if (
          currentLock.status !== 'arrived' ||
          typeof currentLock.requestId !== 'string'
        )
          throw new PickupAlreadyHandledError(
            'The active pickup cannot be changed.',
          );

        const request = pickupRequestDocument(school, currentLock.requestId);
        const currentRequest = await readOwnPickupRecord(transaction, request);
        if (
          currentRequest?.status !== 'arrived' ||
          currentRequest.guardianUid !== guardianUid ||
          currentRequest.day !== day ||
          currentRequest.studentId !== studentId
        )
          throw new PickupAlreadyHandledError();

        transaction.update(request, {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
        });
        transaction.delete(lock);
      }
      if (!claimed) transaction.set(owner, { guardianUid });
      transaction.set(estimate, {
        ...pickupRelationship(grantSnapshot.data() ?? {}),
        minutes,
        submittedAt: serverTimestamp(),
        claimed: true,
      });
    });
  } catch (error) {
    if (permissionDenied(error)) {
      const current = await getDocFromServer(estimate).catch(() => undefined);
      if (
        current?.data()?.claimed === true &&
        (await getDocFromServer(owner).then(() => false, permissionDenied))
      ) {
        throw new PickupAlreadyHandledError();
      }
    }
    throw error;
  }
}
