export const autoClockOutDelay = 60 * 60 * 1_000;
export type ClockOutTiming = 'now' | 'after-delay';

type AttendanceEntry = {
  clockInAt: number;
  handoffAt?: number;
  clockOut?: { at: number; method: 'manual' | 'automatic' };
};

export type DemoAttendance = Record<string, AttendanceEntry | undefined>;

export function clockInChild(
  records: DemoAttendance,
  childId: string,
  now: number,
): DemoAttendance {
  const entry = records[childId];
  if (entry && !entry.clockOut) return records;
  return { ...records, [childId]: { clockInAt: now } };
}

export function confirmAttendanceHandoff(
  records: DemoAttendance,
  childId: string,
  now: number,
): DemoAttendance {
  const entry = records[childId];
  if (
    !entry ||
    entry.clockOut ||
    entry.handoffAt !== undefined ||
    now < entry.clockInAt
  )
    return records;
  return { ...records, [childId]: { ...entry, handoffAt: now } };
}

export function autoClockOutAt(entry: AttendanceEntry | undefined) {
  if (entry?.handoffAt === undefined || entry.clockOut) return undefined;
  return entry.handoffAt + autoClockOutDelay;
}

export function clockOutChild(
  records: DemoAttendance,
  childId: string,
  now: number,
): DemoAttendance {
  const entry = records[childId];
  if (entry?.handoffAt === undefined || entry.clockOut || now < entry.handoffAt)
    return records;

  const deadline = entry.handoffAt + autoClockOutDelay;
  const clockOut =
    now >= deadline
      ? { at: deadline, method: 'automatic' as const }
      : { at: now, method: 'manual' as const };
  return { ...records, [childId]: { ...entry, clockOut } };
}

export function clockOutDueChildren(
  records: DemoAttendance,
  now: number,
): DemoAttendance {
  let updated = records;
  for (const [childId, entry] of Object.entries(records)) {
    const deadline = autoClockOutAt(entry);
    if (deadline !== undefined && deadline <= now)
      updated = clockOutChild(updated, childId, now);
  }
  return updated;
}

export function nextAutoClockOut(records: DemoAttendance) {
  let next: number | undefined;
  for (const entry of Object.values(records)) {
    const deadline = autoClockOutAt(entry);
    if (deadline !== undefined && (next === undefined || deadline < next))
      next = deadline;
  }
  return next;
}
