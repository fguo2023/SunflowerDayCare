import { expect, test } from 'vitest';
import {
  parseSchoolYearState,
  previousSchoolYear,
  schoolYearMonths,
  schoolYearOf,
  schoolYearStatus,
  validSchoolYearStart,
} from '../../src/features/admin/schoolYear';
import { summarizeSchoolYear } from '../../src/features/attendance/schoolYearReport';

test('school years run from the start day to the day before it a year later', () => {
  expect(schoolYearOf('2026-12-24', '09-01')).toEqual({
    startDate: '2026-09-01',
    endDate: '2027-08-31',
  });
  expect(schoolYearOf('2026-08-31', '09-01')).toEqual({
    startDate: '2025-09-01',
    endDate: '2026-08-31',
  });
  expect(schoolYearOf('2028-03-01', '03-01').endDate).toBe('2029-02-28');
  expect(previousSchoolYear('2026-12-24', '09-01')).toEqual({
    startDate: '2025-09-01',
    endDate: '2026-08-31',
  });
  expect(schoolYearMonths(schoolYearOf('2026-12-24', '08-15'))).toEqual([
    '2026-08',
    '2026-09',
    '2026-10',
    '2026-11',
    '2026-12',
    '2027-01',
    '2027-02',
    '2027-03',
    '2027-04',
    '2027-05',
    '2027-06',
    '2027-07',
    '2027-08',
  ]);
  expect(validSchoolYearStart('08-28')).toBe(true);
  expect(validSchoolYearStart('08-29')).toBe(false);
  expect(validSchoolYearStart('13-01')).toBe(false);
});

test('a finished year waits for its export and reset; then the next year ends soon', () => {
  const base = parseSchoolYearState({
    ownerUid: 'owner',
    startedOn: '2025-12-24',
  });
  expect(base.start).toBe('09-01');
  expect(base.startSaved).toBe(false);
  // Started before the last year ended: export it.
  expect(schoolYearStatus(base, '2026-12-24')).toEqual({
    kind: 'export',
    year: { startDate: '2025-09-01', endDate: '2026-08-31' },
  });
  // Started after it ended: nothing to export yet.
  expect(
    schoolYearStatus({ ...base, startDay: '2026-09-10' }, '2026-12-24'),
  ).toEqual({ kind: 'none' });
  // Reset done: the reminder comes back 30 days before the current year ends.
  const done = {
    ...base,
    resetBefore: '2026-09-01',
    resetCompletedBefore: '2026-09-01',
  };
  expect(schoolYearStatus(done, '2026-12-24')).toEqual({ kind: 'none' });
  expect(schoolYearStatus(done, '2027-08-10')).toEqual({
    kind: 'ending',
    year: { startDate: '2026-09-01', endDate: '2027-08-31' },
    daysLeft: 21,
  });
  expect(schoolYearStatus(done, '2027-09-01').kind).toBe('export');
  // An unfinished reset comes first.
  expect(
    schoolYearStatus({ ...base, resetBefore: '2026-09-01' }, '2026-12-24'),
  ).toEqual({ kind: 'resetting', resetBefore: '2026-09-01' });
});

test('the year summary counts each month by type of day, absences and leave', () => {
  const at = 1_000;
  const records = {
    '2026-09-01': { a: { clockInAt: at } },
    '2026-09-02': { b: { clockInAt: at } },
    '2026-09-05': { a: { clockInAt: at } },
    '2026-10-01': { b: { clockInAt: at } },
    '2026-08-31': { a: { clockInAt: at } },
  };
  const [a, b, c] = summarizeSchoolYear({
    startDate: '2026-09-01',
    endDate: '2027-08-31',
    months: ['2026-09', '2026-10'],
    records,
    students: [
      { id: 'a', name: 'A', classroom: '' },
      { id: 'b', name: 'B', classroom: '' },
      { id: 'c', name: 'C', classroom: '', active: false },
      { id: 'd', name: 'D', classroom: '', active: false },
    ],
    dayKind: (day) => (day === '2026-09-05' ? 'weekend' : 'regular'),
    expected: (id, day) => day !== '2026-09-05' && id !== 'd',
    onLeave: (id, day) => id === 'a' && day === '2026-10-01',
  });
  expect(a.months[0]).toEqual({
    month: '2026-09',
    regular: 1,
    weekend: 1,
    holiday: 0,
    absent: 1,
    leave: 0,
  });
  expect(a.months[1].leave).toBe(1);
  expect(a.totals).toEqual({
    regular: 1,
    weekend: 1,
    holiday: 0,
    absent: 1,
    leave: 1,
  });
  expect(a.absentDates).toEqual(['2026-09-02']);
  expect(a.leaveDates).toEqual(['2026-10-01']);
  expect(b.totals.regular).toBe(2);
  // A former student with absences stays; one with nothing to show is left out.
  expect(c.id).toBe('c');
  expect(c.active).toBe(false);
});
