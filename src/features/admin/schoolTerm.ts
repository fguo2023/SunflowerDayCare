import {
  collection,
  deleteField,
  doc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  where,
  writeBatch,
  type DocumentData,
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
import { monthsAfter, schoolStartDay, yearBefore } from './schoolStart';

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
  /**
   * Records from this day to resetCompletedBefore were written back from a
   * term archive (owner, 2026-12-26); the next clearing deletes them again.
   */
  restoredFrom?: string;
};

export type Period = { startDate: string; endDate: string };

/** How far ahead an opening day can be set. */
export const termStartMaxDays = 400;
/**
 * How long a term can run (owner, 2026-12-26): its end day is at most the
 * same date 18 months after its opening day.
 */
export const termMaxMonths = 18;
export const latestTermEnd = (start: string) =>
  monthsAfter(start, termMaxMonths);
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
 * most 18 months after the opening day.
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
  if (end <= start || end < today || end > latestTermEnd(start)) return 'end';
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
    state.restoredFrom ??
      state.resetCompletedBefore ??
      state.startDay ??
      yearBefore(termStart),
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
    'restoredFrom',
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
  ['pickupReadyDays', 'records'],
  ['dropoffEstimateDays', 'records'],
  ['dropoffEstimateDays', 'times'],
  ['dropoffEstimateDays', 'owners'],
  ['pickupMessageDays', 'owners'],
  ['pickupMessageDays', 'records'],
  ['dropoffEstimateDays', 'replies'],
  ['pickupMessageDays', 'replies'],
  ['dropoffEstimateDays', 'seen'],
  ['pickupMessageDays', 'seen'],
  ['managementActivityDays', 'events'],
  ['attendanceArchives', 'records'],
  ['attendanceArchives', 'corrections'],
  ['attendanceArchives', 'scheduledRecords'],
  // Make-ups were left behind by earlier clearings (fixed 2026-12-26).
  ['attendanceArchives', 'makeups'],
] as const;

/** The day collections a clearing deletes and a restore writes back. */
export const termDayCollections = dayCollections;
/** Collections of dated entries (by endDate, or day for day lists). */
export const termRangeCollections = [
  'studentLeaves',
  'displayLeaves',
  'leaveRequests',
] as const;

export type TermDocument = { ref: DocumentReference; data: DocumentData };

/**
 * Every dated document before `before`, from `first` on: what a clearing
 * deletes, read from the server with its data so an export can archive it.
 */
export async function scanTermDocuments(
  school: DocumentReference,
  first: string,
  before: string,
  onProgress: (checked: number, total: number) => void = () => {},
) {
  const db = school.firestore;
  const lists: string[][] = [];
  const parents: DocumentReference[] = [];
  for (let day = first; day < before; day = shiftDay(day, 1)) {
    parents.push(doc(school, 'attendanceDays', day));
    parents.push(doc(school, 'attendanceArchives', day));
    parents.push(doc(school, 'displayAttendanceDays', day));
    for (const [parent, child] of dayCollections)
      lists.push([parent, day, child]);
  }
  const found = new Map<string, TermDocument>();
  const add = (snapshots: { ref: DocumentReference; data(): unknown }[]) =>
    snapshots.forEach((snapshot) =>
      found.set(snapshot.ref.path, {
        ref: snapshot.ref,
        data: snapshot.data() as DocumentData,
      }),
    );
  const total = lists.length + parents.length + 4;
  let checked = 0;
  const tick = () => {
    checked += 1;
    if (checked % 50 === 0 || checked === total) onProgress(checked, total);
  };
  onProgress(checked, total);
  await inPool(lists, 20, async (path) => {
    add((await getDocsFromServer(collection(db, school.path, ...path))).docs);
    tick();
  });
  await inPool(parents, 20, async (ref) => {
    const snapshot = await getDocFromServer(ref);
    if (snapshot.exists()) add([snapshot]);
    tick();
  });
  for (const name of termRangeCollections) {
    const snapshot = await getDocsFromServer(
      query(collection(school, name), where('endDate', '<', before)),
    );
    add(snapshot.docs);
    tick();
  }
  const listed = await getDocsFromServer(
    query(collection(school, 'programEnrollments'), where('day', '<', before)),
  );
  add(listed.docs);
  tick();
  return [...found.values()];
}

/** Where a clearing or an export of the data before `before` starts. */
export function termScanStart(previous: string | undefined, before: string) {
  // Days from the end of the last clearing, or about two years back.
  return previous ?? shiftDay(before, -(readableDays + 10));
}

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
 * cutoff (today; owner, 2026-12-26): marks the cutoff as resetBefore (with
 * an activity entry), then finds every record before it. The page offers
 * those records as a restorable archive file before deleteTermDocuments
 * removes them. Runs again from where it stopped if interrupted (for
 * example by the daily free-plan write limit).
 */
export async function prepareTermClearing(
  school: DocumentReference,
  adminUid: string,
  today: string,
  onProgress: (progress: ClearProgress) => void = () => {},
) {
  const db = school.firestore;
  const { resetBefore, first } = await runTransaction(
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
      // Restored records come before the last clearing's day.
      return {
        resetBefore: target,
        first: state.restoredFrom ?? state.resetCompletedBefore,
      };
    },
  );
  const documents = await scanTermDocuments(
    school,
    termScanStart(first, resetBefore),
    resetBefore,
    (checked, total) => onProgress({ phase: 'scanning', checked, total }),
  );
  return { resetBefore, documents };
}

/** Deletes the records prepareTermClearing found, then marks it done. */
export async function deleteTermDocuments(
  school: DocumentReference,
  resetBefore: string,
  documents: readonly TermDocument[],
  onProgress: (progress: ClearProgress) => void = () => {},
) {
  const db = school.firestore;
  // Records before their parent day, so an interrupted run finds them again.
  const refs = documents
    .map(({ ref }) => ref)
    .sort((a, b) => b.path.split('/').length - a.path.split('/').length);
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
      transaction.update(school, {
        resetCompletedBefore: resetBefore,
        // The restored records were before resetBefore: deleted again.
        ...(data.restoredFrom !== undefined && { restoredFrom: deleteField() }),
      });
  });
  return refs.length;
}

/** Clears without stopping to offer the archive (tests and scripts). */
export async function clearBeforeTerm(
  school: DocumentReference,
  adminUid: string,
  today: string,
  onProgress: (progress: ClearProgress) => void = () => {},
) {
  const { resetBefore, documents } = await prepareTermClearing(
    school,
    adminUid,
    today,
    onProgress,
  );
  return deleteTermDocuments(school, resetBefore, documents, onProgress);
}

export type RestoreProgress =
  | { phase: 'checking'; checked: number; total: number }
  | { phase: 'writing'; written: number; total: number };

/** Why an archive's records cannot be written back now. */
export function restoreProblem(
  state: SchoolTermState,
  archive: { clearedBefore: string; firstDay: string },
  today: string,
) {
  if (state.resetBefore !== state.resetCompletedBefore) return 'clearing';
  if (!state.resetCompletedBefore) return 'not-cleared';
  if (archive.clearedBefore > state.resetCompletedBefore) return 'not-cleared';
  if (archive.firstDay < shiftDay(today, -readableDays)) return 'too-old';
  return undefined;
}

/**
 * Writes an archive's records back (owner, 2026-12-26): only to days the
 * school has cleared, never over a record that is there. First marks the
 * earliest day as restoredFrom (with an activity entry), so the rules allow
 * the writes and the next clearing deletes them again. Writes in batches;
 * running it again skips what was written, for example after the daily
 * free-plan write limit.
 */
export async function restoreTermDocuments(
  school: DocumentReference,
  adminUid: string,
  today: string,
  archive: {
    clearedBefore: string;
    documents: readonly { path: string; day: string; data: DocumentData }[];
  },
  onProgress: (progress: RestoreProgress) => void = () => {},
) {
  const db = school.firestore;
  if (archive.documents.length === 0) return 0;
  const firstDay = archive.documents
    .map(({ day }) => day)
    .reduce((a, b) => (a < b ? a : b));
  await runTransaction(db, async (transaction) => {
    const state = parseSchoolTermState((await transaction.get(school)).data());
    const problem = restoreProblem(
      state,
      { clearedBefore: archive.clearedBefore, firstDay },
      today,
    );
    if (problem) throw new Error(`Cannot restore: ${problem}.`);
    if (state.restoredFrom && state.restoredFrom <= firstDay) return;
    transaction.update(school, { restoredFrom: firstDay });
    writeManagementActivity(transaction, school, adminUid, {
      kind: 'term-data-restored',
      subjectId: 'school',
      name: firstDay,
      previousName: state.restoredFrom ?? '',
    });
  });
  // What is there already stays as it is.
  const present = new Set(
    (
      await scanTermDocuments(
        school,
        firstDay,
        archive.clearedBefore,
        (checked, total) => onProgress({ phase: 'checking', checked, total }),
      )
    ).map(({ ref }) => ref.path),
  );
  // Parent days before their records.
  const missing = archive.documents
    .map(({ path, data }) => ({ ref: doc(school, path), data }))
    .filter(({ ref }) => !present.has(ref.path))
    .sort(
      (a, b) => a.ref.path.split('/').length - b.ref.path.split('/').length,
    );
  let written = 0;
  onProgress({ phase: 'writing', written, total: missing.length });
  for (let index = 0; index < missing.length; index += 200) {
    const batch = writeBatch(db);
    for (const { ref, data } of missing.slice(index, index + 200))
      batch.set(ref, data);
    await batch.commit();
    written += Math.min(200, missing.length - index);
    onProgress({ phase: 'writing', written, total: missing.length });
  }
  return missing.length;
}
