import {
  onSnapshot,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import { isCalendarDay } from './schoolCalendar';

/**
 * The day the school started using the app: `startedOn` (YYYY-MM-DD, set by
 * the operator) or else the day an administrator created it in the app.
 * Undefined when the school has neither.
 */
export function schoolStartDay(data: Record<string, unknown> | undefined) {
  if (!data) return undefined;
  if (typeof data.startedOn === 'string' && isCalendarDay(data.startedOn))
    return data.startedOn;
  return data.createdAt instanceof Timestamp
    ? schoolDayAt(data.createdAt.toMillis())
    : undefined;
}

/** The same date a year earlier; 29 February becomes 28 February. */
export function yearBefore(day: string) {
  const year = Number(day.slice(0, 4)) - 1;
  const monthDay = day.slice(5);
  return monthDay === '02-29' ? `${year}-02-28` : `${year}-${monthDay}`;
}

/**
 * The first day whose closure days the settings still show: the school's
 * start day, but never more than a year back (owner's decision, 2026-12-24).
 * Days before today are shown read-only.
 */
export function closureHistoryStart(today: string, startDay?: string) {
  const earliest = yearBefore(today);
  if (!startDay || startDay < earliest) return earliest;
  return startDay > today ? today : startDay;
}

/** Watches the school's start day; null when it has none. */
export function watchSchoolStart(
  school: DocumentReference,
  onStart: (day: string | null) => void,
  onError: () => void,
) {
  return onSnapshot(
    school,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      onStart(schoolStartDay(snapshot.data()) ?? null);
    },
    onError,
  );
}
