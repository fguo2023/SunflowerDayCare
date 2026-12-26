import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  AttendanceHistory,
  studentMonthStatus,
} from '../../src/features/attendance/AttendanceHistory';
import { AttendanceMonthSummary } from '../../src/features/attendance/AttendanceMonthSummary';
import { summarizeAttendanceMonth } from '../../src/features/attendance/attendanceReport';

test('the report shows a leave bar only for students with leave that month', () => {
  const students = [
    { id: 'away', name: 'Sample Away', classroom: '' },
    { id: 'here', name: 'Sample Here', classroom: '' },
  ];
  const report = summarizeAttendanceMonth(
    '2026-12',
    '2026-12-12',
    { '2026-12-01': { here: { clockInAt: 1000 } } },
    students,
    'zh-CN',
  );
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendanceMonthSummary
        report={report}
        day="2026-12-12"
        students={students}
        monthStatuses={
          new Map([
            ['away', { absent: [], leave: ['2026-12-02', '2026-12-03'] }],
            ['here', { absent: ['2026-12-02'], leave: [] }],
          ])
        }
        onSelectDay={() => {}}
        onBrowseMonth={() => {}}
      >
        {null}
      </AttendanceMonthSummary>
    </LocaleProvider>,
  );
  const chart = markup.slice(markup.indexOf('id="attendance-chart"'));
  expect(chart.match(/data-kind="leave"/g)).toHaveLength(1);
  expect(chart).toContain('请假 2 天</span>');
  // The bar sits in the row of the student on leave.
  const away = chart.slice(
    chart.indexOf('Sample Away'),
    chart.indexOf('Sample Here'),
  );
  expect(away).toContain('data-kind="leave"');
});

test('made-up days count as attended, end the absence and get their own bar', () => {
  const students = [
    { id: 'made', name: 'Sample Made', classroom: '' },
    { id: 'here', name: 'Sample Here', classroom: '' },
  ];
  const records = {
    '2026-12-01': { here: { clockInAt: 1000 }, made: { clockInAt: 1000 } },
    '2026-12-02': {
      here: { clockInAt: 2000 },
      made: { clockInAt: 2000, madeUp: true },
    },
  };
  const report = summarizeAttendanceMonth(
    '2026-12',
    '2026-12-12',
    records,
    students,
    'zh-CN',
  );
  const made = report.chartStudents.find(({ id }) => id === 'made');
  expect(made).toMatchObject({ count: 2, madeUp: 1 });
  expect(report.chartStudents.find(({ id }) => id === 'here')?.madeUp).toBe(0);
  // The made-up day is not absent.
  expect(
    studentMonthStatus(
      students[0],
      Object.keys(records),
      records,
      '2026-12-12',
      () => true,
    ),
  ).toEqual({ absent: [], leave: [] });
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendanceMonthSummary
        report={report}
        day="2026-12-12"
        students={students}
        monthStatuses={
          new Map([
            ['made', { absent: [], leave: [] }],
            ['here', { absent: [], leave: [] }],
          ])
        }
        onSelectDay={() => {}}
        onBrowseMonth={() => {}}
      >
        {null}
      </AttendanceMonthSummary>
    </LocaleProvider>,
  );
  const chart = markup.slice(markup.indexOf('id="attendance-chart"'));
  expect(chart.match(/data-kind="made-up"/g)).toHaveLength(1);
  expect(chart).toContain('补记出勤 1 天（已计入出勤）');
  // Bars sort by name: the made-up bar is in the second row, not the first.
  expect(
    chart.slice(chart.indexOf('Sample Here'), chart.indexOf('Sample Made')),
  ).not.toContain('data-kind="made-up"');
  expect(chart.slice(chart.indexOf('Sample Made'))).toContain(
    'data-kind="made-up"',
  );
});

test('leave counts only days up to today, not leave booked for later', () => {
  const student = { id: 'away', name: 'Away', classroom: '' };
  // Another student checked in, so each day is saved.
  const records = Object.fromEntries(
    ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-28'].map((day) => [
      day,
      { other: { clockInAt: 1_000 } },
    ]),
  );
  const status = studentMonthStatus(
    student,
    Object.keys(records),
    records,
    '2026-12-25',
    () => true,
    (_, day) => day >= '2026-12-24',
  );
  expect(status).toEqual({
    absent: ['2026-12-23'],
    leave: ['2026-12-24', '2026-12-25'],
  });
});

test('within a term the report months run from the opening day to the end day', () => {
  const render = (term: { startDate: string; endDate: string }) =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <AttendanceHistory
          today="2026-12-25"
          attendanceByDay={{}}
          students={[{ id: 'a', name: 'A', classroom: '' }]}
          minimumDay="2025-12-25"
          term={term}
        />
      </LocaleProvider>,
    );
  const previous = (markup: string) =>
    /aria-label="上个月"[^>]*disabled/.test(markup) ||
    /disabled=""[^>]*aria-label="上个月"/.test(markup);
  // Opening day this month: no earlier month to browse.
  const opened = render({ startDate: '2026-12-01', endDate: '2027-11-30' });
  expect(previous(opened)).toBe(true);
  expect(opened).toContain('报表从 2026-12-01 开始统计');
  // Opening day earlier: the previous month can be browsed.
  expect(
    previous(render({ startDate: '2026-08-01', endDate: '2027-08-01' })),
  ).toBe(false);
});
