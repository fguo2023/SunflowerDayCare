export function isValidOpeningTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

import type { SchoolCalendar } from './schoolCalendar';

export type SchoolHours = {
  openingTime: string;
  closingTime: string;
  /** Closure days and holiday programs, when loaded from the school. */
  calendar?: SchoolCalendar;
  /** Set by hoursOnDay: the day is a closure day with this name. */
  closed?: string;
  /** Set by hoursOnDay: a holiday program with this name runs that day. */
  programName?: string;
  /** Set by hoursOnDay with programName: a weekend or a holiday program. */
  programKind?: 'holiday' | 'weekend';
};

export const schoolTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Los_Angeles',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function validSchoolHours({
  openingTime,
  closingTime,
}: Pick<SchoolHours, 'openingTime' | 'closingTime'>) {
  return (
    isValidOpeningTime(openingTime) &&
    isValidOpeningTime(closingTime) &&
    openingTime < closingTime
  );
}

/** The closing time to show once today's effective schedule has ended. */
export function closedSince(hours: SchoolHours | undefined, at: number) {
  if (
    hours &&
    validSchoolHours(hours) &&
    schoolTime.format(at) >= hours.closingTime
  ) {
    return hours.closingTime;
  }
}

export function isWithinSchoolHours(hours: SchoolHours, at: number) {
  if (hours.closed) return false;
  if (!hours.openingTime || !hours.closingTime) return true;
  if (!validSchoolHours(hours)) return false;
  const time = schoolTime.format(at);
  return time >= hours.openingTime && time < hours.closingTime;
}

export function isSchoolClosingSoon(hours: SchoolHours, at: number) {
  if (!validSchoolHours(hours) || !isWithinSchoolHours(hours, at)) return false;
  for (let minutes = 1; minutes <= 10; minutes++) {
    if (schoolTime.format(at + minutes * 60_000) === hours.closingTime)
      return true;
  }
  return false;
}
