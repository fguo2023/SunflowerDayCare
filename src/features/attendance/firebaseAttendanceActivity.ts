import {
  collection,
  doc,
  onSnapshot,
  Timestamp,
  type DocumentData,
  type DocumentReference,
  type SnapshotMetadata,
} from 'firebase/firestore';
import {
  attendanceEventsForStudent,
  mergeAttendanceActivity,
  type AttendanceActivityEvent,
  type AttendanceActivityKind,
} from './attendanceActivityEvents';
import type { DemoAttendance } from './demoAttendance';
import { watchAttendance } from './firebaseAttendance';

type ArchivedActivity = {
  studentId: string;
  events: AttendanceActivityEvent[];
};

function attendanceTimestamp(value: unknown) {
  return value instanceof Timestamp ? value.toMillis() : undefined;
}

function systemEvent(
  kind: AttendanceActivityKind,
  time: unknown,
): AttendanceActivityEvent[] {
  const at = attendanceTimestamp(time);
  return at === undefined ? [] : [{ kind, at }];
}

function archivedActivity(record: DocumentData): ArchivedActivity {
  const {
    studentId,
    firstClockInAt,
    clockInAt,
    clockOutAt,
    archiveSource,
    archivedAt,
  } = record;
  const startedAt = attendanceTimestamp(clockInAt);
  const endedAt = attendanceTimestamp(clockOutAt);
  if (typeof studentId !== 'string' || startedAt === undefined) {
    throw new Error('Invalid archived attendance record.');
  }
  const events = attendanceEventsForStudent(studentId, {
    firstClockInAt: attendanceTimestamp(firstClockInAt),
    clockInAt: startedAt,
    ...(endedAt !== undefined && {
      clockOut: { at: endedAt, method: 'manual' },
    }),
  });
  if (archiveSource === 'manual-reset')
    events.push(...systemEvent('reset', archivedAt));
  return { studentId, events };
}

export function watchAttendanceActivity(
  school: DocumentReference,
  day: string,
  onEvents: (events: AttendanceActivityEvent[] | undefined) => void,
  onError: () => void,
) {
  const archive = doc(school, 'attendanceArchives', day);
  let current: DemoAttendance | undefined;
  let header: AttendanceActivityEvent[] | undefined;
  let archived: Map<string, ArchivedActivity> | undefined;
  let corrections: Map<string, DocumentData> | undefined;
  let failed = false;

  function fail() {
    if (failed) return;
    failed = true;
    onError();
  }

  function publish() {
    if (failed) return;
    if (!current || !header || !archived || !corrections) {
      onEvents(undefined);
      return;
    }
    const events = [
      ...header,
      ...Object.entries(current).flatMap(([id, record]) =>
        attendanceEventsForStudent(id, record),
      ),
      ...[...archived.values()].flatMap(({ events }) => events),
    ];
    for (const [id, { clockOutAt, recordedAt }] of corrections) {
      const original = archived.get(id);
      const clockOut = attendanceTimestamp(clockOutAt);
      const corrected = attendanceTimestamp(recordedAt);
      if (original && clockOut !== undefined && corrected !== undefined) {
        events.push({
          kind: 'clock-out',
          at: clockOut,
          studentId: original.studentId,
        });
        events.push({
          kind: 'correction',
          at: corrected,
          studentId: original.studentId,
        });
      }
    }
    onEvents(mergeAttendanceActivity(events));
  }

  function receive<T>(
    metadata: SnapshotMetadata,
    read: () => T,
    set: (value: T | undefined) => void,
  ) {
    if (metadata.hasPendingWrites) return;
    try {
      set(metadata.fromCache ? undefined : read());
      publish();
    } catch {
      fail();
    }
  }

  const options = { includeMetadataChanges: true };
  const stops = [
    watchAttendance(
      school,
      day,
      (records) => {
        current = records;
        publish();
      },
      fail,
    ),
    onSnapshot(
      archive,
      options,
      (snapshot) =>
        receive(
          snapshot.metadata,
          () => {
            const { archivedAt, archiveSource, scheduledAt, backfilledAt } =
              snapshot.data() ?? {};
            return [
              ...systemEvent(
                'archive',
                scheduledAt ??
                  (archiveSource === 'scheduled' ? archivedAt : undefined),
              ),
              ...systemEvent(
                'backfill',
                backfilledAt ??
                  (archiveSource === 'backfill' ? archivedAt : undefined),
              ),
              ...systemEvent(
                'reset',
                archiveSource === 'manual-reset' ? archivedAt : undefined,
              ),
            ];
          },
          (events) => {
            header = events;
          },
        ),
      fail,
    ),
    onSnapshot(
      collection(archive, 'records'),
      options,
      (snapshot) =>
        receive(
          snapshot.metadata,
          () =>
            new Map(
              snapshot.docs.map((record) => [
                record.id,
                archivedActivity(record.data()),
              ]),
            ),
          (records) => {
            archived = records;
          },
        ),
      fail,
    ),
    onSnapshot(
      collection(archive, 'corrections'),
      options,
      (snapshot) =>
        receive(
          snapshot.metadata,
          () =>
            new Map(snapshot.docs.map((record) => [record.id, record.data()])),
          (records) => {
            corrections = records;
          },
        ),
      fail,
    ),
  ];
  return () => stops.forEach((stop) => stop());
}
