import type { DocumentReference } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import { AttendancePanel } from './AttendancePanel';
import { TeacherAttendance } from './TeacherAttendance';
import type { DemoAttendance } from './demoAttendance';
import { saveAttendance, watchAttendance } from './firebaseAttendance';
import { useSchoolDay } from './useSchoolDay';
import type { SchoolStudent } from './useStudentRoster';

type AttendanceProps = {
  school: DocumentReference;
  students: SchoolStudent[];
  role: 'admin' | 'teacher';
};

export function EmulatorAttendance(props: AttendanceProps) {
  const day = useSchoolDay();
  return <DayAttendance key={day} day={day} {...props} />;
}

function DayAttendance({
  school,
  students,
  role,
  day,
}: AttendanceProps & { day: string }) {
  const { t } = useLocale();
  const [records, setRecords] = useState<DemoAttendance>();
  const [denied, setDenied] = useState(false);
  const [status, setStatus] = useState<'saving' | 'failed'>();
  const saving = useRef(false);

  useEffect(
    () => watchAttendance(school, day, setRecords, () => setDenied(true)),
    [school, day],
  );

  async function update(studentId: string, action: 'in' | 'out') {
    if (saving.current || !records) return;
    if (
      action === 'in' &&
      !students.some(({ id, active }) => id === studentId && active)
    )
      return;
    saving.current = true;
    setStatus('saving');
    try {
      await saveAttendance(school, day, studentId, action, records[studentId]);
      setStatus(undefined);
    } catch {
      setStatus('failed');
    } finally {
      saving.current = false;
    }
  }

  if (denied) {
    return (
      <p role="alert">
        {t(
          'Could not read school attendance. Refresh to try again.',
          '无法读取本园考勤，请刷新页面重试。',
        )}
      </p>
    );
  }
  if (!records) {
    return (
      <p role="status">
        {t('Connecting to today’s attendance…', '正在连接今日考勤…')}
      </p>
    );
  }

  const roster = students.filter(
    ({ id, active }) =>
      active ||
      (records[id]?.clockInAt !== undefined && !records[id]?.clockOut),
  );

  return (
    <div className="family-panel">
      <p className="pickup-status">
        {t('School date', '园所日期')} <time dateTime={day}>{day}</time>
      </p>
      {status === 'saving' && (
        <p role="status">{t('Saving attendance…', '正在保存考勤…')}</p>
      )}
      {status === 'failed' && (
        <p role="alert">
          {t(
            'Attendance could not be updated. Check the current status and try again.',
            '考勤更新未完成，请查看当前状态后重试。',
          )}
        </p>
      )}
      {role === 'teacher' ? (
        <TeacherAttendance
          roster={roster}
          records={records}
          arrivals={[]}
          upcoming={[]}
          onClockIn={(id) => void update(id, 'in')}
          onClockOut={(id) => void update(id, 'out')}
        />
      ) : (
        <AttendancePanel
          roster={roster.map((student) => ({ ...student, classroom: '' }))}
          records={records}
          today={day}
          onClockIn={(id) => void update(id, 'in')}
        />
      )}
    </div>
  );
}
