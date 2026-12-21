import type { DemoAttendance, DemoAttendanceByDay } from './demoAttendance';
import {
  holidayDays,
  programKind,
  type SchoolCalendar,
} from '../admin/schoolCalendar';
import {
  enrollmentOf,
  type EnrollmentMap,
  type ProgramEnrollment,
} from './studentPrograms';
import { expectedOnProgramDay } from './absenceWindow';

export const plannedAttendanceKinds = [
  'regular',
  'weekend',
  'holiday',
] as const;
export type PlannedAttendanceKind = (typeof plannedAttendanceKinds)[number];
export type AttendancePlan = (
  studentId: string,
  day: string,
) => PlannedAttendanceKind | undefined;

/** The monthly plan includes future, scheduled days as well as past days. */
export function createAttendancePlan(
  calendar: SchoolCalendar,
  programs: EnrollmentMap,
  enrollments: readonly ProgramEnrollment[],
  minimumDay?: string,
): AttendancePlan {
  const programDays = holidayDays(calendar.holidayPrograms);
  const listedByDay = new Map<string, Set<string>>();
  for (const { day, studentId } of enrollments) {
    const listed = listedByDay.get(day) ?? new Set<string>();
    listed.add(studentId);
    listedByDay.set(day, listed);
  }
  return (studentId, day) => {
    if (minimumDay && day < minimumDay) return undefined;
    const enrollment = enrollmentOf(programs, studentId);
    const listed = listedByDay.get(day);
    if (calendar.closures[day])
      return listed?.has(studentId) ? 'holiday' : undefined;
    const programId = programDays[day];
    const program = programId ? calendar.holidayPrograms[programId] : undefined;
    if (program) {
      const kind = programKind(program);
      return expectedOnProgramDay(
        kind,
        enrollment,
        listed?.has(studentId) === true,
        Boolean(listed?.size),
      )
        ? kind
        : undefined;
    }
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    return enrollment.regular && weekday >= 1 && weekday <= 5
      ? 'regular'
      : undefined;
  };
}

/** The kind of school day an attended day counts as in the chart. */
export type AttendanceDayKind = (
  day: string,
) => PlannedAttendanceKind | undefined;

export function plannedAttendanceTotal(
  days: Record<PlannedAttendanceKind, number>,
) {
  return days.regular + days.weekend + days.holiday;
}

export type AttendanceReportStudent = {
  id: string;
  name: string;
  classroom: string;
  /** Inactive and graduated students stay in history but not in the filter. */
  active?: boolean;
};

export function dailyCheckIns(
  students: AttendanceReportStudent[],
  records: DemoAttendance | undefined,
) {
  return students.flatMap((student) => {
    const entry = records?.[student.id];
    return entry?.clockInAt === undefined
      ? []
      : [
          {
            student,
            firstClockInAt: entry.firstClockInAt ?? entry.clockInAt,
            clockInAt: entry.clockInAt,
            clockOutAt: entry.clockOut?.at,
          },
        ];
  });
}

export function monthStart(month: string) {
  return new Date(`${month}-01T00:00:00Z`);
}

export function earliestAttendanceDay(today: string) {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 364);
  return date.toISOString().slice(0, 10);
}

export function adjacentMonth(month: string, offset: number) {
  const date = monthStart(month);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function summarizeAttendanceMonth(
  month: string,
  today: string,
  attendanceByDay: DemoAttendanceByDay,
  students: AttendanceReportStudent[],
  locale: string,
  // Splits each student's attended days into regular, weekend and holiday;
  // without it every attended day counts as regular.
  dayKind?: AttendanceDayKind,
  programs?: EnrollmentMap,
) {
  const monthEnd = monthStart(adjacentMonth(month, 1));
  monthEnd.setUTCDate(0);

  const studentDays = new Map<string, Record<PlannedAttendanceKind, number>>();
  let recordedDays = 0;
  let total = 0;
  const dates = Array.from({ length: monthEnd.getUTCDate() }, (_, index) => {
    const dayNumber = index + 1;
    const date = `${month}-${String(dayNumber).padStart(2, '0')}`;
    const records = attendanceByDay[date];
    const available =
      date <= today && (records !== undefined || date === today);
    const checkIns = available ? dailyCheckIns(students, records) : [];
    if (available) recordedDays += 1;
    const kind = dayKind?.(date) ?? 'regular';
    for (const { student } of checkIns) {
      const days = studentDays.get(student.id) ?? {
        regular: 0,
        weekend: 0,
        holiday: 0,
      };
      days[kind] += 1;
      studentDays.set(student.id, days);
    }
    total += checkIns.length;
    return { date, dayNumber, count: available ? checkIns.length : undefined };
  });
  // The chart shows current students only; graduated and inactive students
  // still count in each day's total.
  const chartStudents = students
    .filter(({ active }) => active !== false)
    .map(({ id, name }) => {
      const enrollment = enrollmentOf(programs, id);
      const group: 'regular' | 'weekend' =
        enrollment.weekend && !enrollment.regular ? 'weekend' : 'regular';
      const attended = studentDays.get(id) ?? {
        regular: 0,
        weekend: 0,
        holiday: 0,
      };
      return {
        id,
        name,
        count: plannedAttendanceTotal(attended),
        group,
        attended,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, locale));

  // With enrollments known, the chart and PDF list each class separately.
  const byProgram = programs !== undefined;
  return { month, today, dates, recordedDays, total, chartStudents, byProgram };
}

export type MonthlyAttendanceReport = ReturnType<
  typeof summarizeAttendanceMonth
>;
