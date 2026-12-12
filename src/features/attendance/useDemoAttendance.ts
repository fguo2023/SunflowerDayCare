import { useCallback, useEffect, useRef, useState } from 'react';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import {
  keepParentCollection,
  type DemoAttendance,
  type DemoAttendanceByDay,
} from './demoAttendance';
import {
  loadStoredAttendance,
  readStoredAttendanceChange,
  storeAttendanceChange,
  type AttendanceChange,
  type AttendanceChanges,
  type AttendanceChangesByDay,
} from './demoAttendanceStorage';

type AttendanceMessage =
  { type: 'request' } | { type: 'changes'; changes: AttendanceChanges };

const emptyAttendance: DemoAttendance = {};

function openAttendanceArchive(presetIds: ReadonlySet<string> | undefined): {
  storage?: Storage;
  changes: AttendanceChangesByDay;
  unavailable: boolean;
} {
  if (!presetIds || typeof window === 'undefined')
    return { changes: {}, unavailable: false };
  try {
    const storage = window.localStorage;
    return {
      storage,
      changes: loadStoredAttendance(storage, presetIds),
      unavailable: false,
    };
  } catch {
    return { changes: {}, unavailable: true };
  }
}

function compareChanges(a: AttendanceChange, b: AttendanceChange) {
  return (
    (a.record.clockInAt ?? -1) - (b.record.clockInAt ?? -1) ||
    a.revision - b.revision ||
    (a.record.handoffAt ?? -1) - (b.record.handoffAt ?? -1) ||
    (a.record.clockOut?.at ?? -1) - (b.record.clockOut?.at ?? -1) ||
    (a.record.parentCollectedAt ?? -1) - (b.record.parentCollectedAt ?? -1)
  );
}

export function useDemoAttendance(
  day: string,
  initialize: () => DemoAttendance,
  sharedChildIds: ReadonlySet<string> | undefined,
) {
  const [archive] = useState(() => openAttendanceArchive(sharedChildIds));
  const [archiveUnavailable, setArchiveUnavailable] = useState(
    archive.unavailable,
  );
  const [attendanceByDay, setAttendanceByDay] = useState<DemoAttendanceByDay>(
    () => {
      const days: Record<string, DemoAttendance> = { [day]: initialize() };
      for (const [date, changes] of Object.entries(archive.changes)) {
        const records = (days[date] ??= {});
        for (const [id, change] of Object.entries(changes)) {
          if (change) records[id] = change.record;
        }
      }
      return days;
    },
  );
  const current = useRef(attendanceByDay);
  const changesByDay = useRef(archive.changes);
  const sync = useRef<{
    day: string;
    channel: BroadcastChannel;
  } | null>(null);

  const saveChange = useCallback(
    (date: string, id: string, change: AttendanceChange) => {
      if (!archive.storage) return;
      try {
        storeAttendanceChange(archive.storage, date, id, change);
      } catch {
        setArchiveUnavailable(true);
      }
    },
    [archive.storage],
  );

  useEffect(() => {
    if (!sharedChildIds) return;

    function receive(date: string, changes: AttendanceChanges) {
      const known = (changesByDay.current[date] ??= {});
      const received: DemoAttendance = {};
      for (const [id, change] of Object.entries(changes)) {
        if (!sharedChildIds?.has(id) || !change) continue;
        const previous = known[id];
        const incomingWins = !previous || compareChanges(change, previous) > 0;
        const latest = incomingWins ? change : previous;
        const other = incomingWins ? previous : change;
        const record = other
          ? keepParentCollection(latest.record, other.record)
          : latest.record;
        known[id] = {
          revision: Math.max(change.revision, previous?.revision ?? 0),
          record,
        };
        saveChange(date, id, known[id]);
        if (record !== previous?.record) received[id] = record;
      }
      if (Object.keys(received).length === 0) return;

      current.current = {
        ...current.current,
        [date]: { ...current.current[date], ...received },
      };
      setAttendanceByDay(current.current);
    }

    function onStorage(event: StorageEvent) {
      if (event.storageArea !== archive.storage || !sharedChildIds) return;
      const stored = readStoredAttendanceChange(
        event.key,
        event.newValue,
        sharedChildIds,
      );
      if (stored) receive(stored.day, { [stored.id]: stored.change });
    }
    window.addEventListener('storage', onStorage);

    const channel =
      typeof window.BroadcastChannel === 'function'
        ? new window.BroadcastChannel(
            `sunflower-connect-preview-attendance:${day}`,
          )
        : undefined;
    if (channel) {
      sync.current = { day, channel };
      channel.onmessage = ({ data }: MessageEvent<AttendanceMessage>) => {
        if (day !== schoolDayAt(Date.now())) return;
        if (data?.type === 'request') {
          const changes = changesByDay.current[day];
          if (changes && Object.keys(changes).length > 0) {
            channel.postMessage({
              type: 'changes',
              changes,
            } satisfies AttendanceMessage);
          }
        } else if (data?.type === 'changes' && data.changes) {
          receive(day, data.changes);
        }
      };
      channel.postMessage({ type: 'request' } satisfies AttendanceMessage);
    }

    return () => {
      sync.current = null;
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, [archive.storage, day, saveChange, sharedChildIds]);

  const updateAttendance = useCallback(
    (update: (records: DemoAttendance) => DemoAttendance) => {
      if (day !== schoolDayAt(Date.now())) return false;
      const previous = current.current[day] ?? emptyAttendance;
      const next = update(previous);
      if (previous === next) return false;

      current.current = { ...current.current, [day]: next };
      setAttendanceByDay(current.current);
      if (!sharedChildIds) return true;

      // Only IDs shared by the demo roster refer to the same child in every tab.
      const known = (changesByDay.current[day] ??= {});
      const changes: AttendanceChanges = {};
      for (const id of sharedChildIds) {
        const record = next[id];
        if (!record || record === previous[id]) continue;

        const change = {
          revision: (known[id]?.revision ?? 0) + 1,
          record,
        };
        known[id] = change;
        saveChange(day, id, change);
        changes[id] = change;
      }
      const connection = sync.current;
      if (connection?.day === day && Object.keys(changes).length > 0) {
        connection.channel.postMessage({
          type: 'changes',
          changes,
        } satisfies AttendanceMessage);
      }
      return true;
    },
    [day, saveChange, sharedChildIds],
  );

  return [
    attendanceByDay[day] ?? emptyAttendance,
    updateAttendance,
    attendanceByDay,
    archiveUnavailable,
  ] as const;
}
