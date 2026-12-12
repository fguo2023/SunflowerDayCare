import { useCallback, useEffect, useRef, useState } from 'react';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import {
  keepParentCollection,
  type DemoAttendance,
  type DemoAttendanceByDay,
} from './demoAttendance';

type AttendanceChange = {
  revision: number;
  record: NonNullable<DemoAttendance[string]>;
};

type AttendanceChanges = Record<string, AttendanceChange | undefined>;

type AttendanceMessage =
  { type: 'request' } | { type: 'changes'; changes: AttendanceChanges };

const emptyAttendance: DemoAttendance = {};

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
  const [attendanceByDay, setAttendanceByDay] = useState<DemoAttendanceByDay>(
    () => ({
      [day]: initialize(),
    }),
  );
  const current = useRef(attendanceByDay);
  const sync = useRef<{
    day: string;
    channel: BroadcastChannel;
    changes: AttendanceChanges;
  } | null>(null);

  useEffect(() => {
    if (!sharedChildIds || typeof window.BroadcastChannel !== 'function')
      return;

    const channel = new window.BroadcastChannel(
      `sunflower-connect-preview-attendance:${day}`,
    );
    const changes: AttendanceChanges = {};
    sync.current = { day, channel, changes };
    channel.onmessage = ({ data }: MessageEvent<AttendanceMessage>) => {
      if (day !== schoolDayAt(Date.now())) return;
      if (data?.type === 'request') {
        if (Object.keys(changes).length > 0) {
          channel.postMessage({
            type: 'changes',
            changes,
          } satisfies AttendanceMessage);
        }
        return;
      }
      if (data?.type !== 'changes' || !data.changes) return;

      const received: DemoAttendance = {};
      for (const [id, change] of Object.entries(data.changes)) {
        if (!sharedChildIds.has(id) || !change) continue;
        const previous = changes[id];
        const incomingWins = !previous || compareChanges(change, previous) > 0;
        const latest = incomingWins ? change : previous;
        const other = incomingWins ? previous : change;
        const record = other
          ? keepParentCollection(latest.record, other.record)
          : latest.record;
        if (record === previous?.record) continue;

        changes[id] = {
          revision: Math.max(change.revision, previous?.revision ?? 0),
          record,
        };
        received[id] = record;
      }
      if (Object.keys(received).length === 0) return;

      current.current = {
        ...current.current,
        [day]: { ...current.current[day], ...received },
      };
      setAttendanceByDay(current.current);
    };
    channel.postMessage({ type: 'request' } satisfies AttendanceMessage);

    return () => {
      sync.current = null;
      channel.close();
    };
  }, [day, sharedChildIds]);

  const updateAttendance = useCallback(
    (update: (records: DemoAttendance) => DemoAttendance) => {
      if (day !== schoolDayAt(Date.now())) return false;
      const previous = current.current[day] ?? emptyAttendance;
      const next = update(previous);
      if (previous === next) return false;

      current.current = { ...current.current, [day]: next };
      setAttendanceByDay(current.current);
      const connection = sync.current;
      if (!sharedChildIds || connection?.day !== day) return true;

      // Only IDs shared by the demo roster refer to the same child in every tab.
      const changes: AttendanceChanges = {};
      for (const id of sharedChildIds) {
        const record = next[id];
        if (!record || record === previous[id]) continue;

        const change = {
          revision: (connection.changes[id]?.revision ?? 0) + 1,
          record,
        };
        connection.changes[id] = change;
        changes[id] = change;
      }
      if (Object.keys(changes).length > 0) {
        connection.channel.postMessage({
          type: 'changes',
          changes,
        } satisfies AttendanceMessage);
      }
      return true;
    },
    [day, sharedChildIds],
  );

  return [
    attendanceByDay[day] ?? emptyAttendance,
    updateAttendance,
    attendanceByDay,
  ] as const;
}
