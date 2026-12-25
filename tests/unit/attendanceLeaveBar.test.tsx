import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { studentMonthStatus } from '../../src/features/attendance/AttendanceHistory';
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
