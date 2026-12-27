import { expect, test } from 'vitest';
import {
  inactiveDuring,
  type RosterChange,
} from '../../src/features/attendance/studentInactivity';
import {
  attendanceKindFor,
  createAttendancePlan,
  plannedAttendanceTotal,
  shownAttendanceKinds,
  summarizeAttendanceMonth,
  type AttendancePlan,
} from '../../src/features/attendance/attendanceReport';
import {
  emptyCalendar,
  type SchoolCalendar,
} from '../../src/features/admin/schoolCalendar';
import type { EnrollmentMap } from '../../src/features/attendance/studentPrograms';

const students = [
  { id: 'regular', name: 'Sample Regular', classroom: '' },
  { id: 'weekend', name: 'Sample Weekend', classroom: '' },
  { id: 'both', name: 'Sample Both', classroom: '' },
];

test('inactive dates cover multiple pauses, including a pause spanning a month and a same-day return', () => {
  const change = (day: string, active: boolean, at: number): RosterChange => ({
    studentId: 'regular',
    day,
    active,
    at,
  });
  const inactive = inactiveDuring(
    [
      change('2027-02-05', false, 4),
      change('2027-02-01', true, 1),
      change('2027-02-03', false, 2),
      change('2027-02-03', true, 3),
      change('2027-03-02', true, 5),
      change('2027-03-06', false, 6),
    ],
    '2027-01-01',
  );
  expect(inactive('regular', '2027-01-01')).toBe(true);
  expect(inactive('regular', '2027-02-01')).toBe(false);
  expect(inactive('regular', '2027-02-03')).toBe(false);
  expect(inactive('regular', '2027-02-05')).toBe(true);
  expect(inactive('regular', '2027-03-01')).toBe(true);
  expect(inactive('regular', '2027-03-02')).toBe(false);
  expect(inactive('regular', '2027-03-07')).toBe(true);
  expect(inactive('weekend', '2027-02-07')).toBe(false);
});

test('only individual denominators drop paused days, preserving actual attendance and the class calendar', () => {
  const records = {
    '2027-02-01': { regular: { clockInAt: 1 } },
    '2027-02-02': { both: { clockInAt: 2 } },
    '2027-02-03': { both: { clockInAt: 3 } },
    '2027-02-04': { regular: { clockInAt: 4 } },
    '2027-02-06': { both: { clockInAt: 5 } },
  };
  const inactive = inactiveDuring(
    [
      { studentId: 'regular', day: '2027-02-01', active: false, at: 1 },
      { studentId: 'regular', day: '2027-02-04', active: true, at: 2 },
      { studentId: 'weekend', day: '2027-02-06', active: false, at: 3 },
      { studentId: 'weekend', day: '2027-02-07', active: true, at: 4 },
    ],
    '2027-02-01',
  );
  const report = summarizeAttendanceMonth(
    '2027-02',
    '2027-02-28',
    records,
    students,
    'en',
    (date) =>
      date.endsWith('06')
        ? 'weekend'
        : date.endsWith('03')
          ? 'holiday'
          : 'regular',
    programs,
    inactive,
  );
  const bar = (id: string) =>
    report.chartStudents.find((row) => row.id === id)!;
  expect(report.kindDays).toEqual({ regular: 3, weekend: 1, holiday: 1 });
  expect(bar('regular').kindDays).toEqual({
    regular: 2,
    weekend: 1,
    holiday: 0,
  });
  expect(bar('regular').count).toBe(2);
  expect(bar('weekend').kindDays.weekend).toBe(0);
  expect(bar('both').kindDays).toEqual(report.kindDays);
  expect(report.total).toBe(5);
});
const programs: EnrollmentMap = new Map([
  ['weekend', { regular: false, weekend: true }],
  ['both', { regular: true, weekend: true }],
]);

// Expected days in February 2027 by kind; the plan decides who is absent.
function plannedDays(plan: AttendancePlan, studentId: string) {
  const days = { regular: 0, weekend: 0, holiday: 0 };
  for (let day = 1; day <= 28; day++) {
    const kind = plan(studentId, `2027-02-${String(day).padStart(2, '0')}`);
    if (kind) days[kind]++;
  }
  return days;
}

test('the attendance plan separates regular, weekend and registered holidays without double counting', () => {
  const calendar: SchoolCalendar = {
    closures: {
      '2027-02-02': 'Closed weekday',
      '2027-02-07': 'Closed weekend',
    },
    holidayPrograms: {
      weekends: {
        name: 'Weekend',
        kind: 'weekend',
        startDate: '2027-02-01',
        endDate: '2027-02-28',
        openingTime: '09:00',
        closingTime: '15:00',
        weekdays: [0, 6],
      },
      holiday: {
        name: 'Holiday',
        startDate: '2027-02-03',
        endDate: '2027-02-04',
        openingTime: '09:00',
        closingTime: '15:00',
      },
    },
  };
  const plan = createAttendancePlan(calendar, programs, [
    { day: '2027-02-02', studentId: 'regular' },
    { day: '2027-02-03', studentId: 'regular' },
    { day: '2027-02-04', studentId: 'weekend' },
    { day: '2027-02-06', studentId: 'regular' },
    { day: '2027-02-07', studentId: 'weekend' },
  ]);
  expect(plannedDays(plan, 'regular')).toEqual({
    regular: 17,
    weekend: 1,
    holiday: 2,
  });
  expect(plannedDays(plan, 'weekend')).toEqual({
    regular: 0,
    weekend: 6,
    holiday: 2,
  });
  expect(plannedDays(plan, 'both')).toEqual({
    regular: 17,
    weekend: 6,
    holiday: 0,
  });
  expect(plannedAttendanceTotal(plannedDays(plan, 'regular'))).toBe(20);
});

test('a weekend day saved with nobody on its list expects nobody in the report', () => {
  const calendar: SchoolCalendar = {
    closures: {},
    holidayPrograms: {
      weekends: {
        name: 'Weekend',
        kind: 'weekend',
        startDate: '2027-02-06',
        endDate: '2027-02-07',
        openingTime: '09:00',
        closingTime: '15:00',
        weekdays: [0, 6],
      },
    },
  };
  // Saturday has no list; Sunday has only the marker of a saved empty list.
  const plan = createAttendancePlan(calendar, programs, [
    { day: '2027-02-07', studentId: '' },
  ]);
  expect(plan('weekend', '2027-02-06')).toBe('weekend');
  expect(plan('weekend', '2027-02-07')).toBeUndefined();
});

test('attended days split into regular, weekend and holiday by the kind of day', () => {
  const report = summarizeAttendanceMonth(
    '2027-02',
    '2027-02-10',
    {
      '2027-02-01': {
        regular: { clockInAt: 123 },
        both: { clockInAt: 124 },
        weekend: { clockInAt: 126 },
      },
      '2027-02-03': { regular: { clockInAt: 125 } },
      '2027-02-06': {
        regular: { clockInAt: 456 },
        weekend: { clockInAt: 457 },
      },
    },
    students,
    'en',
    (day) =>
      day === '2027-02-06'
        ? 'weekend'
        : day === '2027-02-03'
          ? 'holiday'
          : 'regular',
    programs,
  );
  const find = (id: string) =>
    report.chartStudents.find((student) => student.id === id);
  expect(find('regular')).toMatchObject({
    count: 3,
    group: 'regular',
    attended: { regular: 1, weekend: 1, holiday: 1 },
  });
  expect(find('both')).toMatchObject({
    count: 1,
    group: 'regular',
    attended: { regular: 1, weekend: 0, holiday: 0 },
  });
  // Days by kind in the whole month, the base each class is measured
  // against: reported days (01, 03, 06 and today, the 10th) plus the 12
  // upcoming weekdays; ordinary weekends without check-ins are not counted.
  expect(report.kindDays).toEqual({ regular: 14, weekend: 1, holiday: 1 });
  // A weekend-class student's regular-day check-in is not charted.
  expect(find('weekend')).toMatchObject({
    count: 1,
    group: 'weekend',
    attended: { regular: 1, weekend: 1, holiday: 0 },
  });
  expect(shownAttendanceKinds('weekend', find('weekend')!.attended)).toEqual([
    'weekend',
  ]);
  expect(shownAttendanceKinds('regular', find('regular')!.attended)).toEqual([
    'regular',
    'weekend',
    'holiday',
  ]);
  expect(shownAttendanceKinds('regular', find('both')!.attended)).toEqual([
    'regular',
  ]);
  expect(report.chartStudents).toHaveLength(3);
});

test('the regular plan excludes ordinary weekends and respects the report start date', () => {
  const plan = createAttendancePlan(emptyCalendar, programs, [], '2027-02-15');
  expect(plannedDays(plan, 'regular')).toEqual({
    regular: 10,
    weekend: 0,
    holiday: 0,
  });
  expect(plannedDays(plan, 'weekend')).toEqual({
    regular: 0,
    weekend: 0,
    holiday: 0,
  });
});

test('a holiday on a weekend counts as weekend; only weekday holidays are holidays', () => {
  // 2027-02-06 is a Saturday, 2027-02-07 a Sunday, 2027-02-08 a Monday.
  expect(attendanceKindFor('2027-02-06', 'closed')).toBe('weekend');
  expect(attendanceKindFor('2027-02-07', 'holiday')).toBe('weekend');
  expect(attendanceKindFor('2027-02-08', 'closed')).toBe('holiday');
  expect(attendanceKindFor('2027-02-08', 'holiday')).toBe('holiday');
  expect(attendanceKindFor('2027-02-06', 'weekend')).toBe('weekend');
  expect(attendanceKindFor('2027-02-06', undefined)).toBe('regular');
  expect(attendanceKindFor('2027-02-08', undefined)).toBe('regular');
});
