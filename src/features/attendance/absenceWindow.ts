import {
  doc,
  onSnapshot,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { validSchoolHours, type SchoolHours } from '../admin/openingTime';
import { watchOpeningTime } from '../admin/schoolOpeningTime';

/** What decides whether a student who has not checked in counts as absent. */
export type AbsenceWindow = {
  hours?: SchoolHours;
  /** When today's attendance was last saved and reset, if it was. */
  resetAt?: number;
};

const schoolClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Los_Angeles',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * A student without a check-in is absent only between the configured
 * opening and closing times. Before opening, after closing, or after a
 * manual save-and-reset made since opening, they are simply not checked in.
 * Without configured hours the earlier behaviour (absent) is kept.
 */
export function isAbsenceTime(window: AbsenceWindow | undefined, now: number) {
  const hours = window?.hours;
  if (!hours || !validSchoolHours(hours)) return true;
  const time = schoolClock.format(now);
  if (time < hours.openingTime || time >= hours.closingTime) return false;
  if (
    window.resetAt !== undefined &&
    schoolClock.format(window.resetAt) >= hours.openingTime
  )
    return false;
  return true;
}

const connectNothing = () => Promise.resolve();

export const notCheckedInLabel = ['Not checked in', '未签到'] as const;
export const absentLabel = ['Absent', '缺席'] as const;

/**
 * Watches the school hours and today's attendance control document. Either
 * may be unreadable (for example before the rules allow it); the window then
 * falls back to the earlier always-absent behaviour.
 */
export function useAbsenceWindow(
  school: DocumentReference,
  day: string,
  /** Signs in first when the screen manages its own account. */
  connect: () => Promise<unknown> = connectNothing,
  attempt = 0,
) {
  const [hours, setHours] = useState<SchoolHours>();
  const [resetAt, setResetAt] = useState<number>();

  useEffect(() => {
    let mounted = true;
    let stopHours: (() => void) | undefined;
    let stopControl: (() => void) | undefined;
    setResetAt(undefined);
    void connect().then(
      () => {
        if (!mounted) return;
        stopHours = watchOpeningTime(
          school,
          (time) => setHours(time),
          () => setHours(undefined),
        );
        stopControl = onSnapshot(
          doc(school, 'attendanceDays', day),
          (snapshot) => {
            const value: unknown = snapshot.data()?.resetAt;
            setResetAt(
              value instanceof Timestamp ? value.toMillis() : undefined,
            );
          },
          () => setResetAt(undefined),
        );
      },
      () => undefined,
    );
    return () => {
      mounted = false;
      stopHours?.();
      stopControl?.();
    };
    // connect is a stable module function for each screen; attempt restarts.
  }, [school, day, attempt, connect]);

  return { hours, resetAt } satisfies AbsenceWindow;
}
