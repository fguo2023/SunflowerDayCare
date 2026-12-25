import {
  collection,
  getDocsFromServer,
  query,
  Timestamp,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { earliestAttendanceDay } from './attendanceReport';

export type RosterChange = {
  studentId: string;
  day: string;
  active: boolean;
  at: number;
};

export type InactiveOn = (studentId: string, day: string) => boolean;

/** A pause includes its first day, but not the Los Angeles day of return.
 * A restore without a start in the window means the pause crossed its edge.
 */
export function inactiveDuring(
  changes: readonly RosterChange[],
  firstDay: string,
): InactiveOn {
  const intervals = new Map<string, { start: string; end?: string }[]>();
  for (const { studentId, day, active } of [...changes].sort(
    (a, b) => a.at - b.at,
  )) {
    const ranges = intervals.get(studentId) ?? [];
    const last = ranges.at(-1);
    if (active) {
      if (!last) ranges.push({ start: firstDay, end: day });
      else if (!last.end) last.end = day;
    } else if (!last || last.end) {
      ranges.push({ start: day });
    }
    intervals.set(studentId, ranges);
  }
  return (studentId, day) =>
    intervals
      .get(studentId)
      ?.some(({ start, end }) => start <= day && (!end || day < end)) ?? false;
}

/**
 * The existing immutable admin log is partitioned by school date. A restore
 * AFTER the selected month can close a pause spanning that entire month.
 * Fetch only status events, reuse finished days for other months and PDF
 * export in this view, and never cache a failed read or today's open log.
 */
export function createInactivityLoader(
  school: DocumentReference,
  today: string,
  minimum = earliestAttendanceDay(today),
) {
  const cache = new Map<string, Promise<RosterChange[]>>();
  async function readDay(day: string) {
    const snapshot = await getDocsFromServer(
      query(
        collection(school, 'managementActivityDays', day, 'events'),
        where('kind', 'in', ['student-deactivated', 'student-restored']),
      ),
    );
    return snapshot.docs.map((entry) => {
      const { at, subjectId, kind } = entry.data();
      if (!(at instanceof Timestamp) || typeof subjectId !== 'string')
        throw new Error('Invalid roster activity.');
      return {
        studentId: subjectId,
        day,
        active: kind === 'student-restored',
        at: at.toMillis(),
      };
    });
  }
  function changesOn(day: string) {
    const saved = cache.get(day);
    if (saved) return saved;
    const request = readDay(day).catch((error) => {
      cache.delete(day);
      throw error;
    });
    if (day < today) cache.set(day, request);
    return request;
  }
  return async (month: string) => {
    const first = [minimum, `${month}-01`].sort()[1];
    const cursor = new Date(`${first}T00:00:00Z`);
    const days: string[] = [];
    while (cursor.toISOString().slice(0, 10) <= today) {
      days.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    const changes: RosterChange[] = [];
    for (let index = 0; index < days.length; index += 14) {
      const batch = await Promise.all(
        days.slice(index, index + 14).map(changesOn),
      );
      changes.push(...batch.flat());
    }
    return inactiveDuring(changes, first);
  };
}
