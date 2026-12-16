import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { pickupEstimateDocument } from '../pickup/firebasePickupEstimates';
import { pickupRequestDocument } from '../pickup/firebasePickupRequests';
import type { DemoAttendance } from './demoAttendance';

function attendanceRecords(school: DocumentReference, day: string) {
  return collection(school, 'attendanceDays', day, 'records');
}

function displayAttendanceRecords(school: DocumentReference, day: string) {
  return collection(school, 'displayAttendanceDays', day, 'records');
}

function displayClockOutRecords(school: DocumentReference, day: string) {
  return collection(school, 'displayClockOutDays', day, 'records');
}

function attendanceDayControl(school: DocumentReference, day: string) {
  return doc(school, 'attendanceDays', day);
}

function attendanceArchive(school: DocumentReference, day: string) {
  return doc(school, 'attendanceArchives', day);
}

function attendanceArchiveRecord(
  school: DocumentReference,
  day: string,
  generation: number,
  studentId: string,
) {
  return doc(
    collection(attendanceArchive(school, day), 'records'),
    `g${generation}_${studentId}`,
  );
}

export function watchDisplayClockOuts(
  school: DocumentReference,
  day: string,
  studentIds: readonly string[],
  onRecords: (records: ReadonlyMap<string, number> | undefined) => void,
  onError: () => void,
) {
  const records = new Map<string, number>();
  const serverReady = new Set<string>();
  if (studentIds.length === 0) onRecords(new Map());
  const stops = studentIds.map((studentId) =>
    onSnapshot(
      doc(displayClockOutRecords(school, day), studentId),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        if (snapshot.metadata.fromCache) {
          serverReady.delete(studentId);
          onRecords(undefined);
          return;
        }
        const time: unknown = snapshot.data()?.clockOutAt;
        if (time !== undefined && !(time instanceof Timestamp)) {
          onError();
          return;
        }
        if (time instanceof Timestamp) records.set(studentId, time.toMillis());
        else records.delete(studentId);
        serverReady.add(studentId);
        if (serverReady.size === studentIds.length) onRecords(new Map(records));
      },
      onError,
    ),
  );
  return () => stops.forEach((stop) => stop());
}

export async function backfillDisplayClockOut(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  const attendance = doc(attendanceRecords(school, day), studentId);
  const display = doc(displayClockOutRecords(school, day), studentId);
  const control = attendanceDayControl(school, day);
  await runTransaction(school.firestore, async (transaction) => {
    const [attendanceSnapshot, displaySnapshot, controlSnapshot] =
      await Promise.all([
        transaction.get(attendance),
        transaction.get(display),
        transaction.get(control),
      ]);
    const time: unknown = attendanceSnapshot.data()?.clockOutAt;
    if (!displaySnapshot.exists() && time instanceof Timestamp) {
      transaction.set(display, { clockOutAt: time });
      if (controlSnapshot.exists()) {
        transaction.update(control, {
          revision: (controlSnapshot.data()?.revision ?? 0) + 1,
        });
      } else {
        transaction.set(control, { generation: 0, revision: 1 });
      }
    }
  });
}

export function watchDisplayAttendance(
  school: DocumentReference,
  day: string,
  studentIds: readonly string[],
  onRecords: (records: DemoAttendance | undefined) => void,
  onError: () => void,
) {
  const records: DemoAttendance = {};
  const serverReady = new Set<string>();
  if (studentIds.length === 0) onRecords({});

  const stops = studentIds.map((studentId) =>
    onSnapshot(
      doc(displayAttendanceRecords(school, day), studentId),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        if (snapshot.metadata.fromCache) {
          serverReady.delete(studentId);
          onRecords(undefined);
          return;
        }
        serverReady.add(studentId);
        const status = snapshot.data()?.status;
        if (status === 'checkedIn') {
          records[studentId] = { clockInAt: 1, firstClockInAt: 1 };
        } else if (status === 'pickedUp') {
          records[studentId] = {
            clockInAt: 1,
            firstClockInAt: 1,
            clockOut: { at: 2, method: 'manual' },
          };
        } else {
          delete records[studentId];
        }
        if (serverReady.size !== studentIds.length) return;
        onRecords({ ...records });
      },
      onError,
    ),
  );
  return () => stops.forEach((stop) => stop());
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
  actorUid: string,
) {
  const record = doc(attendanceRecords(school, day), studentId);
  const displayRecord = doc(displayAttendanceRecords(school, day), studentId);
  const displayClockOut = doc(displayClockOutRecords(school, day), studentId);
  const activePickup = doc(school, 'activePickups', studentId);
  const control = attendanceDayControl(school, day);
  await runTransaction(school.firestore, async (transaction) => {
    const [currentSnapshot, pickupSnapshot, displaySnapshot, controlSnapshot] =
      await Promise.all([
        transaction.get(record),
        transaction.get(activePickup),
        transaction.get(displayRecord),
        transaction.get(control),
      ]);
    const current = currentSnapshot.data();
    if (
      current?.clockInAt.toMillis() !== expected?.clockInAt ||
      current?.clockOutAt?.toMillis() !== expected?.clockOut?.at
    ) {
      throw new Error('Attendance changed before this action.');
    }
    if (
      current &&
      displaySnapshot.data()?.status !==
        (current.clockOutAt ? 'pickedUp' : 'checkedIn')
    ) {
      throw new Error('The attendance display status is out of sync.');
    }

    if (action === 'out' && current && !current.clockOutAt) {
      const pickupData = pickupSnapshot.data();
      const pickupRequest =
        pickupData?.day === day && typeof pickupData.requestId === 'string'
          ? pickupRequestDocument(school, pickupData.requestId)
          : undefined;
      const pickupRequestSnapshot = pickupRequest
        ? await transaction.get(pickupRequest)
        : undefined;
      transaction.update(record, { clockOutAt: serverTimestamp() });
      transaction.set(displayRecord, { status: 'pickedUp' });
      transaction.set(displayClockOut, { clockOutAt: serverTimestamp() });
      transaction.delete(pickupEstimateDocument(school, day, studentId));
      if (
        pickupRequest &&
        (pickupRequestSnapshot?.data()?.status === 'arrived' ||
          pickupRequestSnapshot?.data()?.status === 'reported')
      ) {
        transaction.update(pickupRequest, {
          status: 'completed',
          completedAt: serverTimestamp(),
          completedBy: actorUid,
        });
        transaction.delete(activePickup);
      } else if (pickupData?.day === day) {
        throw new Error('The active pickup request is inconsistent.');
      }
    } else if (action === 'in' && (!current || current.clockOutAt)) {
      transaction.set(record, {
        firstClockInAt: current?.firstClockInAt ?? serverTimestamp(),
        clockInAt: serverTimestamp(),
        clockOutAt: null,
      });
      transaction.set(displayRecord, { status: 'checkedIn' });
    } else {
      throw new Error('The attendance action is not available.');
    }
    if (controlSnapshot.exists()) {
      const currentControl = controlSnapshot.data();
      transaction.update(control, {
        revision: (currentControl?.revision ?? 0) + 1,
      });
    } else {
      transaction.set(control, { generation: 0, revision: 1 });
    }
  });
}

export async function archiveAndResetAttendance(
  school: DocumentReference,
  day: string,
  studentIds: readonly string[],
  actorUid: string,
) {
  const control = attendanceDayControl(school, day);
  const archive = attendanceArchive(school, day);
  await runTransaction(school.firestore, async (transaction) => {
    const controlSnapshot = await transaction.get(control);
    const generation = controlSnapshot.data()?.generation ?? 0;
    const revision = controlSnapshot.data()?.revision ?? 0;
    if (
      !Number.isInteger(generation) ||
      !Number.isInteger(revision) ||
      generation < 0 ||
      revision < 0
    ) {
      throw new Error('The attendance generation is invalid.');
    }
    const students = await Promise.all(
      studentIds.map(async (studentId) => {
        const attendance = doc(attendanceRecords(school, day), studentId);
        const display = doc(displayAttendanceRecords(school, day), studentId);
        const clockOut = doc(displayClockOutRecords(school, day), studentId);
        const archived = attendanceArchiveRecord(
          school,
          day,
          generation,
          studentId,
        );
        const [recordSnapshot, displaySnapshot, clockOutSnapshot] =
          await Promise.all([
            transaction.get(attendance),
            transaction.get(display),
            transaction.get(clockOut),
          ]);
        return {
          studentId,
          attendance,
          display,
          clockOut,
          archived,
          recordSnapshot,
          displaySnapshot,
          clockOutSnapshot,
        };
      }),
    );
    const archivedAt = serverTimestamp();

    for (const student of students) {
      if (student.recordSnapshot.exists()) {
        transaction.set(student.archived, {
          ...student.recordSnapshot.data(),
          studentId: student.studentId,
          generation,
          archivedAt,
          archiveSource: 'manual-reset',
          capturedRevision: revision,
        });
        transaction.delete(student.attendance);
        if (student.displaySnapshot.exists())
          transaction.delete(student.display);
        if (student.clockOutSnapshot.exists())
          transaction.delete(student.clockOut);
      }
    }
    transaction.set(
      archive,
      {
        day,
        archivedAt,
        archiveSource: 'manual-reset',
        generation,
        capturedRevision: revision,
        archivedBy: actorUid,
      },
      { merge: true },
    );
    transaction.set(control, {
      generation: generation + 1,
      revision: revision + 1,
      resetAt: archivedAt,
      resetBy: actorUid,
    });
  });
}
