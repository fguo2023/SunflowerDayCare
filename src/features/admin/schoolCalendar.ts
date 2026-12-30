import { isValidOpeningTime, type SchoolHours } from './openingTime';

/**
 * A holiday program (假期班) runs on every day from startDate to endDate. A
 * weekend program (周末班) runs only on the chosen weekdays in that range
 * (0 Sunday … 6 Saturday, Los Angeles dates).
 */
export type HolidayProgram = {
  name: string;
  startDate: string;
  endDate: string;
  openingTime: string;
  closingTime: string;
  kind?: ProgramKind;
  weekdays?: number[];
};

export type ProgramKind = 'holiday' | 'weekend';

export const defaultWeekendDays = [6, 0];

export function programKind(program: HolidayProgram): ProgramKind {
  return program.kind === 'weekend' ? 'weekend' : 'holiday';
}

function validWeekdays(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 7 &&
    new Set(value).size === value.length &&
    value.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)
  );
}

/**
 * Closure days (闭园日) and holiday programs, stored beside the regular
 * program's hours in settings/opening. Days are Los Angeles dates.
 */
export type SchoolCalendar = {
  closures: Record<string, string>;
  holidayPrograms: Record<string, HolidayProgram>;
  customHolidays?: Record<string, string>;
  /** Closure days that open anyway, with the hours they open. */
  closureHours?: Record<string, ClosureHours>;
};

/**
 * The hours a closure day opens: copied from the regular program, from a
 * weekend program (programId), or set for that day. Copies are refreshed
 * whenever their source changes, so the rules read one map entry.
 */
export type ClosureHours = {
  source: 'regular' | 'weekend' | 'custom';
  openingTime: string;
  closingTime: string;
  programId?: string;
};

export const emptyCalendar: SchoolCalendar = {
  closures: {},
  holidayPrograms: {},
};

export const maxClosures = 120;
export const maxCustomHolidays = 16;
export const maxHolidayPrograms = 24;
export const maxHolidayDays = 400;
export const maxProgramNameLength = 40;

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

export function isCalendarDay(value: unknown): value is string {
  if (typeof value !== 'string' || !dayPattern.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function validName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= maxProgramNameLength
  );
}

export function isHolidayMonthDay(value: string) {
  return isCalendarDay(`2000-${value}`);
}

export function validHolidayProgram(value: unknown): value is HolidayProgram {
  if (!value || typeof value !== 'object') return false;
  const program = value as Record<string, unknown>;
  return (
    validName(program.name) &&
    isCalendarDay(program.startDate) &&
    isCalendarDay(program.endDate) &&
    program.startDate <= program.endDate &&
    typeof program.openingTime === 'string' &&
    typeof program.closingTime === 'string' &&
    isValidOpeningTime(program.openingTime) &&
    isValidOpeningTime(program.closingTime) &&
    program.openingTime < program.closingTime &&
    (program.kind === undefined ||
      program.kind === 'holiday' ||
      (program.kind === 'weekend' && validWeekdays(program.weekdays)))
  );
}

/** Reads the calendar fields of settings/opening, skipping malformed entries. */
export function parseSchoolCalendar(
  data: Record<string, unknown> | undefined,
): SchoolCalendar {
  const closures: Record<string, string> = {};
  const holidayPrograms: Record<string, HolidayProgram> = {};
  const rawClosures = data?.closures;
  if (rawClosures && typeof rawClosures === 'object')
    for (const [day, name] of Object.entries(rawClosures))
      if (isCalendarDay(day) && validName(name)) closures[day] = name;
  const rawPrograms = data?.holidayPrograms;
  if (rawPrograms && typeof rawPrograms === 'object')
    for (const [id, program] of Object.entries(rawPrograms))
      if (validHolidayProgram(program))
        holidayPrograms[id] = {
          name: program.name,
          startDate: program.startDate,
          endDate: program.endDate,
          openingTime: program.openingTime,
          closingTime: program.closingTime,
          ...(program.kind === 'weekend' && {
            kind: 'weekend' as const,
            weekdays: [...(program.weekdays ?? [])],
          }),
        };
  const customHolidays: Record<string, string> = {};
  const rawHolidays = data?.customHolidays;
  if (rawHolidays && typeof rawHolidays === 'object')
    for (const [monthDay, name] of Object.entries(rawHolidays))
      if (isHolidayMonthDay(monthDay) && validName(name))
        customHolidays[monthDay] = name;
  const closureHours: Record<string, ClosureHours> = {};
  const rawHours = data?.closureHours;
  if (rawHours && typeof rawHours === 'object')
    for (const [day, hours] of Object.entries(rawHours))
      if (day in closures && validClosureHours(hours))
        closureHours[day] = {
          source: hours.source,
          openingTime: hours.openingTime,
          closingTime: hours.closingTime,
          ...(hours.programId !== undefined && { programId: hours.programId }),
        };
  return {
    closures,
    holidayPrograms,
    ...(Object.keys(customHolidays).length > 0 && { customHolidays }),
    ...(Object.keys(closureHours).length > 0 && { closureHours }),
  };
}

export function validClosureHours(value: unknown): value is ClosureHours {
  if (!value || typeof value !== 'object') return false;
  const hours = value as Record<string, unknown>;
  return (
    (hours.source === 'regular' ||
      hours.source === 'custom' ||
      (hours.source === 'weekend' && typeof hours.programId === 'string')) &&
    (hours.source === 'weekend' || hours.programId === undefined) &&
    typeof hours.openingTime === 'string' &&
    typeof hours.closingTime === 'string' &&
    isValidOpeningTime(hours.openingTime) &&
    isValidOpeningTime(hours.closingTime) &&
    hours.openingTime < hours.closingTime
  );
}

/** The weekend program whose hours a closure day borrows: the one around it,
 * else the next to start, else the latest. */
export function weekendProgramFor(
  programs: Record<string, HolidayProgram>,
  day: string,
) {
  const weekend = Object.entries(programs)
    .filter(([, program]) => programKind(program) === 'weekend')
    .sort(([, a], [, b]) => a.startDate.localeCompare(b.startDate));
  return (
    weekend.find(
      ([, program]) => program.startDate <= day && day <= program.endDate,
    ) ??
    weekend.find(([, program]) => program.startDate > day) ??
    weekend.at(-1)
  );
}

/**
 * Keeps closure-day hours in step with their sources: drops days that are no
 * longer closures, refreshes regular and weekend copies, and keeps the last
 * copied hours as custom hours when their weekend program is gone.
 */
export function syncClosureHours(
  calendar: SchoolCalendar,
  regular: { openingTime: string; closingTime: string },
): Record<string, ClosureHours> {
  const next: Record<string, ClosureHours> = {};
  for (const [day, hours] of Object.entries(calendar.closureHours ?? {})) {
    if (!(day in calendar.closures)) continue;
    if (hours.source === 'regular')
      next[day] = {
        source: 'regular',
        openingTime: regular.openingTime,
        closingTime: regular.closingTime,
      };
    else if (hours.source === 'weekend') {
      const program = hours.programId
        ? calendar.holidayPrograms[hours.programId]
        : undefined;
      next[day] =
        program && programKind(program) === 'weekend'
          ? {
              source: 'weekend',
              programId: hours.programId,
              openingTime: program.openingTime,
              closingTime: program.closingTime,
            }
          : {
              source: 'custom',
              openingTime: hours.openingTime,
              closingTime: hours.closingTime,
            };
    } else next[day] = { ...hours };
  }
  return next;
}

/** A stable text form of a calendar, to tell whether anything changed. */
export function calendarKey(calendar: SchoolCalendar) {
  const sorted = <T>(record: Record<string, T>) =>
    Object.entries(record).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([
    sorted(calendar.closures),
    sorted(calendar.customHolidays ?? {}),
    sorted(calendar.closureHours ?? {}).map(([day, hours]) => [
      day,
      hours.source,
      hours.openingTime,
      hours.closingTime,
      hours.programId ?? '',
    ]),
    sorted(calendar.holidayPrograms).map(([id, program]) => [
      id,
      program.name,
      program.startDate,
      program.endDate,
      program.openingTime,
      program.closingTime,
      programKind(program),
      [...(program.weekdays ?? [])].sort(),
    ]),
  ]);
}

export function daysBetween(startDate: string, endDate: string) {
  const days: string[] = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  while (days.length <= maxHolidayDays) {
    const day = cursor.toISOString().slice(0, 10);
    if (day > endDate) break;
    days.push(day);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/** Adds all dates in an inclusive closure range, within the existing limit. */
export function addClosureRange(
  closures: Record<string, string>,
  startDate: string,
  endDate: string,
  name: string,
): Record<string, string> | 'invalid' | 'too-many-closures' {
  const value = name.trim();
  if (
    !validName(value) ||
    !isCalendarDay(startDate) ||
    !isCalendarDay(endDate) ||
    startDate > endDate
  )
    return 'invalid';

  const next = { ...closures };
  for (const day of daysBetween(startDate, endDate)) next[day] = value;
  return Object.keys(next).length > maxClosures ? 'too-many-closures' : next;
}

export type ClosureRange = { startDate: string; endDate: string; name: string };

/** Group like-named days, keeping read-only history separate from editable days. */
export function closureRanges(
  closures: Record<string, string>,
  firstEditableDay?: string,
) {
  const ranges: ClosureRange[] = [];
  for (const [day, name] of Object.entries(closures).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const last = ranges.at(-1);
    if (
      last &&
      last.name === name &&
      day !== firstEditableDay &&
      Date.parse(day) - Date.parse(last.endDate) === 86_400_000
    )
      last.endDate = day;
    else ranges.push({ startDate: day, endDate: day, name });
  }
  return ranges;
}

/** An absent entry means closed. A mixed range has no single choice to prefill. */
export function sharedClosureHours(
  days: string[],
  hours: Record<string, ClosureHours>,
) {
  const first = hours[days[0]];
  for (const day of days) {
    const current = hours[day];
    if (
      current?.source !== first?.source ||
      current?.programId !== first?.programId ||
      current?.openingTime !== first?.openingTime ||
      current?.closingTime !== first?.closingTime
    )
      return 'mixed';
  }
  return first;
}

/** The dates a program runs: every day, or the chosen weekdays only. */
export function programDays(program: HolidayProgram) {
  const days = daysBetween(program.startDate, program.endDate);
  if (programKind(program) !== 'weekend') return days;
  const weekdays = new Set(program.weekdays ?? []);
  return days.filter((day) =>
    weekdays.has(new Date(`${day}T00:00:00Z`).getUTCDay()),
  );
}

// Holiday programs come last so they take a day over a weekend program.
function byPriority(programs: Record<string, HolidayProgram>) {
  return Object.entries(programs).sort(
    ([, a], [, b]) =>
      Number(programKind(a) === 'holiday') -
      Number(programKind(b) === 'holiday'),
  );
}

/**
 * Each program day mapped to its program, as the rules read it. On a day
 * covered by both, the holiday program runs instead of the weekend program.
 */
export function holidayDays(programs: Record<string, HolidayProgram>) {
  const days: Record<string, string> = {};
  for (const [id, program] of byPriority(programs))
    for (const day of programDays(program)) days[day] = id;
  return days;
}

export type CalendarProblem =
  | 'closure-name'
  | 'too-many-closures'
  | 'custom-holiday-invalid'
  | 'too-many-custom-holidays'
  | 'program-invalid'
  | 'program-overlap'
  | 'too-many-programs'
  | 'too-many-days'
  | 'closure-hours-invalid';

/** Why the calendar cannot be saved, or undefined when it can. */
export function calendarProblem(
  calendar: SchoolCalendar,
): CalendarProblem | undefined {
  const closures = Object.entries(calendar.closures);
  if (closures.length > maxClosures) return 'too-many-closures';
  if (closures.some(([day, name]) => !isCalendarDay(day) || !validName(name)))
    return 'closure-name';
  const customHolidays = Object.entries(calendar.customHolidays ?? {});
  if (customHolidays.length > maxCustomHolidays)
    return 'too-many-custom-holidays';
  if (
    customHolidays.some(
      ([day, name]) => !isHolidayMonthDay(day) || !validName(name),
    )
  )
    return 'custom-holiday-invalid';
  if (
    // A weekend program that is gone is fine: saving keeps its hours as
    // custom hours (syncClosureHours).
    Object.entries(calendar.closureHours ?? {}).some(
      ([day, hours]) =>
        !(day in calendar.closures) || !validClosureHours(hours),
    )
  )
    return 'closure-hours-invalid';
  const programs = Object.values(calendar.holidayPrograms);
  if (programs.length > maxHolidayPrograms) return 'too-many-programs';
  if (programs.some((program) => !validHolidayProgram(program)))
    return 'program-invalid';
  // Two programs of the same kind never share a day; a holiday program may
  // cover a weekend program's days and then runs instead.
  for (const kind of ['holiday', 'weekend'] as const) {
    const seen = new Set<string>();
    for (const program of programs)
      if (programKind(program) === kind)
        for (const day of programDays(program)) {
          if (seen.has(day)) return 'program-overlap';
          seen.add(day);
        }
  }
  if (
    Object.keys(holidayDays(calendar.holidayPrograms)).length > maxHolidayDays
  )
    return 'too-many-days';
  return undefined;
}

/** What runs on a day: closed, a holiday program, or the regular program. */
export type DaySchedule =
  | { kind: 'closed'; name: string }
  | {
      kind: 'holiday';
      programId: string;
      program: HolidayProgram;
      programKind: ProgramKind;
    }
  | { kind: 'regular' };

export function scheduleOn(
  calendar: SchoolCalendar | undefined,
  day: string,
): DaySchedule {
  const closure = calendar?.closures[day];
  if (closure) return { kind: 'closed', name: closure };
  const programId = holidayDays(calendar?.holidayPrograms ?? {})[day];
  const program = programId ? calendar?.holidayPrograms[programId] : undefined;
  if (programId && program)
    return {
      kind: 'holiday',
      programId,
      program,
      programKind: programKind(program),
    };
  return { kind: 'regular' };
}

/**
 * The hours that apply on a day: a holiday program's hours inside its dates,
 * otherwise the regular hours. A closure day carries `closed`; it keeps the
 * regular hours unless it was set to open with its own hours.
 */
export function hoursOnDay(
  hours: SchoolHours | undefined,
  day: string,
): SchoolHours | undefined {
  if (!hours) return undefined;
  const schedule = scheduleOn(hours.calendar, day);
  if (schedule.kind === 'closed') {
    const open = hours.calendar?.closureHours?.[day];
    return {
      ...hours,
      ...(open && {
        openingTime: open.openingTime,
        closingTime: open.closingTime,
      }),
      closed: schedule.name,
    };
  }
  if (schedule.kind === 'holiday')
    return {
      ...hours,
      openingTime: schedule.program.openingTime,
      closingTime: schedule.program.closingTime,
      programName: schedule.program.name,
      programKind: schedule.programKind,
    };
  return hours;
}

function nthWeekday(year: number, month: number, weekday: number, n: number) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return Date.UTC(year, month - 1, 1 + offset + (n - 1) * 7);
}

function lastWeekday(year: number, month: number, weekday: number) {
  const last = new Date(Date.UTC(year, month, 0));
  const offset = (last.getUTCDay() - weekday + 7) % 7;
  return Date.UTC(year, month - 1, last.getUTCDate() - offset);
}

const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10);
const fixed = (year: number, month: number, day: number) =>
  isoDay(Date.UTC(year, month - 1, day));

/** Common U.S. school holidays for a year, offered as closure presets. */
export function commonHolidays(year: number) {
  const thanksgiving = nthWeekday(year, 11, 4, 4);
  return [
    { day: fixed(year, 1, 1), name: ['New Year’s Day', '元旦'] },
    {
      day: isoDay(nthWeekday(year, 1, 1, 3)),
      name: ['Martin Luther King Jr. Day', '马丁·路德·金纪念日'],
    },
    {
      day: isoDay(nthWeekday(year, 2, 1, 3)),
      name: ['Presidents’ Day', '总统日'],
    },
    {
      day: isoDay(lastWeekday(year, 5, 1)),
      name: ['Memorial Day', '阵亡将士纪念日'],
    },
    { day: fixed(year, 6, 19), name: ['Juneteenth', '六月节'] },
    { day: fixed(year, 7, 4), name: ['Independence Day', '独立日'] },
    { day: isoDay(nthWeekday(year, 9, 1, 1)), name: ['Labor Day', '劳动节'] },
    { day: fixed(year, 11, 11), name: ['Veterans Day', '退伍军人节'] },
    { day: isoDay(thanksgiving), name: ['Thanksgiving', '感恩节'] },
    {
      day: isoDay(thanksgiving + 86_400_000),
      name: ['Day after Thanksgiving', '感恩节次日'],
    },
    { day: fixed(year, 12, 24), name: ['Christmas Eve', '平安夜'] },
    { day: fixed(year, 12, 25), name: ['Christmas Day', '圣诞节'] },
    { day: fixed(year, 12, 31), name: ['New Year’s Eve', '新年前夜'] },
  ] as const;
}

export function holidayOptions(
  year: number,
  customHolidays: Record<string, string> = {},
) {
  const options = new Map<
    string,
    { day: string; name: readonly [string, string]; customDate?: string }
  >();
  for (const holiday of commonHolidays(year)) options.set(holiday.day, holiday);
  for (const [customDate, name] of Object.entries(customHolidays)) {
    const day = `${year}-${customDate}`;
    options.set(day, { day, name: [name, name], customDate });
  }
  return [...options.values()].sort((a, b) => a.day.localeCompare(b.day));
}
