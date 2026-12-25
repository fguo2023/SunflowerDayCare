import { Timestamp } from 'firebase/firestore';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import { isCalendarDay } from './schoolCalendar';

/**
 * The day the school started using the app: `startedOn` (YYYY-MM-DD, set by
 * the operator) or else the day an administrator created it in the app.
 * Undefined when the school has neither.
 */
export function schoolStartDay(data: Record<string, unknown> | undefined) {
  if (!data) return undefined;
  if (typeof data.startedOn === 'string' && isCalendarDay(data.startedOn))
    return data.startedOn;
  return data.createdAt instanceof Timestamp
    ? schoolDayAt(data.createdAt.toMillis())
    : undefined;
}

/** The same date a year earlier; 29 February becomes 28 February. */
export function yearBefore(day: string) {
  const year = Number(day.slice(0, 4)) - 1;
  const monthDay = day.slice(5);
  return monthDay === '02-29' ? `${year}-02-28` : `${year}-${monthDay}`;
}

/** The same date `months` later; the day is clamped to the month's length. */
export function monthsAfter(day: string, months: number) {
  const [year, month, date] = day.split('-').map(Number);
  const index = year * 12 + month - 1 + months;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  const lastDate = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(
    Math.min(date, lastDate),
  ).padStart(2, '0')}`;
}

/**
 * The days the closure settings show (owner's decisions, 2026-12-24): the
 * term, from its opening day to its end day (e.g. 2026-12-28 to
 * 2027-12-28). While the opening day is still ahead, the days from today up
 * to it stay too. Nothing is shown before the school's start day or a
 * finished clearing, and the end is never before today.
 */
export function closureWindow(
  today: string,
  term: { startDate: string; endDate: string },
  startDay?: string,
  clearedBefore?: string,
) {
  const from = [startDay, clearedBefore].reduce<string>(
    (latest, day) => (day && day > latest ? day : latest),
    term.startDate < today ? term.startDate : today,
  );
  return {
    historyStart: from > today ? today : from,
    windowEnd: term.endDate < today ? today : term.endDate,
  };
}
