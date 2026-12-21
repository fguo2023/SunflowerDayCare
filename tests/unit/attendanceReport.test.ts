import { expect, test } from 'vitest';
import {
  createAttendancePlan,
  plannedAttendanceTotal,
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

test('attended days split into regular, weekend and holiday by the kind of day', () => {
  const report = summarizeAttendanceMonth(
    '2027-02',
    '2027-02-10',
    {
      '2027-02-01': { regular: { clockInAt: 123 }, both: { clockInAt: 124 } },
      '2027-02-03': { regular: { clockInAt: 125 } },
      '2027-02-06': { regular: { clockInAt: 456 } },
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
  expect(find('weekend')).toMatchObject({
    count: 0,
    group: 'weekend',
    attended: { regular: 0, weekend: 0, holiday: 0 },
  });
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
