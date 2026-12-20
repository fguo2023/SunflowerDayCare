import type { DemoAttendance } from './demoAttendance';

export type DisplayAttendanceFeed = {
  records: DemoAttendance;
  confirmed: ReadonlySet<string>;
};

/**
 * Combines a progressive attendance update with what the display last showed.
 * A student whose live confirmation was lost (offline or resubscribing) keeps
 * the last server-confirmed status instead of disappearing; the caller marks
 * the board as possibly out of date while that is the case.
 */
export function mergeDisplayAttendance(
  previous: DisplayAttendanceFeed,
  next: DisplayAttendanceFeed,
): DisplayAttendanceFeed {
  const confirmed = new Set([...previous.confirmed, ...next.confirmed]);
  const records: DemoAttendance = {};
  for (const id of confirmed) {
    const record = next.confirmed.has(id)
      ? next.records[id]
      : previous.records[id];
    if (record) records[id] = record;
  }
  return { records, confirmed };
}

/** Returns a set with `name` added or removed, reusing `current` when unchanged. */
export function toggleInSet<T>(
  current: ReadonlySet<T>,
  name: T,
  present: boolean,
): ReadonlySet<T> {
  if (current.has(name) === present) return current;
  const next = new Set(current);
  if (present) next.add(name);
  else next.delete(name);
  return next;
}
