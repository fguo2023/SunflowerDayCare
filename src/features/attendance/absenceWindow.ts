import {
  doc,
  onSnapshot,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { validSchoolHours, type SchoolHours } from '../admin/openingTime';
import { watchOpeningTime } from '../admin/schoolOpeningTime';
import { hoursOnDay } from '../admin/schoolCalendar';
import { studentsOnLeave, watchDisplayLeaves } from './studentLeaves';
import {
  enrollmentOf,
  watchProgramEnrollments,
  watchStudentEnrollments,
  type EnrollmentMap,
} from './studentPrograms';

/** What decides whether a student who has not checked in counts as absent. */
export type AbsenceWindow = {
  hours?: SchoolHours;
  /** When today's attendance was last saved and reset, if it was. */
  resetAt?: number;
  /** Students on leave today: shown as on leave, not absent. */
  onLeave?: ReadonlySet<string>;
  /** Which programs each student enrolled in (regular and/or weekend). */
  programs?: EnrollmentMap;
  /** On a weekend or holiday program day: the students on that day's list. */
  enrolled?: ReadonlySet<string>;
};

/**
 * Whether a student belongs on today's board. On a weekend or holiday
 * program day only the students on that day's list do; on regular days the
 * students enrolled in the regular program. Until the lists load, everyone
 * is shown.
 */
export function isExpectedToday(
  window: AbsenceWindow | undefined,
  studentId: string,
) {
  if (window?.hours?.programName !== undefined)
    return window.enrolled?.has(studentId) ?? true;
  return enrollmentOf(window?.programs, studentId).regular;
}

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
  // Nobody is absent on a closure day.
  if (hours?.closed) return false;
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
export const onLeaveLabel = ['On leave', '请假'] as const;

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
  const [onLeave, setOnLeave] = useState<ReadonlySet<string>>();
  const [programs, setPrograms] = useState<EnrollmentMap>();
  const [enrolled, setEnrolled] = useState<ReadonlySet<string>>();

  useEffect(() => {
    let mounted = true;
    let stopHours: (() => void) | undefined;
    let stopControl: (() => void) | undefined;
    let stopLeaves: (() => void) | undefined;
    let stopPrograms: (() => void) | undefined;
    let stopEnrollments: (() => void) | undefined;
    setResetAt(undefined);
    setOnLeave(undefined);
    setPrograms(undefined);
    setEnrolled(undefined);
    void connect().then(
      () => {
        if (!mounted) return;
        stopHours = watchOpeningTime(
          school,
          (time) => setHours(hoursOnDay(time, day)),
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
        stopLeaves = watchDisplayLeaves(
          school,
          day,
          (leaves) => setOnLeave(studentsOnLeave(leaves, day)),
          () => setOnLeave(undefined),
        );
        stopPrograms = watchStudentEnrollments(school, setPrograms, () =>
          setPrograms(undefined),
        );
        stopEnrollments = watchProgramEnrollments(
          school,
          day,
          (list) =>
            setEnrolled(new Set(list.map(({ studentId }) => studentId))),
          () => setEnrolled(undefined),
          true,
        );
      },
      () => undefined,
    );
    return () => {
      mounted = false;
      stopHours?.();
      stopControl?.();
      stopLeaves?.();
      stopPrograms?.();
      stopEnrollments?.();
    };
    // connect is a stable module function for each screen; attempt restarts.
  }, [school, day, attempt, connect]);

  return {
    hours,
    resetAt,
    onLeave,
    programs,
    enrolled,
  } satisfies AbsenceWindow;
}
