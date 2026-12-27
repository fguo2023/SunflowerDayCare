import { expect, test } from 'vitest';
import {
  clearingCutoff,
  parseSchoolTermState,
  periodMonths,
  reportTerm,
  schoolTermStatus,
  termReminderDue,
  termProblem,
  yearAfter,
} from '../../src/features/admin/schoolTerm';
import { summarizePeriod } from '../../src/features/attendance/periodReport';

test('a term opens up to a year back and ends after it, not before today', () => {
  const today = '2026-12-24';
  expect(termProblem('2026-12-28', '2027-12-28', today)).toBeUndefined();
  expect(termProblem('2025-12-24', '2026-12-24', today)).toBeUndefined();
  expect(termProblem('2025-12-23', '2026-12-24', today)).toBe('range');
  expect(termProblem('2028-01-29', '2028-06-01', today)).toBe('range');
  expect(termProblem('2027-02-30', '2027-12-28', today)).toBe('invalid');
  expect(termProblem('2027-01-08', '2027-12-28', today, '2027-01-09')).toBe(
    'range',
  );
  expect(
    termProblem('2027-01-08', '2027-12-28', today, '2027-01-08'),
  ).toBeUndefined();
  expect(termProblem('2027-01-08', '2027-01-08', today)).toBe('end');
  expect(termProblem('2026-01-08', '2026-12-23', today)).toBe('end');
  // At most 18 months: to the same date, clamped to a shorter month.
  expect(termProblem('2027-01-08', '2028-07-08', today)).toBeUndefined();
  expect(termProblem('2027-01-08', '2028-07-09', today)).toBe('end');
  expect(termProblem('2026-08-31', '2028-02-29', today)).toBeUndefined();
  expect(termProblem('2026-08-31', '2028-03-01', today)).toBe('end');
  expect(yearAfter('2026-12-28')).toBe('2027-12-28');
  expect(yearAfter('2028-02-29')).toBe('2029-02-28');
  expect(
    periodMonths({ startDate: '2026-08-20', endDate: '2027-01-07' }),
  ).toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01']);
});

test('with a term set, the data before today can be exported and cleared at any time', () => {
  const state = parseSchoolTermState({
    startedOn: '2025-12-24',
    termStart: '2027-01-08',
    termEnd: '2028-01-08',
  });
  expect(schoolTermStatus(state, '2026-12-24')).toEqual({
    kind: 'upcoming',
    termStart: '2027-01-08',
    termEnd: '2028-01-08',
    daysLeft: 15,
    period: { startDate: '2025-12-24', endDate: '2026-12-23' },
    clearBefore: '2026-12-24',
  });
  // Mid-term (owner, 2026-12-26): clearing still deletes before today.
  expect(schoolTermStatus(state, '2027-03-01')).toEqual({
    kind: 'clear',
    termStart: '2027-01-08',
    termEnd: '2028-01-08',
    period: { startDate: '2025-12-24', endDate: '2027-02-28' },
    clearBefore: '2027-03-01',
  });
  // After clearing today, nothing more today; tomorrow, up to then.
  const cleared = {
    ...state,
    resetBefore: '2027-03-01',
    resetCompletedBefore: '2027-03-01',
  };
  expect(schoolTermStatus(cleared, '2027-03-01')).toEqual({
    kind: 'clear',
    termStart: '2027-01-08',
    termEnd: '2028-01-08',
  });
  expect(clearingCutoff(cleared, '2027-03-01')).toBeUndefined();
  expect(clearingCutoff(cleared, '2027-03-02')).toBe('2027-03-02');
  expect(schoolTermStatus(cleared, '2027-03-05')).toMatchObject({
    period: { startDate: '2027-03-01', endDate: '2027-03-04' },
    clearBefore: '2027-03-05',
  });
  // A clearing that stopped comes first.
  expect(
    schoolTermStatus({ ...state, resetBefore: '2027-01-08' }, '2027-01-09'),
  ).toEqual({ kind: 'resetting', resetBefore: '2027-01-08' });
  // Without a term there is nothing to clear.
  expect(
    clearingCutoff(parseSchoolTermState({}), '2026-12-24'),
  ).toBeUndefined();
  expect(schoolTermStatus(parseSchoolTermState({}), '2026-12-24')).toEqual({
    kind: 'none',
  });
});

test('from 15 days before the term ends, the administrator is reminded to export, clear and set a new term', () => {
  const state = parseSchoolTermState({
    startedOn: '2025-12-24',
    termStart: '2027-01-08',
  });
  // No reminder before or after the opening day, only the card.
  expect(termReminderDue(schoolTermStatus(state, '2027-01-01'))).toBe(false);
  expect(termReminderDue(schoolTermStatus(state, '2027-01-09'))).toBe(false);
  expect(termReminderDue({ kind: 'none' })).toBe(false);
  expect(
    termReminderDue({ kind: 'resetting', resetBefore: '2027-01-08' }),
  ).toBe(true);
  const running = {
    startDay: '2025-12-24',
    termStart: '2026-08-01',
    termEnd: '2026-12-30',
  };
  expect(schoolTermStatus(running, '2026-12-14')).toMatchObject({
    kind: 'clear',
  });
  // 15 days before the end: export everything since first use, clear the
  // history before today.
  expect(schoolTermStatus(running, '2026-12-15')).toEqual({
    kind: 'ending',
    termStart: '2026-08-01',
    termEnd: '2026-12-30',
    daysLeft: 15,
    period: { startDate: '2025-12-24', endDate: '2026-12-30' },
    clearBefore: '2026-12-15',
  });
  expect(termReminderDue(schoolTermStatus(running, '2026-12-24'))).toBe(true);
  expect(clearingCutoff(running, '2026-12-24')).toBe('2026-12-24');
  expect(clearingCutoff(running, '2026-12-14')).toBe('2026-12-14');
  // Once cleared today, the reminder stays until a new term is set.
  const cleared = {
    ...running,
    resetBefore: '2026-12-24',
    resetCompletedBefore: '2026-12-24',
  };
  expect(schoolTermStatus(cleared, '2026-12-24')).toMatchObject({
    kind: 'ending',
    daysLeft: 6,
  });
  expect(
    (schoolTermStatus(cleared, '2026-12-24') as { clearBefore?: string })
      .clearBefore,
  ).toBeUndefined();
  expect(schoolTermStatus(cleared, '2027-01-02')).toMatchObject({
    kind: 'ending',
    daysLeft: -3,
    clearBefore: '2027-01-02',
  });
  // A new term ends the reminder.
  expect(
    termReminderDue(
      schoolTermStatus(
        { ...cleared, termStart: '2026-12-30', termEnd: '2027-12-30' },
        '2026-12-24',
      ),
    ),
  ).toBe(false);
});

test('the reports export the term, or the days before it while it is ahead', () => {
  const running = {
    termStart: '2026-12-28',
    termEnd: '2027-12-28',
    resetBefore: '2026-12-28',
    resetCompletedBefore: '2026-12-28',
  };
  expect(reportTerm(running, '2027-03-01')).toEqual({
    startDate: '2026-12-28',
    endDate: '2027-12-28',
  });
  expect(
    reportTerm(
      { ...running, termStart: '2027-12-28', termEnd: '2028-12-28' },
      '2027-12-20',
    ),
  ).toEqual({ startDate: '2026-12-28', endDate: '2027-12-27' });
  expect(reportTerm({}, '2027-03-01')).toBeUndefined();
});

test('the period summary counts each month by type of day, absences and leave', () => {
  const at = 1_000;
  const records = {
    '2026-09-01': { a: { clockInAt: at } },
    '2026-09-02': { b: { clockInAt: at } },
    '2026-09-05': { a: { clockInAt: at } },
    '2026-10-01': { b: { clockInAt: at } },
    '2026-08-31': { a: { clockInAt: at } },
  };
  const [a, b, c] = summarizePeriod({
    startDate: '2026-09-01',
    endDate: '2027-01-07',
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
  // Expected: saved days the student was expected; present + absent + leave.
  expect(a.months[0]).toEqual({
    month: '2026-09',
    expected: 2,
    present: 1,
    regular: 1,
    weekend: 1,
    holiday: 0,
    absent: 1,
    leave: 0,
  });
  expect(a.totals).toEqual({
    expected: 3,
    present: 1,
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

test('a term opening on the first day of use: nothing before it, then the days since', () => {
  const state = {
    startDay: '2026-09-01',
    termStart: '2026-09-01',
    termEnd: '2027-08-31',
  };
  expect(schoolTermStatus(state, '2026-09-01')).toEqual({
    kind: 'clear',
    termStart: '2026-09-01',
    termEnd: '2027-08-31',
    clearBefore: '2026-09-01',
  });
  expect(schoolTermStatus(state, '2026-12-26')).toMatchObject({
    kind: 'clear',
    period: { startDate: '2026-09-01', endDate: '2026-12-25' },
    clearBefore: '2026-12-26',
  });
  expect(schoolTermStatus(state, '2027-08-20').kind).toBe('ending');
});
