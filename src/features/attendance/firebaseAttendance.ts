import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
  type DocumentSnapshot,
  type Transaction,
} from 'firebase/firestore';
import { FirebaseError } from 'firebase/app';
import {
  pickupEstimateDocument,
  pickupEstimateOwnerDocument,
} from '../pickup/firebasePickupEstimates';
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

async function runAttendanceTransaction(
  control: DocumentReference,
  apply: (
    transaction: Transaction,
    controlSnapshot: Promise<DocumentSnapshot>,
  ) => Promise<void>,
) {
  for (let attempt = 0; ; attempt++) {
    let revision: unknown;
    let readControl = false;
    try {
      await runTransaction(control.firestore, (transaction) => {
        const controlSnapshot = transaction.get(control).then((snapshot) => {
          revision = snapshot.data()?.revision;
          readControl = true;
          return snapshot;
        });
        return apply(transaction, controlSnapshot);
      });
      return;
    } catch (error) {
      // The emulator can evaluate stale writes against the winning transaction
      // before it checks write preconditions. Retry only a confirmed race.
      if (
        attempt >= 4 ||
        !(error instanceof FirebaseError) ||
        error.code !== 'permission-denied' ||
        !readControl ||
        (await getDocFromServer(control)).data()?.revision === revision
      ) {
        throw error;
      }
    }
  }
}

export type DisplayAttendanceTimes = {
  clockInAt?: number;
  clockOutAt?: number;
};

export function watchDisplayAttendanceTimes(
  school: DocumentReference,
  day: string,
  studentIds: readonly string[],
  onRecords: (
    records: ReadonlyMap<string, DisplayAttendanceTimes> | undefined,
  ) => void,
  onError: () => void,
) {
  const records = new Map<string, DisplayAttendanceTimes>();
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
        const { clockInAt, clockOutAt } = snapshot.data() ?? {};
        if (
          (clockInAt !== undefined && !(clockInAt instanceof Timestamp)) ||
          (clockOutAt !== undefined && !(clockOutAt instanceof Timestamp))
        ) {
          onError();
          return;
        }
        if (clockInAt instanceof Timestamp || clockOutAt instanceof Timestamp) {
          records.set(studentId, {
            ...(clockInAt instanceof Timestamp && {
              clockInAt: clockInAt.toMillis(),
            }),
            ...(clockOutAt instanceof Timestamp && {
              clockOutAt: clockOutAt.toMillis(),
            }),
          });
        } else records.delete(studentId);
        serverReady.add(studentId);
        if (serverReady.size === studentIds.length) onRecords(new Map(records));
      },
      onError,
    ),
  );
  return () => stops.forEach((stop) => stop());
}

export async function backfillDisplayAttendanceTimes(
  school: DocumentReference,
  day: string,
  studentId: string,
) {
  const attendance = doc(attendanceRecords(school, day), studentId);
  const display = doc(displayClockOutRecords(school, day), studentId);
  const control = attendanceDayControl(school, day);
  await runAttendanceTransaction(control, async (transaction, controlRead) => {
    const [attendanceSnapshot, displaySnapshot, controlSnapshot] =
      await Promise.all([
        transaction.get(attendance),
        transaction.get(display),
        controlRead,
      ]);
    const { clockInAt, clockOutAt } = attendanceSnapshot.data() ?? {};
    const projected = displaySnapshot.data();
    if (
      clockInAt instanceof Timestamp &&
      (!(projected?.clockInAt instanceof Timestamp) ||
        !clockInAt.isEqual(projected.clockInAt) ||
        (clockOutAt instanceof Timestamp &&
          (!(projected?.clockOutAt instanceof Timestamp) ||
            !clockOutAt.isEqual(projected.clockOutAt))))
    ) {
      transaction.set(
        display,
        {
          clockInAt,
          ...(clockOutAt instanceof Timestamp && { clockOutAt }),
        },
        { merge: true },
      );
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
  onRecords: (
    records: DemoAttendance | undefined,
    confirmedIds?: ReadonlySet<string>,
  ) => void,
  onError: () => void,
  { progressive = false } = {},
) {
  const records: DemoAttendance = {};
  const serverReady = new Set<string>();

  function publish() {
    if (progressive) onRecords({ ...records }, new Set(serverReady));
    else if (serverReady.size === studentIds.length) onRecords({ ...records });
  }
  if (studentIds.length === 0) publish();

  const stops = studentIds.map((studentId) =>
    onSnapshot(
      doc(displayAttendanceRecords(school, day), studentId),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        if (snapshot.metadata.fromCache) {
          const lostConfirmation = serverReady.delete(studentId);
          delete records[studentId];
          if (!progressive) onRecords(undefined);
          else if (lostConfirmation) publish();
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
        publish();
      },
      () => {
        if (progressive && serverReady.delete(studentId)) {
          delete records[studentId];
          publish();
        }
        onError();
      },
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
  await runAttendanceTransaction(control, async (transaction, controlRead) => {
    const [controlSnapshot, currentSnapshot, pickupSnapshot, displaySnapshot] =
      await Promise.all([
        controlRead,
        transaction.get(record),
        transaction.get(activePickup),
        transaction.get(displayRecord),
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
        pickupData?.day === day &&
        typeof pickupData.requestId === 'string' &&
        (pickupData.status === 'arrived' || pickupData.status === 'reported')
          ? pickupRequestDocument(school, pickupData.requestId)
          : undefined;
      if (pickupData?.day === day && !pickupRequest)
        throw new Error('The active pickup request is inconsistent.');
      transaction.update(record, { clockOutAt: serverTimestamp() });
      transaction.set(displayRecord, { status: 'pickedUp' });
      transaction.set(displayClockOut, {
        clockInAt: current.clockInAt,
        clockOutAt: serverTimestamp(),
      });
      transaction.delete(pickupEstimateDocument(school, day, studentId));
      transaction.delete(pickupEstimateOwnerDocument(school, day, studentId));
      if (pickupRequest) {
        // The locked request must still be active for Firestore to accept this update.
        transaction.update(pickupRequest, {
          status: 'completed',
          completedAt: serverTimestamp(),
          completedBy: actorUid,
        });
        transaction.delete(activePickup);
      }
    } else if (action === 'in' && (!current || current.clockOutAt)) {
      transaction.set(record, {
        firstClockInAt: current?.firstClockInAt ?? serverTimestamp(),
        clockInAt: serverTimestamp(),
        clockOutAt: null,
      });
      transaction.set(displayRecord, { status: 'checkedIn' });
      transaction.set(
        displayClockOut,
        { clockInAt: serverTimestamp() },
        { merge: true },
      );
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
  actorUid: string,
) {
  const control = attendanceDayControl(school, day);
  const archive = attendanceArchive(school, day);
  await runAttendanceTransaction(control, async (transaction, controlRead) => {
    const controlSnapshot = await controlRead;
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
    const present = await getDocsFromServer(attendanceRecords(school, day));
    const students = await Promise.all(
      present.docs.map(async ({ id: studentId }) => {
        const attendance = doc(attendanceRecords(school, day), studentId);
        const display = doc(displayAttendanceRecords(school, day), studentId);
        const clockOut = doc(displayClockOutRecords(school, day), studentId);
        const archived = attendanceArchiveRecord(
          school,
          day,
          generation,
          studentId,
        );
        const recordSnapshot = await transaction.get(attendance);
        return {
          studentId,
          attendance,
          display,
          clockOut,
          archived,
          recordSnapshot,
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
        transaction.delete(student.display);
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
