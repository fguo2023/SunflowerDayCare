import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type DocumentReference,
  type Transaction,
} from 'firebase/firestore';
import { writeManagementActivity } from '../admin/managementActivity';
import {
  holidayDays,
  parseSchoolCalendar,
  programKind,
} from '../admin/schoolCalendar';

/** The programs a student enrolled in. Holiday programs need no enrollment. */
export type StudentEnrollment = { regular: boolean; weekend: boolean };

/** No record: the regular program only. */
export const defaultEnrollment: StudentEnrollment = {
  regular: true,
  weekend: false,
};

export function parseEnrollment(
  data: Record<string, unknown> | undefined,
): StudentEnrollment {
  if (!data) return defaultEnrollment;
  // Records from before weekend programs marked holiday-only students.
  const regular =
    typeof data.regular === 'boolean'
      ? data.regular
      : data.holidayOnly !== true;
  return { regular, weekend: data.weekend === true };
}

export function sameEnrollment(a: StudentEnrollment, b: StudentEnrollment) {
  return a.regular === b.regular && a.weekend === b.weekend;
}

/** Students whose enrollment is not the default (regular only). */
export type EnrollmentMap = ReadonlyMap<string, StudentEnrollment>;

export function enrollmentOf(map: EnrollmentMap | undefined, id: string) {
  return map?.get(id) ?? defaultEnrollment;
}

/**
 * Watches student enrollments. Cached snapshots are skipped so the map
 * reflects what the server has.
 */
export function watchStudentEnrollments(
  school: DocumentReference,
  onMap: (map: EnrollmentMap) => void,
  onError: () => void,
) {
  return onSnapshot(
    collection(school, 'studentPrograms'),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      onMap(
        new Map(
          snapshot.docs.map((entry) => [
            entry.id,
            parseEnrollment(entry.data()),
          ]),
        ),
      );
    },
    onError,
  );
}

/** Admin only: changes which programs a current student is enrolled in. */
export async function setStudentEnrollment(
  school: DocumentReference,
  actorUid: string,
  studentId: string,
  enrollment: StudentEnrollment,
) {
  const student = doc(school, 'students', studentId);
  const program = doc(school, 'studentPrograms', studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const data = (await transaction.get(student)).data();
    if (!data || data.active !== true || typeof data.displayName !== 'string')
      throw new Error('Only current students change program.');
    const saved = await transaction.get(program);
    const before = saved.exists()
      ? parseEnrollment(saved.data())
      : defaultEnrollment;
    if (sameEnrollment(before, enrollment)) return;
    if (sameEnrollment(enrollment, defaultEnrollment))
      transaction.delete(program);
    else
      transaction.set(program, {
        regular: enrollment.regular,
        weekend: enrollment.weekend,
      });
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'student-program-changed',
      subjectId: studentId,
      name: data.displayName,
      regular: enrollment.regular,
      weekend: enrollment.weekend,
    });
  });
}
/**
 * One student on a day's list. An entry with `studentId` '' is the day's
 * list marker (see dayListMarkerId): no student, it only says a list was
 * saved for that day.
 */
export type ProgramEnrollment = { day: string; studentId: string };

export function enrollmentId(day: string, studentId: string) {
  return `${day}_${studentId}`;
}

/**
 * A weekend day without a list expects every weekend student, so a list
 * saved with nobody on it would read as no list at all. Saving or removing
 * on a day's list also writes this marker, so the day keeps a saved list
 * once everyone is taken off (owner, 2026-12-27).
 */
export function dayListMarkerId(day: string) {
  return `${day}_list-saved`;
}

export function isDayListMarker({ studentId }: ProgramEnrollment) {
  return studentId === '';
}

/** The students on a day's list, without the marker. */
export function listedStudents(entries: readonly ProgramEnrollment[]) {
  return entries.filter((entry) => !isDayListMarker(entry));
}

function markListSaved(
  transaction: Transaction,
  marker: DocumentReference,
  exists: boolean,
  day: string,
  actorUid: string,
) {
  if (exists) return;
  transaction.set(marker, {
    day,
    listSaved: true,
    addedBy: actorUid,
    addedAt: serverTimestamp(),
  });
}

/**
 * A parent's view of one child on today's list: true when listed, false
 * when not, undefined until the server answers (owner, 2026-12-31).
 */
export function watchChildOnDayList(
  school: DocumentReference,
  day: string,
  studentId: string,
  onListed: (listed: boolean | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    doc(school, 'programEnrollments', enrollmentId(day, studentId)),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      onListed(snapshot.metadata.fromCache ? undefined : snapshot.exists());
    },
    onError,
  );
}

/** Holiday program day lists from `fromDay` on (staff and display). */
export function watchProgramEnrollments(
  school: DocumentReference,
  fromDay: string,
  onEnrollments: (enrollments: ProgramEnrollment[]) => void,
  onError: () => void,
  onlyDay = false,
) {
  return onSnapshot(
    query(
      collection(school, 'programEnrollments'),
      where('day', onlyDay ? '==' : '>=', fromDay),
    ),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)
        return;
      onEnrollments(
        snapshot.docs.flatMap((entry) => {
          const { day, studentId, listSaved } = entry.data();
          if (typeof day !== 'string') return [];
          if (typeof studentId === 'string') return [{ day, studentId }];
          return listSaved === true && entry.id === dayListMarkerId(day)
            ? [{ day, studentId: '' }]
            : [];
        }),
      );
    },
    onError,
  );
}

/** Day lists are filled in at most two months ahead. */
export const programWindowMonths = 2;
/** The rules' bound: two calendar months are never more than 62 days. */
export const programWindowMaxDays = 62;

/**
 * The last day students can be added for: the same date two months on, or
 * the month's last day when that date does not exist (Dec 31 → Feb 28).
 */
export function programWindowEnd(today: string) {
  const [year, month, date] = today.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + programWindowMonths, 1));
  const lastDate = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(date, lastDate));
  return target.toISOString().slice(0, 10);
}

/** The rules read each student once per write, so large lists go in groups. */
export const enrollmentGroupSize = 10;

/**
 * Adds students to a holiday program day. Each group is a transaction, so
 * nothing is queued offline. Returns how many were added before any failure.
 */
export async function addProgramEnrollments(
  school: DocumentReference,
  actorUid: string,
  day: string,
  studentIds: readonly string[],
) {
  return addDayListEntries(
    school,
    actorUid,
    studentIds.map((studentId) => ({ day, studentId })),
  );
}

/**
 * Adds each student to each chosen day. Pairs already listed should be left
 * out by the caller: the rules refuse to rewrite an entry.
 */
export async function addDayListEntries(
  school: DocumentReference,
  actorUid: string,
  entries: readonly ProgramEnrollment[],
) {
  let added = 0;
  for (let start = 0; start < entries.length; start += enrollmentGroupSize) {
    const group = entries.slice(start, start + enrollmentGroupSize);
    try {
      await runTransaction(school.firestore, async (transaction) => {
        for (const { day, studentId } of group)
          transaction.set(
            doc(school, 'programEnrollments', enrollmentId(day, studentId)),
            { day, studentId, addedBy: actorUid, addedAt: serverTimestamp() },
          );
      });
    } catch (error) {
      throw Object.assign(new Error('Some students were not added.'), {
        added,
        cause: error,
      });
    }
    added += group.length;
  }
  return added;
}

export async function removeProgramEnrollment(
  school: DocumentReference,
  actorUid: string,
  day: string,
  studentId: string,
) {
  const marker = doc(school, 'programEnrollments', dayListMarkerId(day));
  await runTransaction(school.firestore, async (transaction) => {
    const saved = (await transaction.get(marker)).exists();
    transaction.delete(
      doc(school, 'programEnrollments', enrollmentId(day, studentId)),
    );
    markListSaved(transaction, marker, saved, day, actorUid);
  });
}

/** Saves only the differences from the list the staff member started editing. */
export async function saveProgramDayRoster(
  school: DocumentReference,
  actorUid: string,
  day: string,
  original: ReadonlySet<string>,
  selected: ReadonlySet<string>,
) {
  const changes = [
    ...[...selected]
      .filter((studentId) => !original.has(studentId))
      .map((studentId) => ({ studentId, included: true })),
    ...[...original]
      .filter((studentId) => !selected.has(studentId))
      .map((studentId) => ({ studentId, included: false })),
  ];
  let confirmed = 0;
  const confirmedRoster = new Set(original);
  const marker = doc(school, 'programEnrollments', dayListMarkerId(day));
  // Nobody added or removed, as when every weekend student is unticked on a
  // day without a list: saving still fixes the list as it is.
  if (changes.length === 0) {
    await runTransaction(school.firestore, async (transaction) => {
      const saved = (await transaction.get(marker)).exists();
      markListSaved(transaction, marker, saved, day, actorUid);
    });
    return 0;
  }
  for (let start = 0; start < changes.length; start += enrollmentGroupSize) {
    const group = changes.slice(start, start + enrollmentGroupSize);
    try {
      await runTransaction(school.firestore, async (transaction) => {
        // The first group marks the day as having a saved list.
        const saved = start > 0 || (await transaction.get(marker)).exists();
        const entries = await Promise.all(
          group.map(async ({ studentId, included }) => {
            const reference = doc(
              school,
              'programEnrollments',
              enrollmentId(day, studentId),
            );
            return {
              studentId,
              included,
              reference,
              exists: (await transaction.get(reference)).exists(),
            };
          }),
        );
        for (const { studentId, included, reference, exists } of entries) {
          if (included && !exists) {
            transaction.set(reference, {
              day,
              studentId,
              addedBy: actorUid,
              addedAt: serverTimestamp(),
            });
          } else if (!included && exists) {
            transaction.delete(reference);
          }
        }
        markListSaved(transaction, marker, saved, day, actorUid);
      });
    } catch (error) {
      throw Object.assign(new Error('The day list could not be fully saved.'), {
        confirmed,
        confirmedRoster,
        total: changes.length,
        cause: error,
      });
    }
    for (const { studentId, included } of group) {
      if (included) confirmedRoster.add(studentId);
      else confirmedRoster.delete(studentId);
    }
    confirmed += group.length;
  }
  return confirmed;
}

/**
 * A weekend student added (or moved to the weekend program) after a weekend
 * day's list was saved would be left out, since a saved list decides who is
 * expected (owner, 2026-12-26). Adds them to the saved weekend lists from
 * today to the edge of the editable window. Holiday program and closure
 * lists stay as staff saved them. Returns the days added.
 */
export async function addToSavedWeekendLists(
  school: DocumentReference,
  actorUid: string,
  studentId: string,
  today: string,
) {
  const opening = await getDocFromServer(doc(school, 'settings', 'opening'));
  const calendar = parseSchoolCalendar(opening.data());
  const programDays = holidayDays(calendar.holidayPrograms);
  const listed = await getDocsFromServer(
    query(collection(school, 'programEnrollments'), where('day', '>=', today)),
  );
  // A day saved with nobody on it (only the marker) stays empty.
  const savedDays = new Set<string>();
  const alreadyOn = new Set<string>();
  for (const entry of listed.docs) {
    const { day, studentId: listedId } = entry.data();
    if (typeof day !== 'string' || typeof listedId !== 'string') continue;
    savedDays.add(day);
    if (listedId === studentId) alreadyOn.add(day);
  }
  const end = programWindowEnd(today);
  const days = [...savedDays]
    .filter((day) => {
      const program = calendar.holidayPrograms[programDays[day] ?? ''];
      return (
        day <= end &&
        !alreadyOn.has(day) &&
        !(day in calendar.closures) &&
        program !== undefined &&
        programKind(program) === 'weekend'
      );
    })
    .sort();
  await addDayListEntries(
    school,
    actorUid,
    days.map((day) => ({ day, studentId })),
  );
  return days;
}
