type AttendanceEntry = {
  clockInAt?: number;
  firstClockInAt?: number;
  /** Who checked the child in, saved since 2026-12-26; administrators see it. */
  clockInBy?: { uid: string; name: string };
  parentCollectedAt?: number;
  handoffAt?: number;
  lastClockOutAt?: number;
  clockOut?: {
    at: number;
    method: 'manual' | 'automatic';
    /** The staff name saved at clock-out; administrators see it. */
    byName?: string;
    byUid?: string;
  };
  /** Made up by an administrator after the day was saved. */
  madeUp?: boolean;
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
          lastClockOutAt: entry.clockOut.at,
        }
      : { ...entry, clockInAt: now },
  };
}

export function canConfirmPickup(entry: AttendanceEntry | undefined) {
  return entry?.clockInAt !== undefined && !entry.clockOut;
}

export function awaitingClockOut(
  entry: AttendanceEntry | undefined,
  hasArrived: boolean,
  expectedAt: Date | undefined,
  now: number,
) {
  return (
    canConfirmPickup(entry) &&
    (hasArrived ||
      (expectedAt !== undefined && expectedAt.getTime() <= now) ||
      entry?.parentCollectedAt !== undefined ||
      entry?.handoffAt !== undefined)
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

export function confirmPickup(
  records: DemoAttendance,
  childId: string,
  now: number,
  { hasPickup, makeUpCheckIn }: { hasPickup: boolean; makeUpCheckIn: boolean },
): DemoAttendance {
  const entry = records[childId];
  if (canConfirmPickup(entry)) {
    return clockOutChild(records, childId, now);
  }
  if (!hasPickup || !makeUpCheckIn || entry?.clockOut) return records;

  return clockOutChild(clockInChild(records, childId, now), childId, now);
}
