import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { useCallback, useState } from 'react';
import { attendanceArchiveEnabled } from '../../config/firebaseEmulator';
import { AttendanceHistory } from './AttendanceHistory';
import { AttendanceArchiveCorrections } from './AttendanceArchiveCorrections';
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
  includeCorrections = true,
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
      const archive = doc(school, 'attendanceArchives', day);
      const header =
        day === today ? (await getDocFromServer(archive)).data() : undefined;
      const entries: DemoAttendance = {};
      if (
        day === today &&
        !(header?.scheduledAt instanceof Timestamp) &&
        header?.archiveSource !== 'scheduled'
      ) {
        return [day, entries] as const;
      }
      const [snapshot, corrections] = await Promise.all([
        getDocsFromServer(
          collection(
            archive,
            header?.frozen === true ? 'scheduledRecords' : 'records',
          ),
        ),
        includeCorrections
          ? getDocsFromServer(collection(archive, 'corrections'))
          : undefined,
      ]);
      const scheduledAt: unknown = header?.scheduledAt;
      const corrected = new Map(
        corrections?.docs.flatMap((record) => {
          const { recordedAt, clockOutAt } = record.data();
          if (
            !(clockOutAt instanceof Timestamp) ||
            (scheduledAt instanceof Timestamp &&
              (!(recordedAt instanceof Timestamp) ||
                recordedAt.toMillis() > scheduledAt.toMillis()))
          )
            return [];
          return [[record.id, clockOutAt] as const];
        }),
      );
      const archived = snapshot.docs
        .map((record) => ({ id: record.id, data: record.data() }))
        .sort((a, b) => a.data.generation - b.data.generation);
      for (const { id, data } of archived) {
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
        const verifiedClockOut = clockOutAt ?? corrected.get(id);
        entries[studentId] = {
          firstClockInAt: Math.min(
            previous?.firstClockInAt ?? firstClockInAt.toMillis(),
            firstClockInAt.toMillis(),
          ),
          clockInAt: clockInAt.toMillis(),
          ...(verifiedClockOut && {
            clockOut: {
              at: verifiedClockOut.toMillis(),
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
  actorUid,
}: {
  school: DocumentReference;
  students: SchoolStudent[];
  actorUid: string;
}) {
  const today = useSchoolDay();
  const minimumDay = daysBefore(today, 364);
  const [revision, setRevision] = useState(0);
  const loadMonth = useCallback(
    (month: string) =>
      loadAttendanceMonth(school, month, today, attendanceArchiveEnabled),
    [school, today],
  );

  return (
    <AttendanceHistory
      today={today}
      minimumDay={minimumDay}
      attendanceByDay={{}}
      students={students.map((student) => ({ ...student, classroom: '' }))}
      loadMonth={loadMonth}
      reportRevision={revision}
      renderDayDetails={
        attendanceArchiveEnabled
          ? (day) => (
              <AttendanceArchiveCorrections
                key={day}
                school={school}
                students={students}
                actorUid={actorUid}
                day={day}
                onSaved={() => setRevision((value) => value + 1)}
              />
            )
          : undefined
      }
    />
  );
}
