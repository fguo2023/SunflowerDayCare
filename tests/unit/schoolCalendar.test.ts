import { expect, test } from 'vitest';
import { isAbsenceTime } from '../../src/features/attendance/absenceWindow';
import {
  isSchoolClosingSoon,
  isWithinSchoolHours,
} from '../../src/features/admin/openingTime';
import {
  calendarProblem,
  commonHolidays,
  holidayDays,
  hoursOnDay,
  parseSchoolCalendar,
  scheduleOn,
  type SchoolCalendar,
} from '../../src/features/admin/schoolCalendar';

const summer = {
  name: 'Summer program',
  startDate: '2027-06-14',
  endDate: '2027-06-18',
  openingTime: '09:00',
  closingTime: '15:00',
};
const calendar: SchoolCalendar = {
  closures: { '2027-07-05': 'Independence Day (observed)' },
  holidayPrograms: { summer },
};
const regular = {
  openingTime: '08:00',
  closingTime: '17:30',
  calendar,
};
// 10:00 and 14:55 PDT on 2027-06-15.
const tenAm = Date.parse('2027-06-15T17:00:00Z');
const fiveToThree = Date.parse('2027-06-15T21:55:00Z');

test('each day follows a closure, a holiday program or the regular hours', () => {
  expect(scheduleOn(calendar, '2027-07-05')).toEqual({
    kind: 'closed',
    name: 'Independence Day (observed)',
  });
  expect(scheduleOn(calendar, '2027-06-15')).toMatchObject({
    kind: 'holiday',
    programId: 'summer',
  });
  expect(scheduleOn(calendar, '2027-06-19')).toEqual({ kind: 'regular' });

  expect(hoursOnDay(regular, '2027-06-15')).toMatchObject({
    openingTime: '09:00',
    closingTime: '15:00',
    programName: 'Summer program',
  });
  expect(hoursOnDay(regular, '2027-06-21')).toMatchObject({
    openingTime: '08:00',
    closingTime: '17:30',
  });
  expect(hoursOnDay(regular, '2027-07-05')?.closed).toBe(
    'Independence Day (observed)',
  );
});

test('a holiday program’s hours drive check-in, absence and the reminder', () => {
  const holiday = hoursOnDay(regular, '2027-06-15')!;
  expect(isWithinSchoolHours(holiday, tenAm)).toBe(true);
  expect(isSchoolClosingSoon(holiday, fiveToThree)).toBe(true);
  // The regular day would not be closing at 14:55.
  expect(isSchoolClosingSoon(regular, fiveToThree)).toBe(false);

  const closed = hoursOnDay(regular, '2027-07-05')!;
  const julyNoon = Date.parse('2027-07-05T19:00:00Z');
  expect(isWithinSchoolHours(closed, julyNoon)).toBe(false);
  expect(isAbsenceTime({ hours: closed }, julyNoon)).toBe(false);
  expect(isSchoolClosingSoon(closed, julyNoon)).toBe(false);
});

test('holidayDays maps every program day for the rules', () => {
  expect(holidayDays({ summer })).toEqual({
    '2027-06-14': 'summer',
    '2027-06-15': 'summer',
    '2027-06-16': 'summer',
    '2027-06-17': 'summer',
    '2027-06-18': 'summer',
  });
});

test('overlapping or malformed programs cannot be saved', () => {
  expect(calendarProblem(calendar)).toBeUndefined();
  expect(
    calendarProblem({
      ...calendar,
      holidayPrograms: {
        summer,
        camp: {
          ...summer,
          name: 'Camp',
          startDate: '2027-06-18',
          endDate: '2027-06-25',
        },
      },
    }),
  ).toBe('program-overlap');
  expect(
    calendarProblem({
      ...calendar,
      holidayPrograms: { summer: { ...summer, closingTime: '08:00' } },
    }),
  ).toBe('program-invalid');
  expect(
    calendarProblem({
      ...calendar,
      holidayPrograms: { summer: { ...summer, endDate: '2027-06-01' } },
    }),
  ).toBe('program-invalid');
  expect(
    calendarProblem({ ...calendar, closures: { '2027-02-30': 'Nope' } }),
  ).toBe('closure-name');
});

test('stored calendars skip malformed entries', () => {
  expect(
    parseSchoolCalendar({
      closures: { '2027-01-01': 'New Year', bad: 'x', '2027-01-02': '' },
      holidayPrograms: { summer, broken: { name: 'x' } },
    }),
  ).toEqual({
    closures: { '2027-01-01': 'New Year' },
    holidayPrograms: { summer },
  });
});

test('common holidays land on the right days', () => {
  const days = Object.fromEntries(
    commonHolidays(2027).map(({ day, name }) => [name[0], day]),
  );
  expect(days['Martin Luther King Jr. Day']).toBe('2027-01-18');
  expect(days['Memorial Day']).toBe('2027-05-31');
  expect(days['Labor Day']).toBe('2027-09-06');
  expect(days.Thanksgiving).toBe('2027-11-25');
  expect(days['Day after Thanksgiving']).toBe('2027-11-26');
});

const weekends = {
  name: 'Weekend program',
  startDate: '2027-06-01',
  endDate: '2027-06-30',
  openingTime: '09:00',
  closingTime: '13:00',
  kind: 'weekend' as const,
  weekdays: [6, 0],
};

test('a weekend program runs only on its weekdays, and a holiday program takes those days over', () => {
  // June 2027: the 5th is a Saturday, the 14th–18th a Monday–Friday.
  const winter = { ...summer, startDate: '2027-06-12', endDate: '2027-06-20' };
  const calendar: SchoolCalendar = {
    closures: {},
    holidayPrograms: { weekends, winter },
  };
  const days = holidayDays(calendar.holidayPrograms);
  expect(days['2027-06-05']).toBe('weekends');
  expect(days['2027-06-07']).toBeUndefined();
  // Inside the holiday program, its weekend days belong to it.
  expect(days['2027-06-12']).toBe('winter');
  expect(days['2027-06-19']).toBe('winter');
  expect(days['2027-06-26']).toBe('weekends');
  expect(calendarProblem(calendar)).toBeUndefined();
  const saturday = scheduleOn(calendar, '2027-06-05');
  expect(saturday.kind === 'holiday' && saturday.programKind).toBe('weekend');
  expect(
    hoursOnDay(
      { openingTime: '08:00', closingTime: '17:00', calendar },
      '2027-06-26',
    ),
  ).toMatchObject({ openingTime: '09:00', programKind: 'weekend' });
  expect(scheduleOn(calendar, '2027-06-07').kind).toBe('regular');
});

test('two weekend programs cannot share a day, and weekend programs need weekdays', () => {
  expect(
    calendarProblem({
      closures: {},
      holidayPrograms: {
        a: weekends,
        b: { ...weekends, startDate: '2027-06-26' },
      },
    }),
  ).toBe('program-overlap');
  expect(
    calendarProblem({
      closures: {},
      holidayPrograms: { a: { ...weekends, weekdays: [] } },
    }),
  ).toBe('program-invalid');
  const parsed = parseSchoolCalendar({ holidayPrograms: { weekends } });
  expect(parsed.holidayPrograms.weekends).toEqual(weekends);
});
