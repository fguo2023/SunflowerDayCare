import type { DemoAttendance } from './demoAttendance';
import { readDemoDayReset } from './demoDayReset';

export type AttendanceChange = {
  revision: number;
  record: NonNullable<DemoAttendance[string]>;
};

export type AttendanceChanges = Record<string, AttendanceChange | undefined>;
export type AttendanceChangesByDay = Record<string, AttendanceChanges>;

const storagePrefix = 'sunflower-connect-demo-attendance:v1:';

function attendanceKey(day: string, id: string, version: number) {
  return `${storagePrefix}${day}:${id}${version ? `:${version}` : ''}`;
}

function decodeAttendanceChange(value: string | null) {
  if (!value) return undefined;
  try {
    const change = JSON.parse(value) as AttendanceChange | null;
    const record = change?.record;
    if (
      !record ||
      typeof record !== 'object' ||
      Array.isArray(record) ||
      !Number.isSafeInteger(change.revision) ||
      change.revision < 1
    )
      return undefined;

    const {
      clockInAt,
      firstClockInAt,
      parentCollectedAt,
      handoffAt,
      lastClockOutAt,
      clockOut,
    } = record;
    if (
      [
        clockInAt,
        firstClockInAt,
        parentCollectedAt,
        handoffAt,
        lastClockOutAt,
      ].some((time) => time !== undefined && !Number.isFinite(time)) ||
      (clockOut !== undefined &&
        (!Number.isFinite(clockOut?.at) ||
          (clockOut.method !== 'manual' && clockOut.method !== 'automatic')))
    )
      return undefined;

    return {
      revision: change.revision,
      record: {
        clockInAt,
        firstClockInAt,
        parentCollectedAt,
        handoffAt,
        lastClockOutAt,
        clockOut,
      },
    };
  } catch {
    return undefined;
  }
}

export function readStoredAttendanceChange(
  key: string | null,
  value: string | null,
  presetIds: ReadonlySet<string>,
) {
  if (!key?.startsWith(storagePrefix)) return undefined;
  const [day, id, resetVersion = '0', extra] = key
    .slice(storagePrefix.length)
    .split(':');
  const version = Number(resetVersion);
  if (
    extra !== undefined ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !presetIds.has(id) ||
    !Number.isSafeInteger(version) ||
    version < 0
  )
    return undefined;

  const change = decodeAttendanceChange(value);
  return change && { day, id, version, change };
}

export function loadStoredAttendance(
  storage: Pick<Storage, 'length' | 'key' | 'getItem'>,
  presetIds: ReadonlySet<string>,
): AttendanceChangesByDay {
  const days: AttendanceChangesByDay = {};
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(storagePrefix)) continue;
    const stored = readStoredAttendanceChange(
      key,
      storage.getItem(key),
      presetIds,
    );
    if (stored && stored.version === readDemoDayReset(storage, stored.day)) {
      (days[stored.day] ??= {})[stored.id] = stored.change;
    }
  }
  return days;
}

export function storeAttendanceChange(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  day: string,
  id: string,
  { revision, record }: AttendanceChange,
  version = 0,
) {
  const {
    clockInAt,
    firstClockInAt,
    parentCollectedAt,
    handoffAt,
    lastClockOutAt,
    clockOut,
  } = record;
  const value = JSON.stringify({
    revision,
    record: {
      clockInAt,
      firstClockInAt,
      parentCollectedAt,
      handoffAt,
      lastClockOutAt,
      clockOut: clockOut && { at: clockOut.at, method: clockOut.method },
    },
  });
  const key = attendanceKey(day, id, version);
  if (storage.getItem(key) !== value) storage.setItem(key, value);
}

export function loadAttendanceForDay(
  storage: Pick<Storage, 'getItem'>,
  day: string,
  presetIds: ReadonlySet<string>,
  version: number,
): AttendanceChanges {
  const changes: AttendanceChanges = {};
  for (const id of presetIds) {
    const change = decodeAttendanceChange(
      storage.getItem(attendanceKey(day, id, version)),
    );
    if (change) changes[id] = change;
  }
  return changes;
}
