import { useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { AttendancePdfExport } from './AttendancePdfExport';
import {
  adjacentMonth,
  monthStart,
  summarizeAttendanceMonth,
  type AttendanceReportStudent,
  type MonthlyAttendanceReport,
} from './attendanceReport';
import type { DemoAttendanceByDay } from './demoAttendance';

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
/** The class a student is enrolled in, for the chart filter. */
export type StudentProgramKind = 'regular' | 'weekend';
type ChartProgram = 'all' | StudentProgramKind;
// Like the attendance-list calendar: closures and holiday programs share the
// holiday colour, weekends are colour only.
const shownMark = (mark: DayMark) =>
  mark.kind === 'weekend' ? 'weekend' : 'holiday';

export function AttendanceMonthSummary({
  today,
  day,
  month,
  attendanceByDay,
  students,
  onSelectDay,
  onBrowseMonth,
  children,
  minimumDay,
  selectedStudentId,
  onSelectStudent,
  studentFilter,
  exportMonths,
  loadReport,
  dayMark,
  studentProgram,
}: {
  today: string;
  day: string;
  month: string;
  attendanceByDay: DemoAttendanceByDay;
  students: AttendanceReportStudent[];
  onSelectDay: (day: string) => void;
  onBrowseMonth: (month: string) => void;
  children: ReactNode;
  minimumDay?: string;
  selectedStudentId?: string;
  onSelectStudent?: (studentId: string) => void;
  // Rendered above the bars, e.g. the student filter.
  studentFilter?: ReactNode;
  // Months the PDF export can include, newest first.
  exportMonths?: string[];
  loadReport?: (month: string) => Promise<MonthlyAttendanceReport>;
  dayMark?: (day: string) => DayMark | undefined;
  // Each student's class; when given, the chart can be filtered by class.
  studentProgram?: (studentId: string) => StudentProgramKind | undefined;
}) {
  const { locale, t } = useLocale();
  const [chartProgram, setChartProgram] = useState<ChartProgram>('regular');
  const firstWeekday = monthStart(month).getUTCDay();
  const nextMonth = adjacentMonth(month, 1);
  const report = summarizeAttendanceMonth(
    month,
    today,
    attendanceByDay,
    students,
    locale,
  );
  const { dates, recordedDays, chartStudents } = report;
  // The student filter narrows the chart to one bar; a bar selects its student.
  const selectedBars = chartStudents.filter(
    ({ id }) => !selectedStudentId || id === selectedStudentId,
  );
  // A graduated or inactive student has no bar; the chart then says so.
  const programBars = (program: ChartProgram) =>
    chartStudents.filter(
      ({ id }) =>
        program === 'all' || !studentProgram || studentProgram(id) === program,
    );
  const shownBars = selectedStudentId
    ? selectedBars
    : programBars(chartProgram);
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
          return mark ? [shownMark(mark)] : [];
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
          disabled={nextMonth > today.slice(0, 7)}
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
      <div className="attendance-report-layout">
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

                    const { date, dayNumber, count } = cell;
                    const dateLabel = formats[locale].day.format(
                      new Date(`${date}T00:00:00Z`),
                    );
                    const countLabel =
                      count === undefined
                        ? t('no record', '暂无记录')
                        : t(`${count} checked in`, `${count} 人签到`);
                    const mark = dayMark?.(date);
                    return (
                      <td key={weekday}>
                        <button
                          className="attendance-calendar-day"
                          type="button"
                          data-mark={mark && shownMark(mark)}
                          title={mark ? markLabel(mark) : undefined}
                          aria-label={`${dateLabel}${mark ? ` · ${markLabel(mark)}` : ''} · ${date > today ? t('upcoming', '未到日期') : countLabel}`}
                          aria-controls="attendance-history"
                          aria-current={date === today ? 'date' : undefined}
                          aria-pressed={date === day}
                          disabled={
                            date > today ||
                            (minimumDay !== undefined && date < minimumDay)
                          }
                          onClick={() => onSelectDay(date)}
                        >
                          <time dateTime={date}>{dayNumber}</time>
                          <span>{date <= today && (count ?? '—')}</span>
                          {mark && mark.kind !== 'weekend' && (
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
          {dates.some(
            ({ date, count }) => date <= today && count === undefined,
          ) && (
            <p className="pickup-status">
              {minimumDay
                ? t(
                    '— means the date is outside the report range.',
                    '— 表示该日期不在报表范围内。',
                  )
                : t(
                    '— means there is no record in this preview session.',
                    '— 表示本次演示没有该日记录。',
                  )}
            </p>
          )}
          {children}
        </div>
        <section
          className="attendance-chart"
          id="attendance-chart"
          aria-labelledby="attendance-chart-heading"
        >
          <div className="attendance-chart-heading">
            <h3 id="attendance-chart-heading">
              {t('Attendance by student', '学生出勤柱状图')}
            </h3>
            <span className="attendance-student-total">
              {t(
                `${currentStudents} current ${currentStudents === 1 ? 'student' : 'students'}`,
                `当前学员 ${currentStudents} 人`,
              )}
            </span>
          </div>
          <p className="pickup-status">
            {t(
              `${recordedDays} ${recordedDays === 1 ? 'day' : 'days'} tracked this month`,
              `本月已统计 ${recordedDays} 天`,
            )}
          </p>
          {studentFilter}
          {studentProgram && !selectedStudentId && (
            <div
              className="attendance-chart-programs"
              role="group"
              aria-label={t('Filter chart by class', '按班型筛选柱状图')}
            >
              {(['all', 'regular', 'weekend'] as const).map((program) => (
                <button
                  key={program}
                  type="button"
                  aria-pressed={chartProgram === program}
                  onClick={() => setChartProgram(program)}
                >
                  {program === 'all'
                    ? t('All', '全部')
                    : program === 'regular'
                      ? t('Regular', '常规班')
                      : t('Weekend', '周末班')}
                  {t(
                    ` (${programBars(program).length})`,
                    `（${programBars(program).length}）`,
                  )}
                </button>
              ))}
            </div>
          )}
          {students.length > 0 ? (
            <ul
              className="attendance-bars"
              role="list"
              aria-label={t(
                'Days attended by each student',
                '每位学生的出勤天数',
              )}
            >
              {shownBars.map(({ id, name, count }) => (
                <li className="attendance-bar" key={id}>
                  {onSelectStudent ? (
                    <button
                      className="attendance-bar-name"
                      type="button"
                      aria-controls="attendance-history"
                      aria-pressed={id === selectedStudentId}
                      onClick={() =>
                        onSelectStudent(id === selectedStudentId ? '' : id)
                      }
                    >
                      {name}
                    </button>
                  ) : (
                    <strong>{name}</strong>
                  )}
                  <span className="attendance-bar-count">
                    {t(
                      `${count} ${count === 1 ? 'day' : 'days'}`,
                      `${count} 天`,
                    )}
                  </span>
                  <div className="attendance-bar-track" aria-hidden="true">
                    <span
                      style={{
                        width: `${(count / Math.max(1, recordedDays)) * 100}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {selectedStudentId && selectedBars.length === 0 && (
            <p className="pickup-status">
              {t(
                'Graduated and inactive students are not shown in the chart.',
                '毕业和停用的学员不显示在柱状图中。',
              )}
            </p>
          )}
          {selectedStudentId && onSelectStudent && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => onSelectStudent('')}
            >
              {t('Show all students', '显示全部学员')}
            </button>
          )}
          {students.length > 0 ? null : (
            <p className="pickup-status">
              {t('No students in the roster.', '学生名册暂无记录。')}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
