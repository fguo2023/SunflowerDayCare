import type { DocumentReference } from 'firebase/firestore';
import { loadAttendanceMonth } from '../attendance/EmulatorAttendanceReports';
import {
  attendanceKindFor,
  createAttendancePlan,
} from '../attendance/attendanceReport';
import {
  summarizePeriod,
  type StudentPeriodSummary,
} from '../attendance/periodReport';
import { createInactivityLoader } from '../attendance/studentInactivity';
import {
  onLeaveDay,
  watchDisplayLeaves,
  type LeaveRange,
} from '../attendance/studentLeaves';
import {
  enrollmentOf,
  type EnrollmentMap,
  type ProgramEnrollment,
  watchProgramEnrollments,
  watchStudentEnrollments,
} from '../attendance/studentPrograms';
import type { SchoolStudent } from '../attendance/useStudentRoster';
import { emptyCalendar, scheduleOn } from './schoolCalendar';
import type { SchoolHours } from './openingTime';
import { watchOpeningTime } from './schoolOpeningTime';
import { periodMonths, type Period } from './schoolTerm';

/** The first server value of a watch, then stops watching. */
function firstValue<T>(
  watch: (
    onValue: (value: T | undefined) => void,
    onError: () => void,
  ) => () => void,
) {
  return new Promise<T>((resolve, reject) => {
    let done = false;
    // The first value can arrive before watch() returns its unsubscribe.
    const end = () => queueMicrotask(() => stop());
    const stop = watch(
      (value) => {
        if (done || value === undefined) return;
        done = true;
        resolve(value);
        end();
      },
      () => {
        if (done) return;
        done = true;
        reject(new Error('Could not read the school settings.'));
        end();
      },
    );
  });
}

/**
 * Reads a whole period (before a new term) from the server and counts every student's
 * months. Uses the current calendar, programs and day lists, like the
 * monthly report.
 */
export async function loadPeriodSummary(
  school: DocumentReference,
  year: Period,
  today: string,
  students: readonly SchoolStudent[],
  locale: string,
  onMonth: (done: number, total: number) => void = () => {},
): Promise<StudentPeriodSummary[]> {
  const months = periodMonths(year);
  const from = year.startDate;
  const [hours, programs, enrollments, leaves] = await Promise.all([
    firstValue<SchoolHours>((on, error) => watchOpeningTime(school, on, error)),
    firstValue<EnrollmentMap>((on, error) =>
      watchStudentEnrollments(school, on, error),
    ),
    firstValue<ProgramEnrollment[]>((on, error) =>
      watchProgramEnrollments(school, from, on, error),
    ),
    firstValue<LeaveRange[]>((on, error) =>
      watchDisplayLeaves(school, from, on, error),
    ),
  ]);
  const inactiveOn = await createInactivityLoader(
    school,
    today,
    from,
  )(months[0]);
  const records = {};
  onMonth(0, months.length);
  for (const [index, month] of months.entries()) {
    Object.assign(
      records,
      await loadAttendanceMonth(school, month, today, true, from),
    );
    onMonth(index + 1, months.length);
  }
  const calendar = hours.calendar ?? emptyCalendar;
  const plan = createAttendancePlan(calendar, programs, enrollments, from);
  const summaries = summarizePeriod({
    startDate: year.startDate,
    // Days after today are not counted yet, so booked leave is not either.
    endDate: year.endDate < today ? year.endDate : today,
    months,
    records,
    students: students.map((student) => ({ ...student, classroom: '' })),
    dayKind: (day) => {
      const schedule = scheduleOn(calendar, day);
      return attendanceKindFor(
        day,
        schedule.kind === 'closed'
          ? 'closed'
          : schedule.kind === 'holiday'
            ? schedule.programKind
            : undefined,
      );
    },
    expected: (id, day) => !inactiveOn(id, day) && Boolean(plan(id, day)),
    onLeave: (id, day) =>
      leaves.some((leave) => leave.studentId === id && onLeaveDay(leave, day)),
    groupOf: (id) => {
      const enrollment = enrollmentOf(programs, id);
      return enrollment.weekend && !enrollment.regular ? 'weekend' : 'regular';
    },
  });
  const order = { regular: 0, weekend: 1 };
  return summaries.sort(
    (a, b) =>
      order[a.group ?? 'regular'] - order[b.group ?? 'regular'] ||
      Number(b.active) - Number(a.active) ||
      a.name.localeCompare(b.name, locale),
  );
}
