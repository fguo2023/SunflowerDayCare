import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { pickupEstimateDocument } from '../pickup/firebasePickupEstimates';
import type { DemoAttendance } from './demoAttendance';

function attendanceRecords(school: DocumentReference, day: string) {
  return collection(school, 'attendanceDays', day, 'records');
}

export function watchAttendance(
  school: DocumentReference,
  day: string,
  onRecords: (records: DemoAttendance | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    attendanceRecords(school, day),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        onRecords(undefined);
        return;
      }
      onRecords(
        Object.fromEntries(
          snapshot.docs.map((record) => {
            const data = record.data();
            return [
              record.id,
              {
                firstClockInAt: data.firstClockInAt.toMillis(),
                clockInAt: data.clockInAt.toMillis(),
                clockOut: data.clockOutAt
                  ? { at: data.clockOutAt.toMillis(), method: 'manual' }
                  : undefined,
              },
            ];
          }),
        ),
      );
    },
    onError,
  );
}

export async function saveAttendance(
  school: DocumentReference,
  day: string,
  studentId: string,
  action: 'in' | 'out',
  expected: DemoAttendance[string],
) {
  const record = doc(attendanceRecords(school, day), studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const current = (await transaction.get(record)).data();
    if (
      current?.clockInAt.toMillis() !== expected?.clockInAt ||
      current?.clockOutAt?.toMillis() !== expected?.clockOut?.at
    ) {
      throw new Error('Attendance changed before this action.');
    }

    if (action === 'out' && current && !current.clockOutAt) {
      transaction.update(record, { clockOutAt: serverTimestamp() });
      transaction.delete(pickupEstimateDocument(school, day, studentId));
    } else if (action === 'in' && (!current || current.clockOutAt)) {
      transaction.set(record, {
        firstClockInAt: current?.firstClockInAt ?? serverTimestamp(),
        clockInAt: serverTimestamp(),
        clockOutAt: null,
      });
    } else {
      throw new Error('The attendance action is not available.');
    }
  });
}
