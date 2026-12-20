import type { DemoAttendance } from './demoAttendance';

export type AttendanceActivityKind =
  'check-in' | 'clock-out' | 'correction' | 'reset' | 'archive' | 'backfill';

export type AttendanceActivityEvent = {
  kind: AttendanceActivityKind;
  at: number;
  studentId?: string;
};

export function attendanceEventsForStudent(
  studentId: string,
  record: DemoAttendance[string],
): AttendanceActivityEvent[] {
  if (!record) return [];
  const times: { kind: AttendanceActivityKind; at: number | undefined }[] = [
    { kind: 'check-in', at: record.firstClockInAt },
    { kind: 'check-in', at: record.clockInAt },
    { kind: 'clock-out', at: record.lastClockOutAt },
    { kind: 'clock-out', at: record.clockOut?.at },
  ];
  return times.flatMap(({ kind, at }) =>
    at === undefined ? [] : [{ kind, at, studentId }],
  );
}

export function attendanceActivityKey(event: AttendanceActivityEvent) {
  return `${event.kind}/${event.at}/${event.studentId ?? ''}`;
}

export function mergeAttendanceActivity(events: AttendanceActivityEvent[]) {
  const unique = new Map(
    events.map((event) => [attendanceActivityKey(event), event]),
  );
  return [...unique.values()].sort(
    (a, b) =>
      b.at - a.at ||
      Number(b.kind === 'clock-out') - Number(a.kind === 'clock-out'),
  );
}
