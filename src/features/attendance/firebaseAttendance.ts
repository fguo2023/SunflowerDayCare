import {
  collection,
  deleteField,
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
  schoolTime,
  closedSince,
  type SchoolHours,
} from '../admin/openingTime';
import {
  pickupEstimateDocument,
  pickupEstimateOwnerDocument,
} from '../pickup/firebasePickupEstimates';
import { pickupRequestDocument } from '../pickup/firebasePickupRequests';
import {
  dropoffEstimateDocument,
  dropoffMessageDocument,
} from '../pickup/dropoffEstimates';
import {
  messageOwnerDocument,
  messageReplyDocument,
  messageSeenDocument,
} from '../pickup/privateMessages';
import { pickupReadyDocument } from './pickupReady';
import { pickupMessageDocument } from '../pickup/pickupMessages';
import type { DemoAttendance } from './demoAttendance';
import { hoursOnDay, parseSchoolCalendar } from '../admin/schoolCalendar';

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
                ...(typeof data.clockInBy === 'string' &&
                  typeof data.clockInByName === 'string' && {
                    clockInBy: {
                      uid: data.clockInBy,
                      name: data.clockInByName,
                    },
                  }),
                clockOut: data.clockOutAt
                  ? {
                      at: data.clockOutAt.toMillis(),
                      method: 'manual',
                      ...(typeof data.clockOutByName === 'string' && {
                        byName: data.clockOutByName,
                      }),
                      ...(typeof data.clockOutBy === 'string' && {
                        byUid: data.clockOutBy,
                      }),
                    }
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
  makeUpAt?: number,
) {
  const record = doc(attendanceRecords(school, day), studentId);
  const displayRecord = doc(displayAttendanceRecords(school, day), studentId);
  const displayClockOut = doc(displayClockOutRecords(school, day), studentId);
  const activePickup = doc(school, 'activePickups', studentId);
  const control = attendanceDayControl(school, day);
  await runAttendanceTransaction(control, async (transaction, controlRead) => {
    const [
      controlSnapshot,
      currentSnapshot,
      pickupSnapshot,
      displaySnapshot,
      memberSnapshot,
    ] = await Promise.all([
      controlRead,
      transaction.get(record),
      transaction.get(activePickup),
      transaction.get(displayRecord),
      // The member name is saved with each check-in and clock-out.
      transaction.get(doc(school, 'members', actorUid)),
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

    // The rules check the name against the member record, so a teacher
    // reissued under the same name reads the same in records.
    const memberName: unknown = memberSnapshot.data()?.displayName;
    const staffName = typeof memberName === 'string' ? memberName : '';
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
      transaction.update(record, {
        clockOutAt: serverTimestamp(),
        clockOutBy: actorUid,
        clockOutByName: staffName,
      });
      transaction.set(displayRecord, { status: 'pickedUp' });
      transaction.set(displayClockOut, {
        clockInAt: current.clockInAt,
        clockOutAt: serverTimestamp(),
      });
      transaction.delete(pickupEstimateDocument(school, day, studentId));
      transaction.delete(pickupEstimateOwnerDocument(school, day, studentId));
      // Ready for pickup ends with the clock-out.
      transaction.delete(pickupReadyDocument(school, day, studentId));
      // The pickup message and its reply end with the clock-out too.
      transaction.delete(pickupMessageDocument(school, day, studentId));
      transaction.delete(
        messageOwnerDocument(school, 'pickupMessageDays', day, studentId),
      );
      transaction.delete(
        messageReplyDocument(school, 'pickupMessageDays', day, studentId),
      );
      transaction.delete(
        messageSeenDocument(school, 'pickupMessageDays', day, studentId),
      );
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
      if (makeUpAt !== undefined && current !== undefined) {
        throw new Error('Only a missing first check-in can be made up.');
      }
      const clockInAt =
        makeUpAt === undefined
          ? serverTimestamp()
          : Timestamp.fromMillis(makeUpAt);
      transaction.set(record, {
        firstClockInAt: current?.firstClockInAt ?? clockInAt,
        clockInAt,
        clockOutAt: null,
        clockInBy: actorUid,
        clockInByName: staffName,
      });
      transaction.set(displayRecord, { status: 'checkedIn' });
      // The drop-off estimate ends with the check-in.
      transaction.delete(dropoffEstimateDocument(school, day, studentId));
      transaction.delete(dropoffMessageDocument(school, day, studentId));
      transaction.delete(
        messageOwnerDocument(school, 'dropoffEstimateDays', day, studentId),
      );
      transaction.delete(
        messageReplyDocument(school, 'dropoffEstimateDays', day, studentId),
      );
      transaction.delete(
        messageSeenDocument(school, 'dropoffEstimateDays', day, studentId),
      );
      transaction.set(displayClockOut, { clockInAt }, { merge: true });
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

export class StudentsNotClockedOutError extends Error {
  constructor(readonly studentIds: string[]) {
    super('Some students are still checked in.');
    this.name = 'StudentsNotClockedOutError';
  }
}

export class AttendanceAlreadySavedError extends Error {
  constructor() {
    super('Today’s attendance is already saved.');
    this.name = 'AttendanceAlreadySavedError';
  }
}

export class BeforeClosingError extends Error {
  constructor() {
    super('Confirm the current closing time before saving early.');
    this.name = 'BeforeClosingError';
  }
}

// True once the Pacific wall-clock time has reached closing time (HH:MM).
export function isAfterClosing(closingTime: string, now = Date.now()) {
  return schoolTime.format(now) >= closingTime;
}

// Only explain a server-denied teacher check-in as after hours when the
// effective hours for this school day are known and closing has passed.
export function teacherCheckInClosedAt(
  error: unknown,
  hours: SchoolHours | undefined,
  now = Date.now(),
) {
  if (error instanceof FirebaseError && error.code === 'permission-denied')
    return closedSince(hours, now);
}

export function archiveAndResetAttendance(
  school: DocumentReference,
  day: string,
  actorUid: string,
) {
  return archiveAttendanceDay(school, day, actorUid, false);
}

// A save freezes the report without clearing the live board.
export function saveTodayAttendance(
  school: DocumentReference,
  day: string,
  actorUid: string,
  earlySaveClosingTime?: string,
) {
  return archiveAttendanceDay(
    school,
    day,
    actorUid,
    true,
    earlySaveClosingTime,
  );
}

async function archiveAttendanceDay(
  school: DocumentReference,
  day: string,
  actorUid: string,
  save: boolean,
  earlySaveClosingTime?: string,
) {
  const control = attendanceDayControl(school, day);
  const archive = attendanceArchive(school, day);
  await runAttendanceTransaction(control, async (transaction, controlRead) => {
    const [controlSnapshot, headerSnapshot, hoursSnapshot] = await Promise.all([
      controlRead,
      transaction.get(archive),
      save ? transaction.get(doc(school, 'settings', 'opening')) : undefined,
    ]);
    const header = headerSnapshot.data();
    if (header?.scheduledAt instanceof Timestamp) {
      throw new AttendanceAlreadySavedError();
    }
    if (header?.scheduledAt || header?.frozen) {
      throw new Error('Invalid attendance archive header.');
    }
    if (save) {
      // A holiday-program day closes at that program's closing time.
      const data = hoursSnapshot?.data();
      const regular: unknown = data?.closingTime;
      const closingTime =
        typeof regular === 'string'
          ? hoursOnDay(
              {
                openingTime: '',
                closingTime: regular,
                calendar: parseSchoolCalendar(data),
              },
              day,
            )?.closingTime
          : undefined;
      if (
        !closingTime ||
        (earlySaveClosingTime !== undefined
          ? earlySaveClosingTime !== closingTime
          : !isAfterClosing(closingTime))
      )
        throw new BeforeClosingError();
    }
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
    // Every child on the board must be clocked out before the day is saved.
    const stillIn = students
      .filter(
        ({ recordSnapshot }) =>
          recordSnapshot.exists() && !recordSnapshot.data().clockOutAt,
      )
      .map(({ studentId }) => studentId);
    if (save && stillIn.length > 0)
      throw new StudentsNotClockedOutError(stillIn);
    // A save also freezes the records archived by earlier resets today.
    const earlier = save
      ? await Promise.all(
          (await getDocsFromServer(collection(archive, 'records'))).docs
            .filter(
              ({ id }) =>
                !students.some(
                  ({ archived, recordSnapshot }) =>
                    recordSnapshot.exists() && archived.id === id,
                ),
            )
            .map(({ ref }) => transaction.get(ref)),
        )
      : [];
    const archivedAt = serverTimestamp();
    const frozenRecords = collection(archive, 'scheduledRecords');

    for (const student of students) {
      if (student.recordSnapshot.exists()) {
        const archivedRecord = {
          ...student.recordSnapshot.data(),
          studentId: student.studentId,
          generation,
          archivedAt,
          archiveSource: save ? 'manual-save' : 'manual-reset',
          capturedRevision: revision,
        };
        transaction.set(student.archived, archivedRecord);
        if (save) {
          transaction.set(
            doc(frozenRecords, student.archived.id),
            archivedRecord,
          );
          continue;
        }
        transaction.delete(student.attendance);
        transaction.delete(student.display);
        transaction.delete(student.clockOut);
        transaction.delete(pickupReadyDocument(school, day, student.studentId));
        transaction.delete(
          pickupMessageDocument(school, day, student.studentId),
        );
        transaction.delete(
          messageOwnerDocument(
            school,
            'pickupMessageDays',
            day,
            student.studentId,
          ),
        );
        transaction.delete(
          messageReplyDocument(
            school,
            'pickupMessageDays',
            day,
            student.studentId,
          ),
        );
        transaction.delete(
          messageSeenDocument(
            school,
            'pickupMessageDays',
            day,
            student.studentId,
          ),
        );
      }
    }
    for (const record of earlier) {
      const data = record.data();
      if (data) transaction.set(doc(frozenRecords, record.id), data);
    }
    transaction.set(
      archive,
      {
        day,
        archivedAt,
        archiveSource: save ? 'manual-save' : 'manual-reset',
        generation,
        capturedRevision: revision,
        archivedBy: actorUid,
        ...(save && {
          scheduledAt: archivedAt,
          frozen: true,
          savedBy: actorUid,
          ...(earlySaveClosingTime && { earlySaveClosingTime }),
        }),
      },
      { merge: true },
    );
    if (save) {
      transaction.set(doc(school, 'displayAttendanceDays', day), {
        locked: true,
      });
      transaction.set(
        control,
        { generation, revision: revision + 1 },
        { merge: true },
      );
      return;
    }
    transaction.set(control, {
      generation: generation + 1,
      revision: revision + 1,
      resetAt: archivedAt,
      resetBy: actorUid,
    });
  });
}

export type AttendanceSaveState =
  | { saved: false; reopened?: true }
  | { saved: true; savedAt: number; manual: boolean };

export async function readAttendanceSaveState(
  school: DocumentReference,
  day: string,
): Promise<AttendanceSaveState> {
  return attendanceSaveState(
    await getDocFromServer(attendanceArchive(school, day)),
  );
}

export function watchAttendanceSaveState(
  school: DocumentReference,
  day: string,
  onState: (state: AttendanceSaveState | 'error' | undefined) => void,
) {
  return onSnapshot(
    attendanceArchive(school, day),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) onState(undefined);
      else if (
        snapshot.data()?.frozen &&
        !(snapshot.data()?.scheduledAt instanceof Timestamp)
      )
        onState('error');
      else onState(attendanceSaveState(snapshot));
    },
    () => onState('error'),
  );
}

function attendanceSaveState(snapshot: DocumentSnapshot): AttendanceSaveState {
  const header = snapshot.data();
  if (!(header?.scheduledAt instanceof Timestamp))
    return header?.undoneAt instanceof Timestamp
      ? { saved: false, reopened: true }
      : { saved: false };
  return {
    saved: true,
    savedAt: header.scheduledAt.toMillis(),
    manual: typeof header.savedBy === 'string',
  };
}

// Reopen either archive. Only legacy manual saves moved live records off
// the board, so only those need to reconstruct attendance and display data.
export async function undoTodayAttendanceSave(
  school: DocumentReference,
  day: string,
) {
  const control = attendanceDayControl(school, day);
  const archive = attendanceArchive(school, day);
  await runAttendanceTransaction(control, async (transaction, controlRead) => {
    const [controlSnapshot, headerSnapshot] = await Promise.all([
      controlRead,
      transaction.get(archive),
    ]);
    const header = headerSnapshot.data();
    const controlData = controlSnapshot.data() ?? {};
    if (header?.frozen !== true || !(header.scheduledAt instanceof Timestamp)) {
      throw new Error('There is no save to undo.');
    }
    const scheduledAt: Timestamp = header.scheduledAt;
    transaction.delete(doc(school, 'displayAttendanceDays', day));
    const unlock = {
      scheduledAt: deleteField(),
      frozen: deleteField(),
      savedBy: deleteField(),
      earlySaveClosingTime: deleteField(),
      undoneAt: serverTimestamp(),
    };
    const frozen = await getDocsFromServer(
      collection(archive, 'scheduledRecords'),
    );
    if (header.archiveSource !== 'manual-reset') {
      for (const record of frozen.docs) {
        const data = record.data();
        if (
          data.archivedAt instanceof Timestamp &&
          data.archivedAt.isEqual(scheduledAt)
        ) {
          transaction.delete(doc(archive, 'records', record.id));
        }
        transaction.delete(record.ref);
      }
      transaction.update(archive, unlock);
      return;
    }
    if (
      !Number.isInteger(header.generation) ||
      controlData?.generation !== header.generation + 1 ||
      !Number.isInteger(controlData?.revision)
    ) {
      throw new Error('Attendance was reset after the save.');
    }
    const archived = await getDocsFromServer(collection(archive, 'records'));
    const restores = await Promise.all(
      archived.docs
        .filter(({ id }) => id.startsWith(`g${header.generation}_`))
        .map(async ({ ref }) => {
          const saved = await transaction.get(ref);
          const studentId = saved.data()?.studentId;
          if (typeof studentId !== 'string') return undefined;
          const attendance = doc(attendanceRecords(school, day), studentId);
          const live = await transaction.get(attendance);
          return { ref, saved, studentId, attendance, live };
        }),
    );

    for (const restore of restores) {
      const data = restore?.saved.data();
      if (
        !restore ||
        !data ||
        restore.live.exists() ||
        !(data.archivedAt instanceof Timestamp) ||
        !data.archivedAt.isEqual(scheduledAt)
      ) {
        continue;
      }
      const { firstClockInAt, clockInAt, clockOutAt } = data;
      transaction.set(restore.attendance, {
        firstClockInAt,
        clockInAt,
        clockOutAt: clockOutAt ?? null,
        ...clockOutStaff(data),
      });
      transaction.set(
        doc(displayAttendanceRecords(school, day), restore.studentId),
        { status: clockOutAt ? 'pickedUp' : 'checkedIn' },
      );
      transaction.set(
        doc(displayClockOutRecords(school, day), restore.studentId),
        { clockInAt, ...(clockOutAt && { clockOutAt }) },
      );
      transaction.delete(restore.ref);
    }
    for (const record of frozen.docs) transaction.delete(record.ref);
    transaction.update(archive, unlock);
    transaction.update(control, {
      revision: controlData.revision + 1,
      resetAt: deleteField(),
      resetBy: deleteField(),
    });
  });
}

/**
 * Who checked the child in and clocked them out, as saved on the record;
 * absent on old records.
 */
export function clockOutStaff(data: Record<string, unknown>) {
  return {
    ...(typeof data.clockInBy === 'string' &&
      typeof data.clockInByName === 'string' && {
        clockInBy: data.clockInBy,
        clockInByName: data.clockInByName,
      }),
    ...(typeof data.clockOutBy === 'string' &&
      typeof data.clockOutByName === 'string' && {
        clockOutBy: data.clockOutBy,
        clockOutByName: data.clockOutByName,
      }),
  };
}
