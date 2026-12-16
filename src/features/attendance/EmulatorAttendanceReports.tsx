import {
  collection,
  getDocsFromServer,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { useCallback } from 'react';
import { AttendanceHistory } from './AttendanceHistory';
import { useSchoolDay } from './useSchoolDay';
import type { DemoAttendance, DemoAttendanceByDay } from './demoAttendance';
import type { SchoolStudent } from './useStudentRoster';

function daysBefore(day: string, count: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - count);
  return date.toISOString().slice(0, 10);
}

export async function loadAttendanceMonth(
  school: DocumentReference,
  month: string,
  today: string,
): Promise<DemoAttendanceByDay> {
  const minimumDay = daysBefore(today, 364);
  const first = new Date(`${month}-01T00:00:00Z`);
  const dates: string[] = [];
  while (first.toISOString().slice(0, 7) === month) {
    const day = first.toISOString().slice(0, 10);
    if (day >= minimumDay && day <= today) dates.push(day);
    first.setUTCDate(first.getUTCDate() + 1);
  }
  const days = await Promise.all(
    dates.map(async (day) => {
      const snapshot = await getDocsFromServer(
        collection(school, 'attendanceArchives', day, 'records'),
      );
      const entries: DemoAttendance = {};
      const archived = snapshot.docs
        .map((record) => record.data())
        .sort((a, b) => a.generation - b.generation);
      for (const data of archived) {
        const { studentId, firstClockInAt, clockInAt, clockOutAt, generation } =
          data;
        if (
          typeof studentId !== 'string' ||
          !Number.isInteger(generation) ||
          !(firstClockInAt instanceof Timestamp) ||
          !(clockInAt instanceof Timestamp) ||
          (clockOutAt !== null && !(clockOutAt instanceof Timestamp))
        ) {
          throw new Error('Invalid attendance record.');
        }
        const previous = entries[studentId];
        entries[studentId] = {
          firstClockInAt: Math.min(
            previous?.firstClockInAt ?? firstClockInAt.toMillis(),
            firstClockInAt.toMillis(),
          ),
          clockInAt: clockInAt.toMillis(),
          ...(clockOutAt && {
            clockOut: {
              at: clockOutAt.toMillis(),
              method: 'manual' as const,
            },
          }),
        };
      }
      return [day, entries] as const;
    }),
  );
  return Object.fromEntries(days);
}

export function EmulatorAttendanceReports({
  school,
  students,
}: {
  school: DocumentReference;
  students: SchoolStudent[];
}) {
  const today = useSchoolDay();
  const minimumDay = daysBefore(today, 364);
  const loadMonth = useCallback(
    (month: string) => loadAttendanceMonth(school, month, today),
    [school, today],
  );

  return (
    <AttendanceHistory
      today={today}
      minimumDay={minimumDay}
      attendanceByDay={{}}
      students={students.map((student) => ({ ...student, classroom: '' }))}
      loadMonth={loadMonth}
    />
  );
}
