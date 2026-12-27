import { clockOutStaffLabel } from './clockOutStaff';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { formatClockTime } from '../../app/clockFormat';
import { SchoolTime, schoolZoneAbbreviation } from '../pickup/SchoolTime';
import { schoolTimeZone } from '../pickup/schoolPickupTime';
import { StudentAttendancePdfExport } from './AttendancePdfExport';
import type { StudentAttendanceSummary } from './attendancePdf';
import {
  AttendanceMonthSummary,
  type DayMark,
  type StudentMonthStatus,
} from './AttendanceMonthSummary';
import type { EnrollmentMap } from './studentPrograms';
import { ProgramBadge } from './ProgramBadge';
import {
  attendanceKindFor,
  dailyCheckIns,
  summarizeAttendanceMonth,
  type AttendanceDayKind,
  type PlannedAttendanceKind,
  type AttendanceReportStudent,
  shownAttendanceKinds,
} from './attendanceReport';
import type { DemoAttendance, DemoAttendanceByDay } from './demoAttendance';
import type { InactiveOn } from './studentInactivity';

type HistoryMonth = { records: DemoAttendanceByDay; inactiveOn?: InactiveOn };

/**
 * A student's absent and leave days in a month, up to and including today:
 * leave booked for later days is not counted yet (owner, 2026-12-25). Only
 * saved days count, on which the student was expected and did not check in.
 */
export function studentMonthStatus(
  student: AttendanceReportStudent,
  dates: string[],
  records: DemoAttendanceByDay,
  today: string,
  expected: (studentId: string, day: string) => boolean,
  onLeave?: (studentId: string, day: string) => boolean,
): StudentMonthStatus {
  const absent: string[] = [];
  const leave: string[] = [];
  for (const date of dates) {
    if (date > today) continue;
    if (dailyCheckIns([student], records[date]).length > 0) continue;
    if (!expected(student.id, date)) continue;
    (onLeave?.(student.id, date) === true ? leave : absent).push(date);
  }
  return { absent, leave };
}

export function AttendanceHistory({
  today,
  attendanceByDay,
  archiveUnavailable,
  students,
  minimumDay: earliestDay,
  loadMonth,
  reportRevision,
  renderDayDetails,
  onLeave,
  expectedOn,
  dayMark,
  programs,
  term,
}: {
  today: string;
  attendanceByDay: DemoAttendanceByDay;
  archiveUnavailable?: boolean;
  students: AttendanceReportStudent[];
  minimumDay?: string;
  loadMonth?: (month: string) => Promise<HistoryMonth>;
  reportRevision?: number;
  /** Below the day's list; gets the day's saved records. */
  renderDayDetails?: (
    day: string,
    records: DemoAttendance | undefined,
  ) => ReactNode;
  /** Whether a student had recorded leave on a day. */
  onLeave?: (studentId: string, day: string) => boolean;
  /** Whether a student was expected that day (regular or holiday program). */
  expectedOn?: (studentId: string, day: string) => boolean;
  /** Closure, weekend or holiday program marks for the month calendar. */
  dayMark?: (day: string) => DayMark | undefined;
  /** Each student's enrollment, shown alongside the student name. */
  programs?: EnrollmentMap;
  /** The term; the PDF export offers only its months (owner, 2026-12-24). */
  term?: { startDate: string; endDate: string };
}) {
  const { locale, t, clockFormat } = useLocale();
  // Within a term the report covers only its days, from the opening day to
  // the end day or today (owner, 2026-12-25).
  const minimumDay =
    term && (!earliestDay || term.startDate > earliestDay)
      ? term.startDate
      : earliestDay;
  const lastDay = term && term.endDate < today ? term.endDate : today;
  const [selectedDay, setSelectedDay] = useState('');
  const [browsedMonth, setBrowsedMonth] = useState('');
  const [loaded, setLoaded] = useState<{
    month: string;
    records?: DemoAttendanceByDay;
    inactiveOn?: InactiveOn;
    failed?: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);
  // '' shows every student; otherwise one student's times.
  const [studentFilter, setStudentFilter] = useState('');
  // Narrows the selected student's dates to one kind of school day.
  const [kindFilter, setKindFilter] = useState<'all' | PlannedAttendanceKind>(
    'all',
  );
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
      (data) => {
        if (active) setLoaded({ month, ...data });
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
  const inactiveOn = loaded?.inactiveOn;
  const expected = (id: string, date: string) =>
    !inactiveOn?.(id, date) && expectedOn?.(id, date) !== false;
  const filteredStudent = students.find(({ id }) => id === studentFilter);
  // Attended days count as weekend or holiday by the calendar mark of that
  // day, otherwise as regular; a holiday on a weekend counts as weekend.
  const dayKind: AttendanceDayKind = (date) =>
    attendanceKindFor(date, dayMark?.(date)?.kind);
  const kindTags = {
    regular: t('Regular', '常规'),
    weekend: t('Weekend', '周末'),
    holiday: t('Holiday', '假期'),
  };
  const matchesKind = (date: string) =>
    activeKind === 'all' || (dayKind(date) ?? 'regular') === activeKind;
  const report = summarizeAttendanceMonth(
    month,
    today,
    records,
    students,
    locale,
    dayKind,
    programs,
    inactiveOn,
  );
  // Absent and leave days so far this month, counted like the daily list:
  // only saved days on which the student was expected and did not check in.
  const recordedDates = report.dates
    .filter(
      ({ date }) =>
        date <= today && Object.keys(records[date] ?? {}).length > 0,
    )
    .map(({ date }) => date);
  const monthStatus = (student: AttendanceReportStudent) =>
    studentMonthStatus(
      student,
      recordedDates,
      records,
      today,
      expected,
      onLeave,
    );
  const monthStatuses = new Map(
    students
      .filter(({ active }) => active !== false)
      .map((student) => [student.id, monthStatus(student)]),
  );
  const selectedStatus = filteredStudent
    ? monthStatus(filteredStudent)
    : undefined;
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
  // Attended days of each type; a type with none cannot be chosen, and a
  // chosen type that has none falls back to all dates.
  const kindCount = (kind: 'all' | PlannedAttendanceKind) =>
    studentMonth.filter(
      ({ date }) => kind === 'all' || (dayKind(date) ?? 'regular') === kind,
    ).length;
  const activeKind = kindCount(kindFilter) > 0 ? kindFilter : 'all';
  // Days in this month on which any student was checked in.
  const schoolDays = Object.entries(records).filter(
    ([date, entries]) =>
      date.startsWith(month) && Object.keys(entries ?? {}).length > 0,
  ).length;
  // The selected student is measured against their own class's days: weekend
  // program days for the weekend class, regular days otherwise.
  const selectedBar = report.chartStudents.find(
    ({ id }) => id === filteredStudent?.id,
  );
  const attendedDays = selectedBar?.count ?? studentMonth.length;
  const baseGroup = programs ? selectedBar?.group : undefined;
  const comparisonDays =
    baseGroup && selectedBar ? selectedBar.kindDays[baseGroup] : schoolDays;
  // The selected student's whole month for the student PDF: every attended,
  // absent or leave day, whatever day type is filtered on screen.
  const schoolClock = (at: number) =>
    `${formatClockTime(at, clockFormat, { timeZone: schoolTimeZone })} ${schoolZoneAbbreviation(at)}`;
  const studentSummary: StudentAttendanceSummary | undefined =
    filteredStudent && selectedStatus
      ? (() => {
          const attended = { regular: 0, weekend: 0, holiday: 0 };
          for (const { date } of studentMonth)
            attended[dayKind(date) ?? 'regular'] += 1;
          const counted = selectedBar?.attended ?? attended;
          const group = programs ? selectedBar?.group : undefined;
          const days: StudentAttendanceSummary['days'] = [
            ...studentMonth.map(
              ({
                date,
                firstClockInAt,
                clockInAt,
                clockOutAt,
                clockOutByName,
              }) => ({
                date,
                kind: dayKind(date) ?? 'regular',
                status: 'present' as const,
                checkIn:
                  schoolClock(firstClockInAt) +
                  (firstClockInAt !== clockInAt
                    ? ` · ${t('latest', '最近')} ${schoolClock(clockInAt)}`
                    : ''),
                checkOut:
                  clockOutAt !== undefined
                    ? schoolClock(clockOutAt) +
                      (clockOutByName !== undefined
                        ? ` · ${clockOutStaffLabel(clockOutByName, t)}`
                        : '')
                    : date < today
                      ? t('Not recorded', '未记录')
                      : undefined,
              }),
            ),
            ...(['absent', 'leave'] as const).flatMap((status) =>
              selectedStatus[status].map((date) => ({
                date,
                kind: dayKind(date) ?? 'regular',
                status,
              })),
            ),
          ].sort((a, b) => a.date.localeCompare(b.date));
          return {
            name: filteredStudent.name,
            month,
            group,
            count: selectedBar?.count ?? studentMonth.length,
            kinds: selectedBar
              ? shownAttendanceKinds(selectedBar.group, selectedBar.attended)
              : (['regular', 'weekend', 'holiday'] as const).filter(
                  (kind) => kind === 'regular' || attended[kind] > 0,
                ),
            attended: counted,
            kindDays: selectedBar?.kindDays ?? report.kindDays,
            absent: selectedStatus.absent,
            leave: selectedStatus.leave,
            days,
          };
        })()
      : undefined;
  const currentMonth = today.slice(0, 7);
  const lastMonth = lastDay.slice(0, 7);
  // Months that can be reported, newest first.
  const firstMonth =
    minimumDay?.slice(0, 7) ??
    Object.keys(records).sort()[0]?.slice(0, 7) ??
    currentMonth;
  const months: string[] = [];
  for (
    let cursor = new Date(`${lastMonth}-01T00:00:00Z`);
    cursor.toISOString().slice(0, 7) >= firstMonth && months.length < 120;
    cursor.setUTCMonth(cursor.getUTCMonth() - 1)
  )
    months.push(cursor.toISOString().slice(0, 7));
  function monthLabel(value: string) {
    const [year, number] = value.split('-');
    return t(
      new Date(`${value}-01T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }),
      `${year}年${Number(number)}月`,
    );
  }
  function selectDay(date: string) {
    setSelectedDay(date === today ? '' : date);
    setBrowsedMonth('');
  }
  function selectStudent(id: string) {
    setStudentFilter(id);
    setKindFilter('all');
  }
  function browseMonth(value: string) {
    setBrowsedMonth(value === dateMonth ? '' : value);
    if (loadMonth) {
      const firstDay = `${value}-01`;
      const nextDay =
        minimumDay && minimumDay > firstDay ? minimumDay : firstDay;
      setSelectedDay(value === currentMonth ? '' : nextDay);
    }
  }

  return (
    <>
      <AttendanceMonthSummary
        report={report}
        day={day}
        students={students}
        minimumDay={minimumDay}
        lastDay={lastDay}
        selectedStudentId={filteredStudent?.id}
        onSelectStudent={selectStudent}
        onSelectDay={(date) => {
          // A calendar day shows every student's check-in and clock-out.
          selectStudent('');
          selectDay(date);
          requestAnimationFrame(() =>
            historyHeading.current?.scrollIntoView({ block: 'nearest' }),
          );
        }}
        onBrowseMonth={browseMonth}
        dayMark={dayMark}
        programs={programs}
        monthStatuses={monthStatuses}
        exportMonths={
          term
            ? months.filter(
                (value) =>
                  value >= term.startDate.slice(0, 7) &&
                  value <= term.endDate.slice(0, 7),
              )
            : months
        }
        inTerm={term !== undefined}
        loadReport={async (value) => {
          const data = loadMonth
            ? await loadMonth(value)
            : { records: attendanceByDay };
          return summarizeAttendanceMonth(
            value,
            today,
            data.records,
            students,
            locale,
            dayKind,
            programs,
            data.inactiveOn,
          );
        }}
        studentFilter={
          <div className="attendance-chart-filters">
            <label className="family-field history-month">
              {t('Attendance month', '出勤月份')}
              <select
                value={month}
                aria-controls="attendance-history"
                onChange={(event) => browseMonth(event.currentTarget.value)}
              >
                {months.map((value) => (
                  <option key={value} value={value}>
                    {monthLabel(value)}
                  </option>
                ))}
              </select>
            </label>
            <label className="family-field history-student">
              {t('Student', '学员')}
              <select
                value={filteredStudent ? studentFilter : ''}
                aria-controls="attendance-history"
                onChange={(event) => selectStudent(event.currentTarget.value)}
              >
                <option value="">{t('All students', '全部学员')}</option>
                {students
                  // A chart bar can select an inactive student too.
                  .filter(
                    ({ id, active }) =>
                      active !== false || id === studentFilter,
                  )
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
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
                '浏览器暂时无法保存出勤。请保持预览打开，以保留未保存的记录。',
              )}
            </p>
          )}
          {filteredStudent && (
            <StudentDayStatus
              student={filteredStudent}
              programs={programs}
              day={day}
              today={today}
              entry={checkIns[0]}
              recorded={Object.keys(records[day] ?? {}).length > 0}
              onLeave={onLeave?.(filteredStudent.id, day) === true}
              expected={expected(filteredStudent.id, day)}
              inactive={inactiveOn?.(filteredStudent.id, day)}
            />
          )}
          {filteredStudent && (
            <section
              className="history-student-month"
              aria-labelledby="history-student-month-heading"
            >
              <h3 id="history-student-month-heading">
                {filteredStudent.name}
                <ProgramBadge
                  programs={programs}
                  studentId={filteredStudent.id}
                />
                {` · ${monthLabel(month)}`}
              </h3>
              {studentSummary && (
                <StudentAttendancePdfExport summary={studentSummary} />
              )}
              <div
                className="attendance-days-highlight"
                role="status"
                aria-label={t(
                  `${attendedDays} ${attendedDays === 1 ? 'day' : 'days'} attended this month`,
                  `本月出勤 ${attendedDays} 天`,
                )}
              >
                <span className="attendance-days-label" aria-hidden="true">
                  {t('Days attended this month', '本月出勤')}
                </span>
                <span className="attendance-days-count" aria-hidden="true">
                  <strong>{attendedDays}</strong>
                  {t(attendedDays === 1 ? ' day' : ' days', ' 天')}
                </span>
                {comparisonDays > 0 && (
                  <span className="attendance-days-meta" aria-hidden="true">
                    {t(
                      baseGroup
                        ? `of ${comparisonDays} ${baseGroup === 'weekend' ? 'weekend program' : 'regular'} ${comparisonDays === 1 ? 'day' : 'days'}`
                        : `of ${schoolDays} recorded school ${schoolDays === 1 ? 'day' : 'days'}`,
                      baseGroup
                        ? `共 ${comparisonDays} 个${baseGroup === 'weekend' ? '周末班日' : '常规日'}`
                        : `共 ${schoolDays} 个出勤日`,
                    )}
                  </span>
                )}
                {comparisonDays > 0 && (
                  <span className="attendance-days-meter" aria-hidden="true">
                    <span
                      style={{
                        // Only that class's own kind of day fills the meter.
                        width: `${Math.min(100, ((baseGroup && selectedBar ? selectedBar.attended[baseGroup] : attendedDays) / comparisonDays) * 100)}%`,
                      }}
                    />
                  </span>
                )}
              </div>
              <div
                className="history-kind-filter"
                role="group"
                aria-label={t('Filter dates by day type', '按日期类型筛选')}
              >
                {(['all', 'regular', 'weekend', 'holiday'] as const).map(
                  (kind) => (
                    <button
                      key={kind}
                      type="button"
                      data-kind={kind}
                      aria-pressed={activeKind === kind}
                      disabled={kindCount(kind) === 0}
                      onClick={() => setKindFilter(kind)}
                    >
                      {kind === 'all' ? t('All', '全部') : kindTags[kind]}
                      {t(` (${kindCount(kind)})`, `（${kindCount(kind)}）`)}
                    </button>
                  ),
                )}
              </div>
              {selectedStatus && (
                <div className="history-student-absences">
                  <p className="history-student-absence-total">
                    <strong data-status="present">
                      {t(
                        `Attended ${attendedDays} ${attendedDays === 1 ? 'day' : 'days'}`,
                        `出勤 ${attendedDays} 天`,
                      )}
                    </strong>
                    <strong data-status="absent">
                      {t(
                        `Absent ${selectedStatus.absent.length} ${selectedStatus.absent.length === 1 ? 'day' : 'days'}`,
                        `缺席 ${selectedStatus.absent.length} 天`,
                      )}
                    </strong>
                    {selectedStatus.leave.length > 0 && (
                      <strong data-status="leave">
                        {t(
                          `On leave ${selectedStatus.leave.length} ${selectedStatus.leave.length === 1 ? 'day' : 'days'}`,
                          `请假 ${selectedStatus.leave.length} 天`,
                        )}
                      </strong>
                    )}
                  </p>
                  {(
                    [
                      [
                        'absent',
                        selectedStatus.absent,
                        t('Absent on', '缺席日期'),
                      ],
                      [
                        'leave',
                        selectedStatus.leave,
                        t('On leave', '请假日期'),
                      ],
                    ] as const
                  )
                    .map(
                      ([kind, dates, label]) =>
                        [kind, dates.filter(matchesKind), label] as const,
                    )
                    .filter(([, dates]) => dates.length > 0)
                    .map(([kind, dates, label]) => (
                      <div className="history-absent-days" key={kind}>
                        <span>{label}</span>
                        <ul role="list" aria-label={label}>
                          {dates.map((date) => (
                            <li key={date}>
                              <button
                                className="history-day-chip"
                                data-status={kind}
                                type="button"
                                aria-current={date === day ? 'date' : undefined}
                                onClick={() => selectDay(date)}
                              >
                                {dayFormats[locale].format(
                                  new Date(`${date}T00:00:00Z`),
                                )}
                                <DayKindTag
                                  kind={dayKind(date) ?? 'regular'}
                                  label={kindTags[dayKind(date) ?? 'regular']}
                                />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  {selectedStatus.absent.length === 0 && (
                    <p className="pickup-status">
                      {t(
                        'No absences so far this month.',
                        '本月到目前没有缺席。',
                      )}
                    </p>
                  )}
                </div>
              )}
              {kindFilter !== 'all' &&
                studentMonth.length > 0 &&
                !studentMonth.some(({ date }) => matchesKind(date)) && (
                  <p className="pickup-status">
                    {t(
                      'No attended days of this type this month.',
                      '本月没有这类日期的出勤。',
                    )}
                  </p>
                )}
              {studentMonth.some(({ date }) => matchesKind(date)) && (
                <table className="history-student-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('Date', '日期')}</th>
                      <th scope="col">{t('Check-in', '签到')}</th>
                      <th scope="col">{t('Clock-out', '签退')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentMonth
                      .filter(({ date }) => matchesKind(date))
                      .map(
                        ({
                          date,
                          firstClockInAt,
                          clockInAt,
                          clockOutAt,
                          clockOutByName,
                        }) => (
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
                              <DayKindTag
                                kind={dayKind(date) ?? 'regular'}
                                label={kindTags[dayKind(date) ?? 'regular']}
                              />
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
                                <>
                                  <SchoolTime at={clockOutAt} />
                                  {clockOutByName !== undefined && (
                                    <span className="history-staff">
                                      {clockOutStaffLabel(clockOutByName, t)}
                                    </span>
                                  )}
                                </>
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
          {!filteredStudent && (
            <AllStudentsDay
              key={day}
              day={day}
              today={today}
              students={students}
              checkIns={checkIns}
              recorded={Object.keys(records[day] ?? {}).length > 0}
              onSelectStudent={selectStudent}
              onLeave={onLeave}
              expectedOn={expected}
              programs={programs}
            />
          )}
        </section>
        {renderDayDetails?.(day, records[day])}
      </AttendanceMonthSummary>
    </>
  );
}

const dayFormats = {
  en: new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }),
  'zh-CN': new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }),
};

// Whether a date was a regular, weekend program or holiday day.
function DayKindTag({
  kind,
  label,
}: {
  kind: PlannedAttendanceKind;
  label: string;
}) {
  return (
    <span className="history-day-kind" data-kind={kind}>
      {label}
    </span>
  );
}

// The selected student's attendance on the day chosen in the calendar.
function StudentDayStatus({
  student,
  programs,
  day,
  today,
  entry,
  recorded,
  onLeave = false,
  inactive = false,
  expected = true,
}: {
  student: AttendanceReportStudent;
  programs?: EnrollmentMap;
  day: string;
  today: string;
  entry: ReturnType<typeof dailyCheckIns>[number] | undefined;
  recorded: boolean;
  onLeave?: boolean;
  inactive?: boolean;
  /** False when the student was not in that day's program. */
  expected?: boolean;
}) {
  const { locale, t } = useLocale();
  const { name, id } = student;
  const status = entry
    ? entry.clockOutAt !== undefined
      ? 'out'
      : 'in'
    : !expected
      ? 'notExpected'
      : onLeave
        ? 'leave'
        : recorded
          ? 'absent'
          : 'none';
  return (
    <div
      className="history-student-day"
      data-status={status}
      role="status"
      aria-live="polite"
    >
      <p className="history-student-day-heading">
        <strong>
          {dayFormats[locale].format(new Date(`${day}T00:00:00Z`))}
        </strong>
        {' · '}
        {name}
        <ProgramBadge programs={programs} studentId={id} />
        <span className="history-student-day-badge">
          {status === 'out'
            ? t('Clocked out', '已签退')
            : status === 'in'
              ? day < today
                ? t('No clock-out recorded', '未记录签退')
                : t('Checked in', '已签到')
              : status === 'notExpected'
                ? inactive
                  ? t('Inactive', '停用期间')
                  : t('Not in that day’s program', '不在当天班型')
                : status === 'leave'
                  ? t('On leave', '请假')
                  : status === 'absent'
                    ? t('Absent', '缺席')
                    : day === today
                      ? t('Not saved yet', '尚未保存')
                      : t('No record', '无出勤记录')}
        </span>
      </p>
      {entry?.madeUp && (
        <p className="pickup-status history-made-up-note">
          {t(
            'Made up by an administrator after the day was saved.',
            '保存后由管理员补记的出勤。',
          )}
        </p>
      )}
      {entry ? (
        <dl className="history-student-day-times">
          <div>
            <dt>{t('Check-in', '签到')}</dt>
            <dd>
              <SchoolTime at={entry.firstClockInAt} />
              {entry.firstClockInAt !== entry.clockInAt && (
                <>
                  {' · '}
                  {t('latest', '最近')} <SchoolTime at={entry.clockInAt} />
                </>
              )}
            </dd>
          </div>
          <div>
            <dt>{t('Clock-out', '签退')}</dt>
            <dd>
              {entry.clockOutAt !== undefined ? (
                <>
                  <SchoolTime at={entry.clockOutAt} />
                  {entry.clockOutByName !== undefined && (
                    <span className="history-staff">
                      {clockOutStaffLabel(entry.clockOutByName, t)}
                    </span>
                  )}
                </>
              ) : (
                '—'
              )}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="pickup-status">
          {status === 'notExpected'
            ? inactive
              ? t(
                  'Enrollment was paused that day. It does not count toward expected days, absences or leave.',
                  '当天学员处于停用期间，不计入应到、缺席或请假。',
                )
              : t(
                  `${name} was not in the program that ran on this day, so this is not an absence.`,
                  `${name}不在当天的班型名单中，不算缺席。`,
                )
            : status === 'leave'
              ? t(`${name} was on leave on this day.`, `${name}当天请假。`)
              : status === 'absent'
                ? t(
                    `${name} did not check in on this day.`,
                    `${name}当天没有签到。`,
                  )
                : day === today
                  ? t(
                      'Today appears in the report after it is saved.',
                      '今日出勤保存后才会显示在报表中。',
                    )
                  : t(
                      'No attendance was recorded on this day.',
                      '这一天没有出勤记录。',
                    )}
        </p>
      )}
    </div>
  );
}

// Every student's status on the day picked in the calendar: who came, when
// they checked in and out, and who was absent. A name filters to that student.
function AllStudentsDay({
  day,
  today,
  students,
  checkIns,
  recorded,
  onSelectStudent,
  onLeave,
  expectedOn,
  programs,
}: {
  day: string;
  today: string;
  students: AttendanceReportStudent[];
  checkIns: ReturnType<typeof dailyCheckIns>;
  recorded: boolean;
  onSelectStudent: (studentId: string) => void;
  onLeave?: (studentId: string, day: string) => boolean;
  expectedOn?: (studentId: string, day: string) => boolean;
  programs?: EnrollmentMap;
}) {
  const { locale, t } = useLocale();
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'present' | 'absent' | 'leave'
  >('all');
  const dayLabel = dayFormats[locale].format(new Date(`${day}T00:00:00Z`));
  if (!recorded) {
    return (
      <p className="pickup-status" role="status">
        {day === today
          ? t(
              `${dayLabel}: today appears in the report after it is saved.`,
              `${dayLabel}：今日出勤保存后才会显示在报表中。`,
            )
          : t(
              `${dayLabel}: no attendance was recorded on this day.`,
              `${dayLabel}：这一天没有出勤记录。`,
            )}
      </p>
    );
  }
  const attended = new Set(checkIns.map(({ student }) => student.id));
  const notAttended = students
    // Students outside that day's program are not absent and not listed.
    .filter(
      ({ id, active }) =>
        active !== false &&
        !attended.has(id) &&
        expectedOn?.(id, day) !== false,
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  // Students with recorded leave read as on leave, not absent.
  const leaveIds = new Set(
    notAttended
      .filter(({ id }) => onLeave?.(id, day) === true)
      .map(({ id }) => id),
  );
  const absent = notAttended.filter(({ id }) => !leaveIds.has(id));
  const rows = [
    ...checkIns.map((entry) => ({ student: entry.student, entry })),
    ...notAttended.map((student) => ({ student, entry: undefined })),
  ];
  // A status with nobody cannot be chosen; if the chosen one is empty on
  // this day, every student is listed.
  const statusCount = {
    all: rows.length,
    present: checkIns.length,
    absent: absent.length,
    leave: leaveIds.size,
  };
  const activeStatus = statusCount[statusFilter] > 0 ? statusFilter : 'all';
  const visibleRows = rows.filter(
    ({ student, entry }) =>
      activeStatus === 'all' ||
      (activeStatus === 'present' && entry !== undefined) ||
      (activeStatus === 'absent' && !entry && !leaveIds.has(student.id)) ||
      (activeStatus === 'leave' && leaveIds.has(student.id)),
  );
  return (
    <div className="history-day-all">
      <div
        className="history-day-summary"
        role="group"
        aria-label={t('Filter daily attendance', '筛选每日签到记录')}
      >
        <strong>{dayLabel}</strong>
        <button
          type="button"
          className="history-day-chip"
          data-status="present"
          aria-pressed={activeStatus === 'present'}
          disabled={statusCount.present === 0}
          onClick={() =>
            setStatusFilter(activeStatus === 'present' ? 'all' : 'present')
          }
        >
          {t(`${checkIns.length} attended`, `到园 ${checkIns.length} 人`)}
        </button>
        <button
          type="button"
          className="history-day-chip"
          data-status="absent"
          aria-pressed={activeStatus === 'absent'}
          disabled={statusCount.absent === 0}
          onClick={() =>
            setStatusFilter(activeStatus === 'absent' ? 'all' : 'absent')
          }
        >
          {t(`${absent.length} absent`, `缺席 ${absent.length} 人`)}
        </button>
        {leaveIds.size > 0 && (
          <button
            type="button"
            className="history-day-chip"
            data-status="leave"
            aria-pressed={activeStatus === 'leave'}
            disabled={statusCount.leave === 0}
            onClick={() =>
              setStatusFilter(activeStatus === 'leave' ? 'all' : 'leave')
            }
          >
            {t(`${leaveIds.size} on leave`, `请假 ${leaveIds.size} 人`)}
          </button>
        )}
      </div>
      <table className="history-student-table history-day-table">
        <thead>
          <tr>
            <th scope="col">{t('Student', '学员')}</th>
            <th scope="col">{t('Status', '状态')}</th>
            <th scope="col">{t('Check-in', '签到')}</th>
            <th scope="col">{t('Clock-out', '签退')}</th>
          </tr>
        </thead>
        <tbody>
          {visibleRows.map(({ student, entry }) => {
            const status = !entry
              ? leaveIds.has(student.id)
                ? 'leave'
                : 'absent'
              : entry.clockOutAt !== undefined
                ? 'out'
                : 'in';
            return (
              <tr key={student.id} data-status={status}>
                <th scope="row">
                  <button
                    className="history-day-link"
                    type="button"
                    aria-label={t(
                      `Show ${student.name} only`,
                      `只看${student.name}`,
                    )}
                    onClick={() => onSelectStudent(student.id)}
                  >
                    {student.name}
                  </button>
                  <ProgramBadge programs={programs} studentId={student.id} />
                </th>
                <td>
                  <span className="history-day-status">
                    {entry?.madeUp && (
                      <span className="history-made-up">
                        {t('Made up', '补记')}
                      </span>
                    )}
                    {status === 'out'
                      ? t('Clocked out', '已签退')
                      : status === 'in'
                        ? day < today
                          ? t('No clock-out', '未记录签退')
                          : t('Checked in', '已签到')
                        : status === 'leave'
                          ? t('On leave', '请假')
                          : t('Absent', '缺席')}
                  </span>
                </td>
                <td data-label={t('Check-in', '签到')}>
                  {entry ? <SchoolTime at={entry.firstClockInAt} /> : '—'}
                </td>
                <td data-label={t('Clock-out', '签退')}>
                  {entry?.clockOutAt !== undefined ? (
                    <>
                      <SchoolTime at={entry.clockOutAt} />
                      {entry.clockOutByName !== undefined && (
                        <span className="history-staff">
                          {clockOutStaffLabel(entry.clockOutByName, t)}
                        </span>
                      )}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            );
          })}
          {visibleRows.length === 0 && (
            <tr>
              <td colSpan={4}>
                {t('No matching students.', '暂无符合条件的学员。')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
