import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import { validSchoolName } from './schoolName';

export const maxSchoolsPerAccount = 10;

/** A school an administrator can choose in the school selector. */
export type AdminSchool = { id: string; name: string; deleting: boolean; owner: boolean };

export function newSchoolId() {
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const random = crypto.getRandomValues(new Uint8Array(12));
  return `school-${Array.from(random, (value) => letters[value % 36]).join('')}`;
}

function adminSchoolsOf(db: Firestore, uid: string) {
  return collection(db, 'users', uid, 'adminSchools');
}

/**
 * Opens a new school with the caller as its only administrator. `from` is a
 * school the caller already administers. A transaction, so it fails at once
 * offline and resolves only after the server accepts it.
 */
export async function createSchool(
  db: Firestore,
  uid: string,
  from: string,
  value: string,
  email?: string,
) {
  const name = value.trim();
  if (!validSchoolName(name)) throw new Error('Invalid school name.');
  const id = newSchoolId();
  const school = doc(db, 'schools', id);
  const counter = doc(db, 'schoolCreationCounts', uid);
  await runTransaction(db, async (transaction) => {
    const before = (await transaction.get(counter)).data()?.count;
    const count = typeof before === 'number' ? before + 1 : 1;
    if (count > maxSchoolsPerAccount) throw new SchoolLimitError();
    transaction.set(counter, { count });
    transaction.set(school, {
      name,
      timezone: 'America/Los_Angeles',
      active: true,
      parentEnrollmentOpen: true,
      createdBy: uid,
      ownerUid: uid,
      createdAt: serverTimestamp(),
      createdFrom: from,
    });
    transaction.set(doc(school, 'members', uid), {
      role: 'ADMIN',
      active: true,
      ...(email && { adminEmail: email.toLowerCase() }),
    });
    transaction.set(doc(adminSchoolsOf(db, uid), id), {});
  });
  return school;
}

export class SchoolLimitError extends Error {
  constructor() {
    super(`An account can open at most ${maxSchoolsPerAccount} schools.`);
  }
}

/**
 * The schools this account administers, by name. The account's list is
 * kept in users/{uid}/adminSchools; a school provisioned outside the app
 * (the default one) is added to it the first time the administrator signs
 * in. Schools that can no longer be read are left out.
 */
export async function loadAdminSchools(
  db: Firestore,
  uid: string,
  defaultSchoolId: string,
): Promise<AdminSchool[]> {
  const ids = new Set(
    (await getDocs(adminSchoolsOf(db, uid))).docs.map(({ id }) => id),
  );
  if (!ids.has(defaultSchoolId)) {
    try {
      const member = await getDoc(
        doc(db, 'schools', defaultSchoolId, 'members', uid),
      );
      if (member.data()?.role === 'ADMIN' && member.data()?.active === true) {
        await setDoc(doc(adminSchoolsOf(db, uid), defaultSchoolId), {});
        ids.add(defaultSchoolId);
      }
    } catch {
      // Not a member of the default school.
    }
  }
  const schools = await Promise.all(
    [...ids].map(async (id) => {
      try {
        const data = (await getDoc(doc(db, 'schools', id))).data();
        if (!data) return undefined;
        return {
          id,
          name: typeof data.name === 'string' ? data.name : '',
          deleting: data.deleting === true,
          owner: data.ownerUid === uid,
        };
      } catch {
        return undefined;
      }
    }),
  );
  return schools
    .filter((school): school is AdminSchool => school !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

// Collections directly under a school, and the per-day and per-person
// collections beneath them. Keep in step with firestore.rules.
const flatCollections = [
  'adminInvites',
  'students',
  'studentRosterMetadata',
  'teacherRoster',
  'parentApplications',
  'teacherApplications',
  'teacherRecoveryRequests',
  'parentContacts',
  'settings',
  'managementActivityHeads',
  'pickupRequests',
  'activePickups',
  'displayRoster',
  'studentLeaves',
  'displayLeaves',
  'leaveRequests',
  'studentPrograms',
  'programEnrollments',
  'attendanceDays',
  'attendanceArchives',
] as const;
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
/** How far back to look for day records when the school has no start date. */
const legacyYears = 3;

function shiftDay(day: string, days: number) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days))
    .toISOString()
    .slice(0, 10);
}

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

export type DeleteProgress =
  | { phase: 'closing' }
  | { phase: 'scanning'; checked: number; total: number }
  | { phase: 'deleting'; deleted: number; total: number };

/**
 * Closes the school, so nobody else can reach it, then permanently deletes
 * every document under it, and finally the school itself and this
 * administrator's membership. If interrupted, run it again: the school stays
 * closed and the next run picks up what is left.
 */
export async function deleteSchool(
  school: DocumentReference,
  uid: string,
  onProgress: (progress: DeleteProgress) => void = () => {},
) {
  const db = school.firestore;
  onProgress({ phase: 'closing' });
  const createdAt = await runTransaction(db, async (transaction) => {
    const data = (await transaction.get(school)).data();
    if (!data) throw new Error('The school does not exist.');
    if (data.deleting !== true)
      transaction.update(school, { active: false, deleting: true });
    const at: unknown = data.createdAt;
    return at && typeof (at as { toMillis?: unknown }).toMillis === 'function'
      ? (at as { toMillis: () => number }).toMillis()
      : undefined;
  });

  const found = new Map<string, DocumentReference>();
  const add = (refs: DocumentReference[]) =>
    refs.forEach((ref) => found.set(ref.path, ref));
  const list = async (...path: string[]) => {
    const refs = (await getDocs(collection(db, school.path, ...path))).docs.map(
      ({ ref }) => ref,
    );
    add(refs);
    return refs;
  };

  const flat = new Map<string, DocumentReference[]>();
  for (const name of flatCollections) flat.set(name, await list(name));
  const members = await list('members');
  const studentIds = new Set(flat.get('students')!.map(({ id }) => id));
  const personal: string[][] = [];
  for (const ref of members) {
    // Each parent's own list of linked children names more students.
    const refs = await list('members', ref.id, 'studentRefs');
    refs.forEach(({ id }) => studentIds.add(id));
  }
  for (const id of studentIds) personal.push(['guardians', id, 'grants']);

  const today = schoolDayAt(Date.now());
  const known = [
    ...flat.get('attendanceDays')!,
    ...flat.get('attendanceArchives')!,
  ].map(({ id }) => id);
  let first = createdAt
    ? schoolDayAt(createdAt)
    : shiftDay(today, -365 * legacyYears);
  for (const day of known)
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day < first) first = day;
  const last = shiftDay(today, 7);
  const lists: string[][] = [...personal];
  for (let day = first; day <= last; day = shiftDay(day, 1))
    for (const [parent, child] of dayCollections)
      lists.push([parent, day, child]);

  let checked = 0;
  onProgress({ phase: 'scanning', checked, total: lists.length });
  await inPool(lists, 20, async (path) => {
    await list(...path);
    checked += 1;
    if (checked % 50 === 0 || checked === lists.length)
      onProgress({ phase: 'scanning', checked, total: lists.length });
  });

  // Everything except this administrator's membership goes first; the
  // rules need that membership until the last write.
  const own = doc(school, 'members', uid);
  found.delete(own.path);
  const refs = [...found.values()];
  let deleted = 0;
  onProgress({ phase: 'deleting', deleted, total: refs.length + 1 });
  for (let index = 0; index < refs.length; index += 200) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(index, index + 200)) batch.delete(ref);
    await batch.commit();
    deleted += Math.min(200, refs.length - index);
    onProgress({ phase: 'deleting', deleted, total: refs.length + 1 });
  }
  const final = writeBatch(db);
  final.delete(own);
  final.delete(school);
  final.delete(doc(adminSchoolsOf(db, uid), school.id));
  await final.commit();
  onProgress({
    phase: 'deleting',
    deleted: refs.length + 1,
    total: refs.length + 1,
  });
}
