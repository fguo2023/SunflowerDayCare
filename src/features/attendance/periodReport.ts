import {
  dailyCheckIns,
  type AttendanceDayKind,
  type AttendanceReportStudent,
} from './attendanceReport';
import type { DemoAttendanceByDay } from './demoAttendance';

export type YearCounts = {
  /** Saved school days on which the student was expected (own class). */
  expected: number;
  /** Expected days the student attended: expected = present + absent + leave. */
  present: number;
  regular: number;
  weekend: number;
  holiday: number;
  absent: number;
  leave: number;
};

export type YearMonthRow = YearCounts & { month: string };

export type StudentPeriodSummary = {
  id: string;
  name: string;
  group?: 'regular' | 'weekend';
  active: boolean;
  months: YearMonthRow[];
  totals: YearCounts;
  absentDates: string[];
  leaveDates: string[];
};

const emptyCounts = (): YearCounts => ({
  expected: 0,
  present: 0,
  regular: 0,
  weekend: 0,
  holiday: 0,
  absent: 0,
  leave: 0,
});

/**
 * Every student's period (before a new term) month by month: days attended by type of day
 * (regular, weekend program, holiday), absences and leave. Counted like the
 * monthly report: only saved school days; a student who was expected and
 * did not check in is absent, or on leave if leave covers the day.
 * Students who left during the year are kept when they have any day to show.
 */
export function summarizePeriod({
  startDate,
  endDate,
  months,
  records,
  students,
  dayKind,
  expected,
  onLeave,
  groupOf,
}: {
  startDate: string;
  endDate: string;
  months: string[];
  records: DemoAttendanceByDay;
  students: (AttendanceReportStudent & { active?: boolean })[];
  dayKind: AttendanceDayKind;
  expected: (studentId: string, day: string) => boolean;
  onLeave: (studentId: string, day: string) => boolean;
  groupOf?: (studentId: string) => 'regular' | 'weekend' | undefined;
}): StudentPeriodSummary[] {
  const savedDays = Object.keys(records)
    .filter(
      (day) =>
        day >= startDate &&
        day <= endDate &&
        Object.keys(records[day] ?? {}).length > 0,
    )
    .sort();
  return students
    .map((student) => {
      const rows = new Map(
        months.map((month) => [month, { month, ...emptyCounts() }]),
      );
      const absentDates: string[] = [];
      const leaveDates: string[] = [];
      for (const day of savedDays) {
        const row = rows.get(day.slice(0, 7));
        if (!row) continue;
        const isExpected = expected(student.id, day);
        if (isExpected) row.expected += 1;
        if (dailyCheckIns([student], records[day]).length > 0) {
          row[dayKind(day) ?? 'regular'] += 1;
          if (isExpected) row.present += 1;
          continue;
        }
        if (!isExpected) continue;
        if (onLeave(student.id, day)) {
          row.leave += 1;
          leaveDates.push(day);
        } else {
          row.absent += 1;
          absentDates.push(day);
        }
      }
      const monthRows = [...rows.values()];
      const totals = emptyCounts();
      for (const row of monthRows)
        for (const key of Object.keys(totals) as (keyof YearCounts)[])
          totals[key] += row[key];
      const group = groupOf?.(student.id);
      return {
        id: student.id,
        name: student.name,
        ...(group && { group }),
        active: student.active !== false,
        months: monthRows,
        totals,
        absentDates,
        leaveDates,
      };
    })
    .filter(
      ({ active, totals }) =>
        active || Object.values(totals).some((count) => count > 0),
    );
}
