import { expect, test } from 'vitest';
import { isAbsenceTime } from '../../src/features/attendance/absenceWindow';
import {
  isSchoolClosingSoon,
  isWithinSchoolHours,
} from '../../src/features/admin/openingTime';
import {
  addClosureRange,
  calendarKey,
  calendarProblem,
  closureRanges,
  sharedClosureHours,
  commonHolidays,
  holidayDays,
  holidayOptions,
  hoursOnDay,
  parseSchoolCalendar,
  scheduleOn,
  syncClosureHours,
  weekendProgramFor,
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

test('a closure day set to open uses its own hours', () => {
  const open: SchoolCalendar = {
    ...calendar,
    closureHours: {
      '2027-07-05': {
        source: 'custom',
        openingTime: '10:00',
        closingTime: '14:00',
      },
    },
  };
  expect(
    hoursOnDay({ ...regular, calendar: open }, '2027-07-05'),
  ).toMatchObject({
    openingTime: '10:00',
    closingTime: '14:00',
    closed: 'Independence Day (observed)',
  });
  // Without its own hours a closure day keeps the regular hours.
  expect(hoursOnDay(regular, '2027-07-05')).toMatchObject({
    openingTime: '08:00',
    closingTime: '17:30',
  });
  // Parsing keeps valid hours of closure days only.
  expect(
    parseSchoolCalendar({
      closures: open.closures,
      closureHours: {
        ...open.closureHours,
        '2027-07-06': {
          source: 'regular',
          openingTime: '08:00',
          closingTime: '17:30',
        },
        '2027-07-05x': {
          source: 'custom',
          openingTime: '15:00',
          closingTime: '14:00',
        },
      },
    }).closureHours,
  ).toEqual(open.closureHours);
  // Hours on a day that is no longer closed, or with closing before
  // opening, cannot be saved.
  expect(
    calendarProblem({
      ...open,
      closureHours: {
        '2027-07-06': {
          source: 'regular',
          openingTime: '08:00',
          closingTime: '17:30',
        },
      },
    }),
  ).toBe('closure-hours-invalid');
  expect(
    calendarProblem({
      ...open,
      closureHours: {
        '2027-07-05': {
          source: 'custom',
          openingTime: '14:00',
          closingTime: '10:00',
        },
      },
    }),
  ).toBe('closure-hours-invalid');
  expect(calendarProblem(open)).toBeUndefined();
  expect(calendarKey(open)).not.toBe(calendarKey(calendar));
});

test('closure-day hours follow the program they copy', () => {
  const weekend = {
    name: 'Weekend',
    startDate: '2027-01-02',
    endDate: '2027-06-27',
    openingTime: '09:00',
    closingTime: '15:00',
    kind: 'weekend' as const,
    weekdays: [6, 0],
  };
  const withWeekend: SchoolCalendar = {
    closures: { '2027-01-01': 'New Year', '2027-01-18': 'MLK Day' },
    holidayPrograms: { weekend: { ...weekend, openingTime: '10:00' } },
    closureHours: {
      '2027-01-01': {
        source: 'regular',
        openingTime: '08:00',
        closingTime: '17:30',
      },
      '2027-01-18': {
        source: 'weekend',
        programId: 'weekend',
        openingTime: '09:00',
        closingTime: '15:00',
      },
      '2027-02-15': {
        source: 'custom',
        openingTime: '09:00',
        closingTime: '12:00',
      },
    },
  };
  expect(
    syncClosureHours(withWeekend, {
      openingTime: '07:00',
      closingTime: '18:00',
    }),
  ).toEqual({
    '2027-01-01': {
      source: 'regular',
      openingTime: '07:00',
      closingTime: '18:00',
    },
    '2027-01-18': {
      source: 'weekend',
      programId: 'weekend',
      openingTime: '10:00',
      closingTime: '15:00',
    },
  });
  // A removed weekend program leaves its last hours as custom hours.
  expect(
    syncClosureHours(
      { ...withWeekend, holidayPrograms: {} },
      { openingTime: '07:00', closingTime: '18:00' },
    )['2027-01-18'],
  ).toEqual({ source: 'custom', openingTime: '09:00', closingTime: '15:00' });
  // A day borrows the weekend program around it, else the next one.
  expect(weekendProgramFor({ weekend }, '2027-03-01')?.[0]).toBe('weekend');
  expect(weekendProgramFor({ weekend }, '2026-12-25')?.[0]).toBe('weekend');
  expect(weekendProgramFor({}, '2027-03-01')).toBeUndefined();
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

test('closure ranges include both endpoints and keep dates outside the range', () => {
  const existing = { '2027-12-25': 'Christmas', '2028-01-01': 'New Year' };
  expect(addClosureRange({}, '2027-06-14', '2027-06-14', 'Training')).toEqual({
    '2027-06-14': 'Training',
  });
  expect(
    addClosureRange(existing, '2027-12-31', '2028-01-02', 'Winter break'),
  ).toEqual({
    '2027-12-25': 'Christmas',
    '2027-12-31': 'Winter break',
    '2028-01-01': 'Winter break',
    '2028-01-02': 'Winter break',
  });
  expect(addClosureRange({}, '2028-02-28', '2028-03-01', 'Closed')).toEqual({
    '2028-02-28': 'Closed',
    '2028-02-29': 'Closed',
    '2028-03-01': 'Closed',
  });
  expect(existing['2028-01-01']).toBe('New Year');
});

test('invalid or over-limit closure ranges are rejected in full', () => {
  expect(addClosureRange({}, '2027-07-02', '2027-07-01', 'Closed')).toBe(
    'invalid',
  );
  expect(addClosureRange({}, '2027-02-30', '2027-03-01', 'Closed')).toBe(
    'invalid',
  );
  expect(addClosureRange({}, '2027-01-01', '2027-01-02', ' ')).toBe('invalid');
  expect(addClosureRange({}, '2027-01-01', '2027-05-01', 'Closed')).toBe(
    'too-many-closures',
  );
  const full = addClosureRange({}, '2027-01-01', '2027-04-30', 'Closed');
  expect(typeof full).toBe('object');
  if (typeof full === 'string') throw new Error('Expected 120 closure days.');
  expect(Object.keys(full)).toHaveLength(120);
  expect(addClosureRange(full, '2027-04-30', '2027-05-01', 'Closed')).toBe(
    'too-many-closures',
  );
  expect(addClosureRange(full, '2027-04-30', '2027-04-30', 'Last day')).toEqual(
    { ...full, '2027-04-30': 'Last day' },
  );
});

test('contiguous custom closure dates group into editable ranges', () => {
  expect(
    closureRanges({
      '2028-01-02': 'Winter break',
      '2027-12-31': 'Winter break',
      '2028-01-01': 'Winter break',
      '2028-01-04': 'Winter break',
      '2028-01-05': 'Training',
    }),
  ).toEqual([
    { startDate: '2027-12-31', endDate: '2028-01-02', name: 'Winter break' },
    { startDate: '2028-01-04', endDate: '2028-01-04', name: 'Winter break' },
    { startDate: '2028-01-05', endDate: '2028-01-05', name: 'Training' },
  ]);
});

test('a cross-year closure keeps history read-only and each date has its own hours', () => {
  const days = ['2027-12-31', '2028-01-01', '2028-01-02'];
  const closures = Object.fromEntries(days.map((day) => [day, 'Winter break']));
  expect(closureRanges(closures, days[1])).toEqual([
    { name: 'Winter break', startDate: days[0], endDate: days[0] },
    { name: 'Winter break', startDate: days[1], endDate: days[2] },
  ]);
  const custom = {
    source: 'custom',
    openingTime: '09:30',
    closingTime: '13:00',
  } as const;
  const hours = { [days[1]]: custom };
  expect(sharedClosureHours(days, {})).toBeUndefined();
  expect(sharedClosureHours(days, hours)).toBe('mixed');
  expect(sharedClosureHours([days[1]], hours)).toEqual(custom);
  expect(
    sharedClosureHours(
      days,
      Object.fromEntries(days.map((day) => [day, custom])),
    ),
  ).toEqual(custom);
  expect(
    sharedClosureHours(days, {
      ...hours,
      [days[0]]: custom,
      [days[2]]: { ...custom, closingTime: '16:00' },
    }),
  ).toBe('mixed');
  const calendar = { closures, closureHours: hours, holidayPrograms: {} };
  const regularHours = { openingTime: '07:00', closingTime: '18:00', calendar };
  const saved = syncClosureHours(calendar, regularHours);
  expect(saved).toEqual(hours);
  expect(calendarProblem(calendar)).toBeUndefined();
  expect(hoursOnDay(regularHours, days[1])).toMatchObject({
    openingTime: '09:30',
    closingTime: '13:00',
  });
  expect(hoursOnDay(regularHours, days[2])).toMatchObject({
    openingTime: '07:00',
    closingTime: '18:00',
    closed: 'Winter break',
  });
});

test('custom holiday options repeat annually without automatically closing school', () => {
  const customHolidays = {
    '07-05': 'School anniversary',
    '01-01': 'New year closure',
  };
  for (const year of [2027, 2028]) {
    const options = holidayOptions(year, customHolidays);
    expect(options.filter(({ day }) => day === `${year}-01-01`)).toEqual([
      {
        day: `${year}-01-01`,
        name: ['New year closure', 'New year closure'],
        customDate: '01-01',
      },
    ]);
    expect(options.find(({ day }) => day === `${year}-07-05`)?.name).toEqual([
      'School anniversary',
      'School anniversary',
    ]);
  }
  const parsed = parseSchoolCalendar({
    customHolidays,
    closures: {},
    holidayPrograms: {},
  });
  expect(parsed.customHolidays).toEqual(customHolidays);
  expect(scheduleOn(parsed, '2027-07-05').kind).toBe('regular');
  expect(calendarKey(parsed)).not.toBe(
    calendarKey({ closures: {}, holidayPrograms: {} }),
  );
  expect(
    calendarProblem({ ...parsed, customHolidays: { '02-30': 'Invalid' } }),
  ).toBe('custom-holiday-invalid');
  expect(
    calendarProblem({ ...parsed, customHolidays: { '02-29': 'Leap day' } }),
  ).toBeUndefined();
  expect(
    parseSchoolCalendar({
      customHolidays: { '02-30': 'Invalid', '02-29': 'Leap day', '07-01': '' },
    }).customHolidays,
  ).toEqual({ '02-29': 'Leap day' });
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
