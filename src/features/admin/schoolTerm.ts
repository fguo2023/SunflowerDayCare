import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  where,
  writeBatch,
  type DocumentReference,
  type Transaction,
} from 'firebase/firestore';
import { writeManagementActivity } from './managementActivity';
import {
  calendarProblem,
  holidayDays,
  parseSchoolCalendar,
  programKind,
} from './schoolCalendar';
import { schoolStartDay, yearBefore } from './schoolStart';

/**
 * A term (owner's decisions, 2026-12-24): one opening day and one end day.
 * From 15 days before the end day the administrator is reminded to export
 * the attendance as a PDF, delete the daily records dated before today and
 * set a new opening and end day. Once the opening day has passed, the
 * records dated before it can be deleted too. Students, accounts, parent links, teachers and settings stay.
 *
 * The term runs from its opening day to its end day (owner's decision,
 * 2026-12-24, e.g. 2026-12-28 to 2027-12-28). The closure settings show
 * that span, and the weekend program runs over it.
 */
export type SchoolTermState = {
  /** The term's opening day, YYYY-MM-DD. */
  termStart?: string;
  /** The term's last day, YYYY-MM-DD. */
  termEnd?: string;
  /** First day of use, from startedOn or the creation day. */
  startDay?: string;
  /** Dated records before this day are being or have been deleted. */
  resetBefore?: string;
  resetCompletedBefore?: string;
};

export type Period = { startDate: string; endDate: string };

/** How far ahead an opening day can be set. */
export const termStartMaxDays = 400;
/** How long a term can run, from its opening day to its end day. */
export const termMaxDays = 400;
/** Archived attendance stays readable this long; exports start no earlier. */
const readableDays = 790;

export function shiftDay(day: string, days: number) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days))
    .toISOString()
    .slice(0, 10);
}

const dayPattern = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const validDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  dayPattern.test(value) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

/**
 * An opening day can be set from a year ago to 400 days ahead, not before
 * an earlier clearing; the end day comes after it, not before today and at
 * most 400 days after the opening day.
 */
export function termProblem(
  start: string,
  end: string,
  today: string,
  resetBefore?: string,
) {
  if (!validDay(start) || !validDay(end)) return 'invalid';
  if (start < yearBefore(today) || start > shiftDay(today, termStartMaxDays))
    return 'range';
  if (resetBefore && start < resetBefore) return 'range';
  if (end <= start || end < today || end > shiftDay(start, termMaxDays))
    return 'end';
  return undefined;
}

/** The suggested end day: the same date a year later. */
export function yearAfter(day: string) {
  const year = Number(day.slice(0, 4)) + 1;
  const monthDay = day.slice(5);
  return monthDay === '02-29' ? `${year}-02-28` : `${year}-${monthDay}`;
}

/**
 * The days the attendance reports export: the running term, or while the
 * next one is still ahead, the days before it since the last clearing.
 */
export function reportTerm(state: SchoolTermState, today: string) {
  const status = schoolTermStatus(state, today);
  // While the opening day is ahead, the months before it.
  return status.kind === 'upcoming'
    ? {
        startDate: exportFrom(state, today, status.termStart),
        endDate: shiftDay(status.termStart, -1),
      }
    : termSpan(state);
}

/** The term, once both its days are set. */
export function termSpan(state: SchoolTermState) {
  return state.termStart && state.termEnd
    ? { startDate: state.termStart, endDate: state.termEnd }
    : undefined;
}

/** Months of a period, YYYY-MM, in order. */
export function periodMonths({ startDate, endDate }: Period) {
  const months: string[] = [];
  const cursor = new Date(`${startDate.slice(0, 7)}-01T00:00:00Z`);
  while (cursor.toISOString().slice(0, 7) <= endDate.slice(0, 7)) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

export type SchoolTermStatus =
  /**
   * The opening day is ahead: export, update students and parents. The data
   * before today can already be cleared (clearBefore), unless it was today.
   */
  | {
      kind: 'upcoming';
      termStart: string;
      termEnd?: string;
      daysLeft: number;
      /** Undefined when nothing was recorded before today. */
      period?: Period;
      clearBefore?: string;
    }
  /**
   * The term is running: the data before today can be exported and cleared
   * at any time (owner, 2026-12-26), with the days to the end day shown.
   */
  | {
      kind: 'clear';
      termStart: string;
      termEnd?: string;
      period?: Period;
      clearBefore?: string;
    }
  /** A deletion was started and not finished. */
  | { kind: 'resetting'; resetBefore: string }
  /**
   * The running term ends within 15 days, or has ended: export and keep its
   * data, clear the history before today, then set the new opening and end
   * days (owner, 2026-12-24).
   */
  | {
      kind: 'ending';
      termStart: string;
      termEnd: string;
      daysLeft: number;
      period: Period;
      /** Undefined once today's clearing is done. */
      clearBefore?: string;
    }
  | { kind: 'none' };

/**
 * Where an export starts: since the last clearing or first use, as far back
 * as it can still be read.
 */
function exportFrom(state: SchoolTermState, today: string, termStart: string) {
  return [
    state.resetCompletedBefore ?? state.startDay ?? yearBefore(termStart),
    shiftDay(today, -readableDays),
  ].sort()[1];
}

export function schoolTermStatus(
  state: SchoolTermState,
  today: string,
): SchoolTermStatus {
  if (state.resetBefore && state.resetCompletedBefore !== state.resetBefore)
    return { kind: 'resetting', resetBefore: state.resetBefore };
  const { termStart, termEnd } = state;
  if (!termStart) return { kind: 'none' };
  const from = exportFrom(state, today, termStart);
  if (termEnding(state, today)) {
    const cutoff = clearingCutoff(state, today);
    return {
      kind: 'ending',
      termStart,
      termEnd: termEnd!,
      daysLeft: daysBetweenDays(today, termEnd!),
      period: { startDate: from, endDate: termEnd! },
      ...(cutoff && { clearBefore: cutoff }),
    };
  }
  // The data before today, which a clearing now deletes.
  const yesterday = shiftDay(today, -1);
  const period =
    from <= yesterday ? { startDate: from, endDate: yesterday } : undefined;
  const cutoff = clearingCutoff(state, today);
  const common = {
    termStart,
    ...(termEnd && { termEnd }),
    ...(period && { period }),
    ...(cutoff && { clearBefore: cutoff }),
  };
  if (today < termStart)
    return {
      kind: 'upcoming',
      ...common,
      daysLeft: daysBetweenDays(today, termStart),
    };
  return { kind: 'clear', ...common };
}

/** Reminders start this many days before the term ends or opens. */
export const termEndingDays = 15;

function daysBetweenDays(from: string, to: string) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
}

/** A running term that ends within 15 days, or has ended. */
function termEnding(state: SchoolTermState, today: string) {
  return (
    state.termStart !== undefined &&
    state.termEnd !== undefined &&
    state.termStart <= today &&
    today >= shiftDay(state.termEnd, -termEndingDays)
  );
}

/**
 * Whether the administrator is reminded (owner's decision, 2026-12-24): from
 * 15 days before the term ends until a new term is set, and while a
 * clearing is unfinished.
 */
export function termReminderDue(status: SchoolTermStatus) {
  return status.kind === 'ending' || status.kind === 'resetting';
}

/**
 * The day before which a clearing now deletes, as the rules require: today,
 * whenever a term is set (owner, 2026-12-26: the clear button is always
 * there; before clearing the administrator sees how many days are left in
 * the term). Undefined when the data before today is already cleared.
 */
export function clearingCutoff(state: SchoolTermState, today: string) {
  if (!state.termStart) return undefined;
  return today > (state.resetBefore ?? '') ? today : undefined;
}

/** Days from today to the term's end day; negative once it has passed. */
export function daysToTermEnd(termEnd: string, today: string) {
  return daysBetweenDays(today, termEnd);
}

export function parseSchoolTermState(
  data: Record<string, unknown> | undefined,
): SchoolTermState {
  const startDay = schoolStartDay(data);
  const fields = [
    'termStart',
    'termEnd',
    'resetBefore',
    'resetCompletedBefore',
  ] as const;
  return {
    ...(startDay && { startDay }),
    ...Object.fromEntries(
      fields.flatMap((field) =>
        validDay(data?.[field]) ? [[field, data[field]]] : [],
      ),
    ),
  };
}

/** Watches the term settings; only server-confirmed values. */
export function watchSchoolTerm(
  school: DocumentReference,
  onState: (state: SchoolTermState) => void,
  onError: () => void,
) {
  return onSnapshot(
    school,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      onState(parseSchoolTermState(snapshot.data()));
    },
    onError,
  );
}

/**
 * Saves the current term's opening and end days. The weekend program follows
 * the current term, so its dates are set to the same span in the same write.
 */
export async function saveTerm(
  school: DocumentReference,
  adminUid: string,
  termStart: string,
  termEnd: string,
  today: string,
) {
  const opening = doc(school, 'settings', 'opening');
  await runTransaction(school.firestore, async (transaction) => {
    const state = parseSchoolTermState((await transaction.get(school)).data());
    const hours = (await transaction.get(opening)).data();
    if (termProblem(termStart, termEnd, today, state.resetBefore))
      throw new Error('Invalid term.');
    if (state.termStart === termStart && state.termEnd === termEnd) return;
    transaction.update(school, { termStart, termEnd });
    moveWeekendProgram(transaction, opening, hours, termStart, termEnd);
    writeManagementActivity(transaction, school, adminUid, {
      kind: 'term-start-saved',
      subjectId: 'school',
      name: termStart,
      previousName: state.termStart ?? '',
      relatedName: termEnd,
    });
  });
}

/** Sets every weekend program's dates to the term. */
function moveWeekendProgram(
  transaction: Transaction,
  opening: DocumentReference,
  hours: Record<string, unknown> | undefined,
  termStart: string,
  termEnd: string,
) {
  const calendar = parseSchoolCalendar(hours);
  const weekend = Object.entries(calendar.holidayPrograms).filter(
    ([, program]) =>
      programKind(program) === 'weekend' &&
      (program.startDate !== termStart || program.endDate !== termEnd),
  );
  if (hours && weekend.length > 0) {
    const holidayPrograms = { ...calendar.holidayPrograms };
    for (const [id, program] of weekend)
      holidayPrograms[id] = {
        ...program,
        startDate: termStart,
        endDate: termEnd,
      };
    if (calendarProblem({ ...calendar, holidayPrograms }))
      throw new Error('The weekend program does not fit the term.');
    transaction.update(opening, {
      holidayPrograms,
      holidayDays: holidayDays(holidayPrograms),
    });
  }
}

const dayCollections = [
  ['attendanceDays', 'records'],
  ['displayAttendanceDays', 'records'],
  ['displayClockOutDays', 'records'],
  ['pickupEstimateDays', 'records'],
  ['pickupEstimateDays', 'owners'],
  ['managementActivityDays', 'events'],
  ['attendanceArchives', 'records'],
  ['attendanceArchives', 'corrections'],
  ['attendanceArchives', 'scheduledRecords'],
] as const;

export type ClearProgress =
  | { phase: 'scanning'; checked: number; total: number }
  | { phase: 'deleting'; deleted: number; total: number };

async function inPool<T>(
  items: T[],
  size: number,
  run: (item: T) => Promise<void>,
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await run(items[next++]);
    }),
  );
}

/**
 * The administrator deletes the daily records dated before the clearing
 * cutoff (the opening day, or today before it comes): marks the cutoff as
 * resetBefore (with an activity entry), then deletes. Runs again from where it stopped if interrupted (for example
 * by the daily free-plan write limit).
 */
export async function clearBeforeTerm(
  school: DocumentReference,
  adminUid: string,
  today: string,
  onProgress: (progress: ClearProgress) => void = () => {},
) {
  const db = school.firestore;
  const { resetBefore, previous } = await runTransaction(
    db,
    async (transaction) => {
      const state = parseSchoolTermState(
        (await transaction.get(school)).data(),
      );
      const target =
        state.resetBefore && state.resetCompletedBefore !== state.resetBefore
          ? state.resetBefore
          : clearingCutoff(state, today);
      if (!target) throw new Error('Nothing to clear.');
      if (target !== state.resetBefore) {
        transaction.update(school, { resetBefore: target });
        writeManagementActivity(transaction, school, adminUid, {
          kind: 'term-data-cleared',
          subjectId: 'school',
          name: target,
          previousName: state.resetBefore ?? '',
        });
      }
      return { resetBefore: target, previous: state.resetCompletedBefore };
    },
  );

  // Days from the end of the last clearing, or about two years back.
  const first = previous ?? shiftDay(resetBefore, -(readableDays + 10));
  const lists: string[][] = [];
  const parents: DocumentReference[] = [];
  for (let day = first; day < resetBefore; day = shiftDay(day, 1)) {
    parents.push(doc(school, 'attendanceDays', day));
    parents.push(doc(school, 'attendanceArchives', day));
    for (const [parent, child] of dayCollections)
      lists.push([parent, day, child]);
  }
  const found = new Map<string, DocumentReference>();
  const add = (refs: DocumentReference[]) =>
    refs.forEach((ref) => found.set(ref.path, ref));
  const total = lists.length + parents.length + 4;
  let checked = 0;
  const tick = () => {
    checked += 1;
    if (checked % 50 === 0 || checked === total)
      onProgress({ phase: 'scanning', checked, total });
  };
  onProgress({ phase: 'scanning', checked, total });
  await inPool(lists, 20, async (path) => {
    const snapshot = await getDocsFromServer(
      collection(db, school.path, ...path),
    );
    add(snapshot.docs.map(({ ref }) => ref));
    tick();
  });
  await inPool(parents, 20, async (ref) => {
    if ((await getDocFromServer(ref)).exists()) add([ref]);
    tick();
  });
  for (const name of ['studentLeaves', 'displayLeaves', 'leaveRequests']) {
    const snapshot = await getDocsFromServer(
      query(collection(school, name), where('endDate', '<', resetBefore)),
    );
    add(snapshot.docs.map(({ ref }) => ref));
    tick();
  }
  const listed = await getDocsFromServer(
    query(
      collection(school, 'programEnrollments'),
      where('day', '<', resetBefore),
    ),
  );
  add(listed.docs.map(({ ref }) => ref));
  tick();

  // Records before their parent day, so an interrupted run finds them again.
  const refs = [...found.values()].sort(
    (a, b) => b.path.split('/').length - a.path.split('/').length,
  );
  let deleted = 0;
  onProgress({ phase: 'deleting', deleted, total: refs.length });
  for (let index = 0; index < refs.length; index += 200) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(index, index + 200)) batch.delete(ref);
    await batch.commit();
    deleted += Math.min(200, refs.length - index);
    onProgress({ phase: 'deleting', deleted, total: refs.length });
  }
  await runTransaction(db, async (transaction) => {
    const data = (await transaction.get(school)).data();
    if (data?.resetBefore === resetBefore)
      transaction.update(school, { resetCompletedBefore: resetBefore });
  });
  return refs.length;
}
