import type { DemoAttendance } from './demoAttendance';

export type AttendanceChange = {
  revision: number;
  record: NonNullable<DemoAttendance[string]>;
};

export type AttendanceChanges = Record<string, AttendanceChange | undefined>;
export type AttendanceChangesByDay = Record<string, AttendanceChanges>;

const storagePrefix = 'sunflower-connect-demo-attendance:v1:';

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
      clockOut,
    } = record;
    if (
      [clockInAt, firstClockInAt, parentCollectedAt, handoffAt].some(
        (time) => time !== undefined && !Number.isFinite(time),
      ) ||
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
  const [day, id, extra] = key.slice(storagePrefix.length).split(':');
  if (
    extra !== undefined ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !presetIds.has(id)
  )
    return undefined;

  const change = decodeAttendanceChange(value);
  return change && { day, id, change };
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
    if (stored) {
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
) {
  const { clockInAt, firstClockInAt, parentCollectedAt, handoffAt, clockOut } =
    record;
  const value = JSON.stringify({
    revision,
    record: {
      clockInAt,
      firstClockInAt,
      parentCollectedAt,
      handoffAt,
      clockOut: clockOut && { at: clockOut.at, method: clockOut.method },
    },
  });
  const key = `${storagePrefix}${day}:${id}`;
  if (storage.getItem(key) !== value) storage.setItem(key, value);
}
