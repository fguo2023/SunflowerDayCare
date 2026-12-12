type AttendanceEntry = {
  clockInAt?: number;
  firstClockInAt?: number;
  parentCollectedAt?: number;
  handoffAt?: number;
  clockOut?: { at: number; method: 'manual' | 'automatic' };
};

export type DemoAttendance = Record<string, AttendanceEntry | undefined>;
export type DemoAttendanceByDay = Readonly<
  Record<string, DemoAttendance | undefined>
>;

export function keepParentCollection(
  record: AttendanceEntry,
  other: AttendanceEntry,
) {
  const reportedAt = other.parentCollectedAt;
  if (
    reportedAt === undefined ||
    record.parentCollectedAt !== undefined ||
    (other.clockInAt !== undefined && other.clockInAt !== record.clockInAt) ||
    (other.clockInAt === undefined &&
      record.clockInAt !== undefined &&
      reportedAt < record.clockInAt)
  )
    return record;

  return { ...record, parentCollectedAt: reportedAt };
}

export function clockInChild(
  records: DemoAttendance,
  childId: string,
  now: number,
): DemoAttendance {
  const entry = records[childId];
  if (entry?.clockInAt !== undefined && !entry.clockOut) return records;
  return {
    ...records,
    [childId]: entry?.clockOut
      ? {
          clockInAt: now,
          firstClockInAt: entry.firstClockInAt ?? entry.clockInAt,
        }
      : { ...entry, clockInAt: now },
  };
}

export function reportParentCollection(
  records: DemoAttendance,
  childId: string,
  now: number,
): DemoAttendance {
  const entry = records[childId];
  if (entry?.parentCollectedAt !== undefined || entry?.clockOut) return records;
  return { ...records, [childId]: { ...entry, parentCollectedAt: now } };
}

export function awaitingClockOut(
  entry: AttendanceEntry | undefined,
  hasArrived: boolean,
  expectedAt: Date | undefined,
  now: number,
) {
  return (
    entry?.clockInAt !== undefined &&
    !entry.clockOut &&
    (entry.parentCollectedAt !== undefined ||
      entry.handoffAt !== undefined ||
      hasArrived ||
      (expectedAt !== undefined && expectedAt.getTime() <= now))
  );
}

export function clockOutChild(
  records: DemoAttendance,
  childId: string,
  now: number,
): DemoAttendance {
  const entry = records[childId];
  if (entry?.clockInAt === undefined || entry.clockOut || now < entry.clockInAt)
    return records;

  return {
    ...records,
    [childId]: {
      ...entry,
      handoffAt: entry.handoffAt ?? now,
      clockOut: { at: now, method: 'manual' },
    },
  };
}
