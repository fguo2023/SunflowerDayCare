import {
  doc,
  onSnapshot,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { validSchoolHours, type SchoolHours } from '../admin/openingTime';
import { watchOpeningTime } from '../admin/schoolOpeningTime';
import { hoursOnDay, type ProgramKind } from '../admin/schoolCalendar';
import { studentsOnLeave, watchDisplayLeaves } from './studentLeaves';
import {
  enrollmentOf,
  listedStudents,
  watchProgramEnrollments,
  watchStudentEnrollments,
  type EnrollmentMap,
  type StudentEnrollment,
} from './studentPrograms';

/** What decides whether a student who has not checked in counts as absent. */
export type AbsenceWindow = {
  /** The Los Angeles school date (YYYY-MM-DD) the window is for. */
  day?: string;
  hours?: SchoolHours;
  /** When today's attendance was last saved and reset, if it was. */
  resetAt?: number;
  /** Students on leave today: shown as on leave, not absent. */
  onLeave?: ReadonlySet<string>;
  /** Which programs each student enrolled in (regular and/or weekend). */
  programs?: EnrollmentMap;
  /** On a weekend or holiday program day: the students on that day's list. */
  enrolled?: ReadonlySet<string>;
  /** A list was saved for the day, even one with nobody on it. */
  listSaved?: boolean;
};

/**
 * Who is expected on a program day. Once a day has a list, the list decides.
 * A weekend program day without any list yet expects its weekend students,
 * so nothing needs doing for an ordinary weekend; saving a list (where a
 * weekend student may be left out) takes over from then on. A holiday
 * program day always needs its list.
 */
export function expectedOnProgramDay(
  kind: ProgramKind,
  enrollment: StudentEnrollment,
  listed: boolean,
  dayHasList: boolean,
) {
  if (dayHasList) return listed;
  return kind === 'weekend' && enrollment.weekend;
}

/** Monday to Friday; regular-class days fall only on these. */
function isWeekday(day: string) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday >= 1 && weekday <= 5;
}

/**
 * Whether a student belongs on today's board. On a weekend or holiday
 * program day see expectedOnProgramDay; on regular days (Monday to Friday)
 * every student enrolled in the regular program is expected without being
 * added; an ordinary Saturday or Sunday expects nobody. Until the lists
 * load, everyone is shown.
 */
export function isExpectedToday(
  window: AbsenceWindow | undefined,
  studentId: string,
) {
  const hours = window?.hours;
  // A closure day (holiday): only the students listed for that day come.
  if (hours?.closed !== undefined)
    return window?.enrolled?.has(studentId) ?? true;
  if (hours?.programName !== undefined) {
    if (!window?.enrolled || !window.programs) return true;
    return expectedOnProgramDay(
      hours.programKind ?? 'holiday',
      enrollmentOf(window.programs, studentId),
      window.enrolled.has(studentId),
      window.listSaved ?? window.enrolled.size > 0,
    );
  }
  if (window?.day !== undefined && !isWeekday(window.day)) return false;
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
  // Nobody is absent on a closure day, except students listed to come that
  // day, who are absent during the regular hours like on any other day.
  if (hours?.closed && !window?.enrolled?.size) return false;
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
/**
 * The display never calls anyone absent (owner, 2026-12-29): absence is a
 * report figure (expected today, not on leave, no check-in); the live board
 * shows who is still to check in.
 */
export const awaitingCheckInLabel = ['Awaiting check-in', '待签到'] as const;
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
  const [listSaved, setListSaved] = useState<boolean>();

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
    setListSaved(undefined);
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
          (list) => {
            setEnrolled(
              new Set(listedStudents(list).map(({ studentId }) => studentId)),
            );
            setListSaved(list.length > 0);
          },
          () => {
            setEnrolled(undefined);
            setListSaved(undefined);
          },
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
    day,
    hours,
    resetAt,
    onLeave,
    programs,
    enrolled,
    listSaved,
  } satisfies AbsenceWindow;
}
