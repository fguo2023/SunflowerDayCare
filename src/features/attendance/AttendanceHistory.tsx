import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  minimumDay,
  loadMonth,
  reportRevision,
  renderDayDetails,
}: {
  today: string;
  attendanceByDay: DemoAttendanceByDay;
  archiveUnavailable?: boolean;
  students: AttendanceReportStudent[];
  minimumDay?: string;
  loadMonth?: (month: string) => Promise<DemoAttendanceByDay>;
  reportRevision?: number;
  renderDayDetails?: (day: string) => ReactNode;
}) {
  const { t } = useLocale();
  const [selectedDay, setSelectedDay] = useState('');
  const [browsedMonth, setBrowsedMonth] = useState('');
  const [loaded, setLoaded] = useState<{
    month: string;
    records?: DemoAttendanceByDay;
    failed?: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);
  // '' shows every student; otherwise one student's times.
  const [studentFilter, setStudentFilter] = useState('');
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const day = selectedDay && selectedDay <= today ? selectedDay : today;
  const dateMonth = day.slice(0, 7);
  const month =
    browsedMonth && browsedMonth <= today.slice(0, 7)
      ? browsedMonth
      : dateMonth;
  useEffect(() => {
    if (!loadMonth) return;
    let active = true;
    void loadMonth(month).then(
      (records) => {
        if (active) setLoaded({ month, records });
      },
      () => {
        if (active) setLoaded({ month, failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, [loadMonth, month, attempt, reportRevision]);
  if (
    loadMonth &&
    (loaded?.month !== month || (!loaded.records && !loaded.failed))
  ) {
    return (
      <p role="status">
        {t('Loading attendance report…', '正在读取出勤报表…')}
      </p>
    );
  }
  if (loadMonth && loaded?.failed) {
    return (
      <div role="alert">
        <p>
          {t('Could not load the attendance report.', '无法读取出勤报表。')}
        </p>
        <button
          type="button"
          onClick={() => {
            setLoaded(undefined);
            setAttempt((value) => value + 1);
          }}
        >
          {t('Retry', '重试')}
        </button>
      </div>
    );
  }
  const records = loadMonth ? (loaded?.records ?? {}) : attendanceByDay;
  const filteredStudent = students.find(({ id }) => id === studentFilter);
  const checkIns = dailyCheckIns(
    filteredStudent ? [filteredStudent] : students,
    records[day],
  ).sort((a, b) => a.firstClockInAt - b.firstClockInAt);
  // One student's check-in and clock-out times for each day of the month.
  const studentMonth = filteredStudent
    ? Object.keys(records)
        .filter((date) => date.startsWith(month))
        .sort()
        .flatMap((date) =>
          dailyCheckIns([filteredStudent], records[date]).map((entry) => ({
            date,
            ...entry,
          })),
        )
    : [];
  function selectDay(date: string) {
    setSelectedDay(date === today ? '' : date);
    setBrowsedMonth('');
  }

  return (
    <>
      <AttendanceMonthSummary
        today={today}
        day={day}
        month={month}
        attendanceByDay={records}
        students={students}
        minimumDay={minimumDay}
        selectedStudentId={filteredStudent?.id}
        onSelectStudent={setStudentFilter}
        onSelectDay={(date) => {
          selectDay(date);
          historyHeading.current?.scrollIntoView({ block: 'nearest' });
        }}
        onBrowseMonth={(value) => {
          setBrowsedMonth(value === dateMonth ? '' : value);
          if (loadMonth) {
            const firstDay = `${value}-01`;
            const nextDay =
              minimumDay && minimumDay > firstDay ? minimumDay : firstDay;
            setSelectedDay(value === today.slice(0, 7) ? '' : nextDay);
          }
        }}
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
                '浏览器暂时无法保存出勤。请保持预览打开，以保留未保存的记录。',
              )}
            </p>
          )}
          <label className="family-field history-date">
            {t('School date (Los Angeles)', '出勤日期（洛杉矶）')}
            <input
              type="date"
              min={minimumDay}
              max={today}
              value={day}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (
                  value &&
                  value <= today &&
                  (!minimumDay || value >= minimumDay)
                )
                  selectDay(value);
              }}
            />
          </label>
          <label className="family-field history-student">
            {t('Student', '学员')}
            <select
              value={filteredStudent ? studentFilter : ''}
              onChange={(event) => setStudentFilter(event.currentTarget.value)}
            >
              <option value="">{t('All students', '全部学员')}</option>
              {students
                // A chart bar can select an inactive student too.
                .filter(
                  ({ id, active }) => active !== false || id === studentFilter,
                )
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.name}
                  </option>
                ))}
            </select>
          </label>
          {filteredStudent && (
            <section
              className="history-student-month"
              aria-labelledby="history-student-month-heading"
            >
              <h3 id="history-student-month-heading">
                {t(
                  `${filteredStudent.name} · ${month}`,
                  `${filteredStudent.name} · ${month}`,
                )}
              </h3>
              <p className="pickup-status" role="status">
                {t(
                  `${studentMonth.length} ${studentMonth.length === 1 ? 'day' : 'days'} attended this month`,
                  `本月出勤 ${studentMonth.length} 天`,
                )}
              </p>
              {studentMonth.length > 0 && (
                <table className="history-student-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('Date', '日期')}</th>
                      <th scope="col">{t('Check-in', '签到')}</th>
                      <th scope="col">{t('Clock-out', '签退')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentMonth.map(
                      ({ date, firstClockInAt, clockInAt, clockOutAt }) => (
                        <tr key={date}>
                          <th scope="row">
                            <button
                              className="history-day-link"
                              type="button"
                              aria-current={date === day ? 'date' : undefined}
                              onClick={() => selectDay(date)}
                            >
                              {date.slice(5)}
                            </button>
                          </th>
                          <td>
                            <SchoolTime at={firstClockInAt} />
                            {firstClockInAt !== clockInAt && (
                              <>
                                {' · '}
                                {t('latest', '最近')}{' '}
                                <SchoolTime at={clockInAt} />
                              </>
                            )}
                          </td>
                          <td>
                            {clockOutAt !== undefined ? (
                              <SchoolTime at={clockOutAt} />
                            ) : date < today ? (
                              t('Not recorded', '未记录')
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              )}
            </section>
          )}
          {checkIns.length === 0 ? (
            <p className="pickup-status" role="status">
              {t(
                'No check-ins recorded for this date.',
                '该日期暂无签到记录。',
              )}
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
        {renderDayDetails?.(day)}
      </AttendanceMonthSummary>
    </>
  );
}
