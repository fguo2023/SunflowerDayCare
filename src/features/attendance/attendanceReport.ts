import type { DemoAttendance, DemoAttendanceByDay } from './demoAttendance';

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
) {
  const monthEnd = monthStart(adjacentMonth(month, 1));
  monthEnd.setUTCDate(0);

  const studentDays = new Map<string, number>();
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
    for (const { student } of checkIns) {
      studentDays.set(student.id, (studentDays.get(student.id) ?? 0) + 1);
    }
    total += checkIns.length;
    return { date, dayNumber, count: available ? checkIns.length : undefined };
  });
  // The chart shows current students only; graduated and inactive students
  // still count in each day's total.
  const chartStudents = students
    .filter(({ active }) => active !== false)
    .map(({ id, name }) => ({ id, name, count: studentDays.get(id) ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));

  return { month, today, dates, recordedDays, total, chartStudents };
}

export type MonthlyAttendanceReport = ReturnType<
  typeof summarizeAttendanceMonth
>;
