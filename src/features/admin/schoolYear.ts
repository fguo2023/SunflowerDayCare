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
} from 'firebase/firestore';
import { writeManagementActivity } from './managementActivity';
import { schoolStartDay } from './schoolStart';

/**
 * The school year (owner's decision, 2026-12-24). Each school runs on a
 * yearly cycle, usually starting in August or September. Once a year has
 * ended, the owner exports every student's attendance for it as a PDF, then
 * resets: the daily records of that year are deleted from Firebase. Students,
 * accounts, parent links, teachers and settings stay.
 */
export const defaultSchoolYearStart = '09-01';
/** Days before the end of a year when administrators are reminded. */
export const reminderDays = 30;

export type SchoolYear = { startDate: string; endDate: string };

export type SchoolYearState = {
  /** Month and day the year starts, MM-DD. */
  start: string;
  /** Whether the start was saved, or is the default. */
  startSaved: boolean;
  ownerUid?: string;
  /** First day of use, from startedOn or the creation day. */
  startDay?: string;
  /** Dated records before this day are being or have been deleted. */
  resetBefore?: string;
  resetCompletedBefore?: string;
};

const startPattern = /^(0[1-9]|1[0-2])-(0[1-9]|1[0-9]|2[0-8])$/;

export function validSchoolYearStart(value: unknown): value is string {
  return typeof value === 'string' && startPattern.test(value);
}

function shiftDay(day: string, days: number) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days))
    .toISOString()
    .slice(0, 10);
}

/** The school year containing a day. */
export function schoolYearOf(day: string, start: string): SchoolYear {
  const year = Number(day.slice(0, 4));
  const first = day.slice(5) >= start ? year : year - 1;
  const startDate = `${first}-${start}`;
  return { startDate, endDate: shiftDay(`${first + 1}-${start}`, -1) };
}

/** The school year that ended most recently. */
export function previousSchoolYear(today: string, start: string) {
  return schoolYearOf(
    shiftDay(schoolYearOf(today, start).startDate, -1),
    start,
  );
}

/** Months of a school year, YYYY-MM, in order. */
export function schoolYearMonths({ startDate, endDate }: SchoolYear) {
  const months: string[] = [];
  const cursor = new Date(`${startDate.slice(0, 7)}-01T00:00:00Z`);
  while (cursor.toISOString().slice(0, 7) <= endDate.slice(0, 7)) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

export type SchoolYearStatus =
  /** A finished year still has data: export, then reset. */
  | { kind: 'export'; year: SchoolYear }
  /** A reset was started and not finished. */
  | { kind: 'resetting'; resetBefore: string }
  /** The current year ends soon. */
  | { kind: 'ending'; year: SchoolYear; daysLeft: number }
  | { kind: 'none' };

export function schoolYearStatus(
  state: SchoolYearState,
  today: string,
): SchoolYearStatus {
  if (state.resetBefore && state.resetCompletedBefore !== state.resetBefore)
    return { kind: 'resetting', resetBefore: state.resetBefore };
  const previous = previousSchoolYear(today, state.start);
  const nextStart = shiftDay(previous.endDate, 1);
  const used = !state.startDay || state.startDay <= previous.endDate;
  if (used && (state.resetBefore ?? '') < nextStart)
    return { kind: 'export', year: previous };
  const current = schoolYearOf(today, state.start);
  const daysLeft = Math.round(
    (Date.parse(`${current.endDate}T00:00:00Z`) -
      Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  );
  return daysLeft < reminderDays
    ? { kind: 'ending', year: current, daysLeft }
    : { kind: 'none' };
}

export function parseSchoolYearState(
  data: Record<string, unknown> | undefined,
): SchoolYearState {
  const start = validSchoolYearStart(data?.schoolYearStart)
    ? data.schoolYearStart
    : undefined;
  const text = (value: unknown) =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? value
      : undefined;
  const startDay = schoolStartDay(data);
  const resetBefore = text(data?.resetBefore);
  const resetCompletedBefore = text(data?.resetCompletedBefore);
  return {
    start: start ?? defaultSchoolYearStart,
    startSaved: start !== undefined,
    ...(typeof data?.ownerUid === 'string' && { ownerUid: data.ownerUid }),
    ...(startDay && { startDay }),
    ...(resetBefore && { resetBefore }),
    ...(resetCompletedBefore && { resetCompletedBefore }),
  };
}

/** Watches the school year settings; only server-confirmed values. */
export function watchSchoolYear(
  school: DocumentReference,
  onState: (state: SchoolYearState) => void,
  onError: () => void,
) {
  return onSnapshot(
    school,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      onState(parseSchoolYearState(snapshot.data()));
    },
    onError,
  );
}

/** The owner changes when the school year starts. */
export async function saveSchoolYearStart(
  school: DocumentReference,
  ownerUid: string,
  start: string,
) {
  if (!validSchoolYearStart(start)) throw new Error('Invalid start.');
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(school)).data();
    const previous = validSchoolYearStart(data?.schoolYearStart)
      ? data.schoolYearStart
      : '';
    if (previous === start) return;
    transaction.update(school, { schoolYearStart: start });
    writeManagementActivity(transaction, school, ownerUid, {
      kind: 'school-year-start-saved',
      subjectId: 'school',
      name: start,
      previousName: previous,
    });
  });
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

export type ResetProgress =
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
 * The owner resets a finished school year after exporting it: marks the
 * first day of the next year as resetBefore (with an activity entry), then
 * deletes every dated daily record before it. Runs again from where it
 * stopped if interrupted (for example by the daily free-plan write limit).
 */
export async function resetSchoolYear(
  school: DocumentReference,
  ownerUid: string,
  resetBefore: string,
  onProgress: (progress: ResetProgress) => void = () => {},
) {
  const db = school.firestore;
  const previousReset = await runTransaction(db, async (transaction) => {
    const data = (await transaction.get(school)).data();
    const state = parseSchoolYearState(data);
    if (state.ownerUid !== ownerUid)
      throw new Error('Only the owner can reset the school year.');
    if ((state.resetBefore ?? '') < resetBefore) {
      transaction.update(school, { resetBefore });
      writeManagementActivity(transaction, school, ownerUid, {
        kind: 'school-year-reset',
        subjectId: 'school',
        name: resetBefore,
        previousName: state.resetBefore ?? '',
      });
    }
    return state.resetCompletedBefore;
  });

  // Days from the end of the last finished reset, or two years back.
  const [year, rest] = [Number(resetBefore.slice(0, 4)), resetBefore.slice(4)];
  const first = previousReset ?? `${year - 2}${rest}`;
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
