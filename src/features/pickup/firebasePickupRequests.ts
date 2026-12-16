import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { studentDisplayLabel } from '../attendance/studentDisplayLabel';
import { studentName } from '../attendance/studentName';
import type { DemoAttendance } from '../attendance/demoAttendance';
import { pickupEstimateDocument } from './firebasePickupEstimates';

export type ActivePickup = {
  studentId: string;
  requestId: string;
  label: string;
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
  const db = school.firestore;
  const request = doc(pickupRequests(school));
  const lock = activePickup(school, studentId);
  const student = doc(school, 'students', studentId);
  await runTransaction(db, async (transaction) => {
    const [existingLock, studentSnapshot] = await Promise.all([
      transaction.get(lock),
      transaction.get(student),
    ]);
    if (existingLock.exists() && existingLock.data().day === day) {
      throw new Error('An active pickup already exists for this student.');
    }
    const data = studentSnapshot.data();
    if (data?.active !== true || typeof data.displayName !== 'string') {
      throw new Error('The student is not active.');
    }
    const label = studentDisplayLabel(
      studentName(data.displayName, data.preferredName),
    );
    transaction.set(request, {
      day,
      studentId,
      guardianUid,
      status: 'arrived',
      arrivedAt: serverTimestamp(),
    });
    transaction.set(lock, {
      day,
      requestId: request.id,
      studentId,
      label,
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

export async function reportPickupCollected(
  school: DocumentReference,
  day: string,
  studentId: string,
  guardianUid: string,
) {
  const lock = activePickup(school, studentId);
  const request = doc(pickupRequests(school));
  const student = doc(school, 'students', studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const [currentLock, studentSnapshot] = await Promise.all([
      transaction.get(lock),
      transaction.get(student),
    ]);
    const data = studentSnapshot.data();
    if (data?.active !== true || typeof data.displayName !== 'string') {
      throw new Error('The student is not active.');
    }
    const existing = currentLock.data();
    const existingRequest =
      existing?.day === day && typeof existing.requestId === 'string'
        ? pickupRequestDocument(school, existing.requestId)
        : undefined;
    const existingRequestSnapshot = existingRequest
      ? await transaction.get(existingRequest)
      : undefined;
    if (existingRequestSnapshot?.data()?.guardianUid !== guardianUid) {
      if (existing?.day === day) {
        throw new Error('The active pickup belongs to another caregiver.');
      }
      transaction.set(request, {
        day,
        studentId,
        guardianUid,
        status: 'reported',
        parentCollectedAt: serverTimestamp(),
      });
      transaction.set(lock, {
        day,
        requestId: request.id,
        studentId,
        label: studentDisplayLabel(
          studentName(data.displayName, data.preferredName),
        ),
        status: 'reported',
        parentCollectedAt: serverTimestamp(),
      });
      return;
    }
    if (
      !existingRequestSnapshot ||
      existingRequestSnapshot.data()?.status !== 'arrived' ||
      existingRequestSnapshot.data()?.parentCollectedAt
    )
      throw new Error('The pickup report is no longer available.');
    transaction.update(existingRequest!, {
      status: 'reported',
      parentCollectedAt: serverTimestamp(),
    });
    transaction.update(lock, {
      status: 'reported',
      parentCollectedAt: serverTimestamp(),
    });
  });
}

export async function replaceArrivalWithEstimate(
  school: DocumentReference,
  day: string,
  studentId: string,
  requestId: string,
  guardianUid: string,
  minutes: number,
) {
  const lock = activePickup(school, studentId);
  const request = pickupRequestDocument(school, requestId);
  const estimate = pickupEstimateDocument(school, day, studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const [currentLock, currentRequest] = await Promise.all([
      transaction.get(lock),
      transaction.get(request),
    ]);
    if (
      !currentLock.exists() ||
      currentLock.data().day !== day ||
      currentLock.data().requestId !== requestId ||
      currentRequest.data()?.status !== 'arrived' ||
      currentRequest.data()?.guardianUid !== guardianUid
    )
      throw new Error('The active pickup cannot be changed.');
    transaction.update(request, {
      status: 'cancelled',
      cancelledAt: serverTimestamp(),
    });
    transaction.delete(lock);
    transaction.set(estimate, {
      minutes,
      submittedAt: serverTimestamp(),
    });
  });
}
