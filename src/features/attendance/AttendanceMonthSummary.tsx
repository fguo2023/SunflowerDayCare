import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { AttendancePdfExport } from './AttendancePdfExport';
import {
  adjacentMonth,
  monthStart,
  plannedAttendanceTotal,
  shownAttendanceKinds,
  type AttendanceReportStudent,
  type MonthlyAttendanceReport,
  attendanceKindFor,
} from './attendanceReport';
import { ProgramBadge } from './ProgramBadge';
import type { EnrollmentMap } from './studentPrograms';

const monthOptions = {
  year: 'numeric',
  month: 'long',
  timeZone: 'UTC',
} as const;
const dayOptions = { dateStyle: 'full', timeZone: 'UTC' } as const;
const weekdayNames = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  'zh-CN': ['日', '一', '二', '三', '四', '五', '六'],
};
const formats = {
  en: {
    month: new Intl.DateTimeFormat('en-US', monthOptions),
    day: new Intl.DateTimeFormat('en-US', dayOptions),
  },
  'zh-CN': {
    month: new Intl.DateTimeFormat('zh-CN', monthOptions),
    day: new Intl.DateTimeFormat('zh-CN', dayOptions),
  },
};

/** What the calendar marks on a day besides attendance. */
export type DayMark = { kind: 'closed' | 'weekend' | 'holiday'; name: string };
/** A student's absent and leave days so far in the month. */
export type StudentMonthStatus = { absent: string[]; leave: string[] };
// Like the attendance-list calendar: weekday closures and holiday programs
// share the holiday colour; weekend days, including a closure or holiday
// program on a weekend, take the weekend colour alone.
const shownMark = (date: string, mark: DayMark) =>
  attendanceKindFor(date, mark.kind);

export function AttendanceMonthSummary({
  report,
  day,
  students,
  onSelectDay,
  onBrowseMonth,
  children,
  minimumDay,
  lastDay,
  selectedStudentId,
  onSelectStudent,
  studentFilter,
  exportMonths,
  inTerm,
  loadReport,
  dayMark,
  programs,
  monthStatuses,
}: {
  report: MonthlyAttendanceReport;
  day: string;
  students: AttendanceReportStudent[];
  onSelectDay: (day: string) => void;
  onBrowseMonth: (month: string) => void;
  children: ReactNode;
  minimumDay?: string;
  /** The last day that can be shown: today, or an earlier term end. */
  lastDay?: string;
  selectedStudentId?: string;
  onSelectStudent?: (studentId: string) => void;
  // Rendered above the bars, e.g. the student filter.
  studentFilter?: ReactNode;
  // Months the PDF export can include, newest first.
  exportMonths?: string[];
  /** The export months are the term's. */
  inTerm?: boolean;
  loadReport?: (month: string) => Promise<MonthlyAttendanceReport>;
  dayMark?: (day: string) => DayMark | undefined;
  programs?: EnrollmentMap;
  monthStatuses?: Map<string, StudentMonthStatus>;
}) {
  const { locale, t } = useLocale();
  const layoutRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selectedStudentId) {
      layoutRef.current?.scrollIntoView({ block: 'start' });
    }
  }, [selectedStudentId]);
  // With all students shown, the chart lists one class at a time.
  const [chartGroup, setChartGroup] = useState<'regular' | 'weekend'>(
    'regular',
  );
  const { month, today, dates, recordedDays, kindDays, chartStudents } = report;
  const firstWeekday = monthStart(month).getUTCDay();
  const nextMonth = adjacentMonth(month, 1);
  const lastShown = lastDay && lastDay < today ? lastDay : today;
  // The student filter narrows the chart to one bar; a bar selects its student.
  const selectedBars = chartStudents.filter(
    ({ id }) => !selectedStudentId || id === selectedStudentId,
  );
  const shownBars = selectedStudentId ? selectedBars : chartStudents;
  const byGroup = !selectedStudentId && programs !== undefined;
  const groupBars = (group: 'regular' | 'weekend') =>
    shownBars.filter((bar) => bar.group === group);
  // A class with no students cannot be chosen; the other is shown instead.
  const otherGroup = chartGroup === 'regular' ? 'weekend' : 'regular';
  const shownGroup =
    groupBars(chartGroup).length === 0 && groupBars(otherGroup).length > 0
      ? otherGroup
      : chartGroup;
  const visibleBars = byGroup ? groupBars(shownGroup) : shownBars;
  // The class whose days the chart is measured against.
  const baseGroup = byGroup ? shownGroup : selectedBars[0]?.group;
  const headerDays = selectedStudentId
    ? (selectedBars[0]?.kindDays ?? kindDays)
    : kindDays;
  const kindLabels = {
    regular: t('Regular', '常规出勤'),
    weekend: t('Weekend', '周末出勤'),
    holiday: t('Holiday', '假期出勤'),
  };
  const weekdays = weekdayNames[locale];
  const currentStudents = students.filter(
    ({ active }) => active !== false,
  ).length;
  const markLabel = (mark: DayMark) =>
    mark.kind === 'closed'
      ? t(`Closed: ${mark.name}`, `闭园：${mark.name}`)
      : mark.kind === 'weekend'
        ? t(`Weekend program: ${mark.name}`, `周末班：${mark.name}`)
        : t(`Holiday program: ${mark.name}`, `假期班：${mark.name}`);
  const monthMarks = new Set(
    dayMark
      ? dates.flatMap(({ date }) => {
          const mark = dayMark(date);
          return mark ? [shownMark(date, mark)] : [];
        })
      : [],
  );
  const weeks = Array.from({
    length: Math.ceil((dates.length + firstWeekday) / weekdays.length),
  });

  return (
    <section
      className="panel attendance-history"
      id="attendance-summary"
      aria-labelledby="attendance-summary-heading"
    >
      <header className="attendance-summary-header">
        <h2 id="attendance-summary-heading">
          {t('Monthly attendance', '月度出勤总结')}
        </h2>
        <AttendancePdfExport
          report={report}
          months={exportMonths}
          inTerm={inTerm}
          loadReport={loadReport}
        />
      </header>
      <div
        className="attendance-month-controls"
        role="group"
        aria-label={t('Select report month', '选择统计月份')}
      >
        <button
          className="secondary-button month-arrow"
          type="button"
          aria-label={t('Previous month', '上个月')}
          disabled={
            minimumDay !== undefined &&
            adjacentMonth(month, -1) < minimumDay.slice(0, 7)
          }
          onClick={() => onBrowseMonth(adjacentMonth(month, -1))}
        >
          ‹
        </button>
        <time dateTime={month} aria-live="polite">
          {formats[locale].month.format(monthStart(month))}
        </time>
        <button
          className="secondary-button month-arrow"
          type="button"
          aria-label={t('Next month', '下个月')}
          disabled={nextMonth > lastShown.slice(0, 7)}
          onClick={() => onBrowseMonth(nextMonth)}
        >
          ›
        </button>
        <button
          className="secondary-button"
          type="button"
          aria-controls="attendance-history"
          onClick={() => onSelectDay(today)}
        >
          {t('Today', '今天')}
        </button>
      </div>
      <div
        className="attendance-report-layout"
        data-view={selectedStudentId ? 'student' : 'all'}
        ref={layoutRef}
      >
        <div className="attendance-calendar-pane">
          {minimumDay && month === minimumDay.slice(0, 7) && (
            <p className="pickup-status">
              {t(
                `Report starts on ${minimumDay}.`,
                `报表从 ${minimumDay} 开始统计。`,
              )}
            </p>
          )}
          <table
            className="attendance-calendar"
            aria-label={t('Attendance calendar', '出勤月历')}
          >
            <thead>
              <tr>
                {weekdays.map((weekday) => (
                  <th scope="col" key={weekday}>
                    {weekday}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((_, week) => (
                <tr key={week}>
                  {weekdays.map((weekday, weekdayIndex) => {
                    const cell =
                      dates[
                        week * weekdays.length + weekdayIndex - firstWeekday
                      ];
                    if (!cell) return <td key={weekday} />;

                    const { date, dayNumber } = cell;
                    const dateLabel = formats[locale].day.format(
                      new Date(`${date}T00:00:00Z`),
                    );
                    const mark = dayMark?.(date);
                    return (
                      <td key={weekday}>
                        <button
                          className="attendance-calendar-day"
                          type="button"
                          data-mark={mark && shownMark(date, mark)}
                          title={mark ? markLabel(mark) : undefined}
                          aria-label={`${dateLabel}${mark ? ` · ${markLabel(mark)}` : ''}`}
                          aria-controls="attendance-history"
                          aria-current={date === today ? 'date' : undefined}
                          aria-pressed={date === day}
                          disabled={
                            date > lastShown ||
                            (minimumDay !== undefined && date < minimumDay)
                          }
                          onClick={() => onSelectDay(date)}
                        >
                          <time dateTime={date}>{dayNumber}</time>
                          {mark && shownMark(date, mark) === 'holiday' && (
                            <small className="attendance-calendar-mark">
                              {t('Hol.', '假期')}
                            </small>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {monthMarks.size > 0 && (
            <ul className="attendance-calendar-legend" role="list">
              {(['weekend', 'holiday'] as const)
                .filter((kind) => monthMarks.has(kind))
                .map((kind) => (
                  <li key={kind} data-mark={kind}>
                    {kind === 'weekend'
                      ? t('Weekend program', '周末班')
                      : t(
                          'Holiday (closure or holiday program)',
                          '假期（闭园日或假期班）',
                        )}
                  </li>
                ))}
            </ul>
          )}
          {!selectedStudentId && children}
        </div>
        <section
          className="attendance-chart"
          id="attendance-chart"
          aria-labelledby="attendance-chart-heading"
        >
          <div className="attendance-chart-heading">
            <h3 id="attendance-chart-heading">
              {selectedStudentId
                ? t('Individual monthly attendance', '个人月度出勤')
                : t('Attendance by student', '学生出勤柱状图')}
            </h3>
            {!selectedStudentId && (
              <span className="attendance-student-total">
                {t(
                  `${currentStudents} current ${currentStudents === 1 ? 'student' : 'students'}`,
                  `当前学员 ${currentStudents} 人`,
                )}
              </span>
            )}
          </div>
          <p className="pickup-status">
            {baseGroup && programs
              ? t(
                  `${baseGroup === 'weekend' ? 'Weekend program' : 'Regular'} days this month (holidays excluded): ${headerDays[baseGroup]}`,
                  `本月${baseGroup === 'weekend' ? '周末班日' : '常规日（不含假期）'} ${headerDays[baseGroup]} 天`,
                ) +
                (headerDays.holiday > 0
                  ? t(
                      ` · holidays: ${headerDays.holiday}`,
                      ` · 假期日 ${headerDays.holiday} 天`,
                    )
                  : '')
              : t(
                  `${recordedDays} ${recordedDays === 1 ? 'day' : 'days'} tracked this month`,
                  `本月已统计 ${recordedDays} 天`,
                )}
          </p>
          {studentFilter}
          {byGroup && (
            <div
              className="attendance-chart-programs"
              role="group"
              aria-label={t('Show class', '显示班型')}
            >
              {(['regular', 'weekend'] as const).map((group) => (
                <button
                  key={group}
                  type="button"
                  aria-pressed={shownGroup === group}
                  disabled={groupBars(group).length === 0}
                  onClick={() => setChartGroup(group)}
                >
                  {group === 'regular'
                    ? t('Regular', '常规班')
                    : t('Weekend', '周末班')}
                  {t(
                    ` (${groupBars(group).length})`,
                    `（${groupBars(group).length}）`,
                  )}
                </button>
              ))}
            </div>
          )}
          {students.length > 0
            ? [{ key: byGroup ? chartGroup : 'all', bars: visibleBars }].map(
                ({ key, bars }) => (
                  <section className="attendance-chart-group" key={key}>
                    {bars.length === 0 && (
                      <p className="pickup-status">
                        {t(
                          'No current students in this class.',
                          '该班型暂无当前学员。',
                        )}
                      </p>
                    )}
                    <ul
                      className="attendance-bars"
                      role="list"
                      aria-label={t(
                        'Days attended by each student',
                        '每位学生的出勤天数',
                      )}
                    >
                      {bars.map(
                        ({
                          id,
                          name,
                          count,
                          group,
                          attended,
                          kindDays,
                          madeUp,
                        }) => (
                          <li className="attendance-bar" key={id}>
                            {onSelectStudent && !selectedStudentId ? (
                              <button
                                className="attendance-bar-name"
                                type="button"
                                aria-controls="attendance-history"
                                onClick={() => onSelectStudent(id)}
                              >
                                {name}
                                <ProgramBadge
                                  programs={programs}
                                  studentId={id}
                                />
                              </button>
                            ) : (
                              <span className="attendance-bar-student">
                                {name}
                                <ProgramBadge
                                  programs={programs}
                                  studentId={id}
                                />
                              </span>
                            )}
                            {/* Each total stays whole; lines break only
                              between them (owner, 2026-12-26). */}
                            <span className="attendance-bar-count">
                              <span className="attendance-bar-stat">
                                {monthStatuses
                                  ? t(
                                      `Attended ${count} ${count === 1 ? 'day' : 'days'}`,
                                      `出勤 ${count} 天`,
                                    )
                                  : t(
                                      `${count} ${count === 1 ? 'day' : 'days'}`,
                                      `${count} 天`,
                                    )}
                              </span>
                              {monthStatuses?.get(id) && (
                                <span className="attendance-bar-absent">
                                  {' · '}
                                  <span className="attendance-bar-stat">
                                    {t(
                                      `absent ${monthStatuses.get(id)?.absent.length ?? 0}`,
                                      `缺席 ${monthStatuses.get(id)?.absent.length ?? 0} 天`,
                                    )}
                                  </span>
                                  {(monthStatuses.get(id)?.leave.length ?? 0) >
                                    0 && (
                                    <>
                                      {' · '}
                                      <span className="attendance-bar-stat">
                                        {t(
                                          `leave ${monthStatuses.get(id)?.leave.length}`,
                                          `请假 ${monthStatuses.get(id)?.leave.length} 天`,
                                        )}
                                      </span>
                                    </>
                                  )}
                                </span>
                              )}
                            </span>
                            {/* Regular, weekend and holiday attendance as separate
                              bars; weekend-class students show no regular bar. */}
                            <div className="attendance-bar-kinds">
                              {shownAttendanceKinds(group, attended).map(
                                (kind) => (
                                  <div
                                    className="attendance-bar-kind"
                                    data-kind={kind}
                                    key={kind}
                                  >
                                    <span className="attendance-bar-kind-label">
                                      {kindLabels[kind]}{' '}
                                      {t(
                                        `${attended[kind]} / ${kindDays[kind]} ${kindDays[kind] === 1 ? 'day' : 'days'}`,
                                        `${attended[kind]} / ${kindDays[kind]} 天`,
                                      )}
                                    </span>
                                    <div
                                      className="attendance-bar-track"
                                      aria-hidden="true"
                                    >
                                      <span
                                        style={{
                                          // Measured against that kind's days.
                                          width: `${Math.min(100, (attended[kind] / Math.max(1, kindDays[kind])) * 100)}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                ),
                              )}
                              {/* Made-up days as their own bar, only when
                                there are any (owner, 2026-12-26). They are
                                already in the attended days above. */}
                              {madeUp > 0 && (
                                <div
                                  className="attendance-bar-kind"
                                  data-kind="made-up"
                                >
                                  <span className="attendance-bar-kind-label">
                                    {t(
                                      `Made up ${madeUp} ${madeUp === 1 ? 'day' : 'days'} (included in attendance)`,
                                      `补记出勤 ${madeUp} 天（已计入出勤）`,
                                    )}
                                  </span>
                                  <div
                                    className="attendance-bar-track"
                                    aria-hidden="true"
                                  >
                                    <span
                                      style={{
                                        // Measured against the planned days.
                                        width: `${Math.min(100, (madeUp / Math.max(1, plannedAttendanceTotal(kindDays))) * 100)}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              )}
                              {/* Leave days as their own bar, only when there
                                are any (owner's request, 2026-12-25). */}
                              {(monthStatuses?.get(id)?.leave.length ?? 0) >
                                0 && (
                                <div
                                  className="attendance-bar-kind"
                                  data-kind="leave"
                                >
                                  <span className="attendance-bar-kind-label">
                                    {t(
                                      `Leave ${monthStatuses?.get(id)?.leave.length} ${monthStatuses?.get(id)?.leave.length === 1 ? 'day' : 'days'}`,
                                      `请假 ${monthStatuses?.get(id)?.leave.length} 天`,
                                    )}
                                  </span>
                                  <div
                                    className="attendance-bar-track"
                                    aria-hidden="true"
                                  >
                                    <span
                                      style={{
                                        // Measured against the planned days.
                                        width: `${Math.min(100, ((monthStatuses?.get(id)?.leave.length ?? 0) / Math.max(1, plannedAttendanceTotal(kindDays))) * 100)}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          </li>
                        ),
                      )}
                    </ul>
                  </section>
                ),
              )
            : null}
          {selectedStudentId && selectedBars.length === 0 && (
            <p className="pickup-status">
              {t(
                'Graduated and inactive students are not shown in the chart.',
                '毕业和停用的学员不显示在柱状图中。',
              )}
            </p>
          )}
          {students.length > 0 ? null : (
            <p className="pickup-status">
              {t('No students in the roster.', '学生名册暂无记录。')}
            </p>
          )}
        </section>
        {selectedStudentId && (
          <div className="attendance-report-detail">{children}</div>
        )}
      </div>
    </section>
  );
}
