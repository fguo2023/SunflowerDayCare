import { useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import { AttendanceMonthSummary } from './AttendanceMonthSummary';
import {
  dailyCheckIns,
  type AttendanceReportStudent,
} from './attendanceReport';
import type { DemoAttendanceByDay } from './demoAttendance';

export function AttendanceHistory({
  today,
  attendanceByDay,
  archiveUnavailable,
  students,
}: {
  today: string;
  attendanceByDay: DemoAttendanceByDay;
  archiveUnavailable?: boolean;
  students: AttendanceReportStudent[];
}) {
  const { t } = useLocale();
  const [selectedDay, setSelectedDay] = useState('');
  const [browsedMonth, setBrowsedMonth] = useState('');
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const day = selectedDay && selectedDay <= today ? selectedDay : today;
  const dateMonth = day.slice(0, 7);
  const month =
    browsedMonth && browsedMonth <= today.slice(0, 7)
      ? browsedMonth
      : dateMonth;
  const checkIns = dailyCheckIns(students, attendanceByDay[day]).sort(
    (a, b) => a.firstClockInAt - b.firstClockInAt,
  );
  function selectDay(date: string) {
    setSelectedDay(date === today ? '' : date);
    setBrowsedMonth('');
  }

  return (
    <AttendanceMonthSummary
      today={today}
      day={day}
      month={month}
      attendanceByDay={attendanceByDay}
      students={students}
      onSelectDay={(date) => {
        selectDay(date);
        historyHeading.current?.scrollIntoView({ block: 'nearest' });
      }}
      onBrowseMonth={(value) =>
        setBrowsedMonth(value === dateMonth ? '' : value)
      }
    >
      <section
        className="attendance-history attendance-day-detail"
        id="attendance-history"
        aria-labelledby="attendance-history-heading"
      >
        <h2 id="attendance-history-heading" ref={historyHeading}>
          {t('Attendance history', '每日签到记录')}
        </h2>
        {archiveUnavailable && (
          <p className="pickup-status" role="status">
            {t(
              'Browser storage is unavailable. Keep this preview open to retain unsaved attendance.',
              '浏览器暂时无法保存考勤。请保持预览打开，以保留未保存的记录。',
            )}
          </p>
        )}
        <label className="family-field history-date">
          {t('School date (Los Angeles)', '考勤日期（洛杉矶）')}
          <input
            type="date"
            max={today}
            value={day}
            onChange={(event) => selectDay(event.currentTarget.value)}
          />
        </label>
        {checkIns.length === 0 ? (
          <p className="pickup-status" role="status">
            {t('No check-ins recorded for this date.', '该日期暂无签到记录。')}
          </p>
        ) : (
          <>
            <p className="pickup-status" role="status">
              {t(
                `${checkIns.length} ${checkIns.length === 1 ? 'student' : 'students'} checked in`,
                `${checkIns.length} 名学生已签到`,
              )}
            </p>
            <ul
              className="attendance-roster"
              aria-label={t('Students who checked in', '已签到学生名单')}
            >
              {checkIns.map(
                ({ student, firstClockInAt, clockInAt, clockOutAt }) => (
                  <li className="history-row" key={student.id}>
                    <div className="attendance-child">
                      <h3>{student.name}</h3>
                      {student.classroom && (
                        <p className="pickup-status">{student.classroom}</p>
                      )}
                    </div>
                    <div className="attendance-status">
                      <p>
                        {t('First check-in', '首次签到')}{' '}
                        <SchoolTime at={firstClockInAt} />
                      </p>
                      {firstClockInAt !== clockInAt && (
                        <p>
                          {t('Latest check-in', '最近签到')}{' '}
                          <SchoolTime at={clockInAt} />
                        </p>
                      )}
                      {clockOutAt !== undefined ? (
                        <p>
                          {t('Clock-out', '签退')}{' '}
                          <SchoolTime at={clockOutAt} />
                        </p>
                      ) : (
                        day < today && (
                          <p>{t('No clock-out recorded', '未记录签退')}</p>
                        )
                      )}
                    </div>
                  </li>
                ),
              )}
            </ul>
          </>
        )}
      </section>
    </AttendanceMonthSummary>
  );
}
