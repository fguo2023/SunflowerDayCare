import {
  doc,
  onSnapshot,
  runTransaction,
  type DocumentReference,
} from 'firebase/firestore';
import {
  isValidOpeningTime,
  validSchoolHours,
  type SchoolHours,
} from './openingTime';
import { writeManagementActivity } from './managementActivity';
import {
  calendarKey,
  calendarProblem,
  emptyCalendar,
  holidayDays,
  parseSchoolCalendar,
  type SchoolCalendar,
} from './schoolCalendar';

export function watchOpeningTime(
  school: DocumentReference,
  onTime: (time: SchoolHours | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    doc(school, 'settings', 'opening'),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        onTime(undefined);
        return;
      }
      if (!snapshot.exists()) {
        onTime({ openingTime: '', closingTime: '', calendar: emptyCalendar });
        return;
      }
      const time: unknown = snapshot.data().openingTime;
      const closing: unknown = snapshot.data().closingTime;
      if (
        typeof time !== 'string' ||
        !isValidOpeningTime(time) ||
        (closing !== undefined &&
          (typeof closing !== 'string' ||
            !validSchoolHours({ openingTime: time, closingTime: closing })))
      ) {
        onError();
        return;
      }
      onTime({
        openingTime: time,
        closingTime: closing ?? '',
        calendar: parseSchoolCalendar(snapshot.data()),
      });
    },
    onError,
  );
}

export async function saveOpeningTime(
  school: DocumentReference,
  actorUid: string,
  hours: SchoolHours,
) {
  if (!validSchoolHours(hours)) throw new Error('Invalid school hours.');
  const reference = doc(school, 'settings', 'opening');
  await runTransaction(school.firestore, async (transaction) => {
    const current = (await transaction.get(reference)).data();
    if (
      current?.openingTime === hours.openingTime &&
      current?.closingTime === hours.closingTime
    )
      return;
    // Merge keeps the closure days and holiday programs stored beside them.
    transaction.set(
      reference,
      { openingTime: hours.openingTime, closingTime: hours.closingTime },
      { merge: true },
    );
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'school-hours-saved',
      subjectId: 'opening',
    });
  });
}

/**
 * Saves closure days and holiday programs beside the regular hours. The
 * regular hours must be set first; holidayDays lets the rules find the hours
 * of a holiday-program day with one lookup.
 */
export async function saveSchoolCalendar(
  school: DocumentReference,
  actorUid: string,
  calendar: SchoolCalendar,
  section: 'all' | 'closures' | 'programs' = 'all',
) {
  if (calendarProblem(calendar)) throw new Error('Invalid school calendar.');
  const reference = doc(school, 'settings', 'opening');
  await runTransaction(school.firestore, async (transaction) => {
    const current = (await transaction.get(reference)).data();
    if (
      typeof current?.openingTime !== 'string' ||
      typeof current.closingTime !== 'string'
    )
      throw new Error('Set the regular school hours first.');
    const previous = parseSchoolCalendar(current);
    const merged =
      section === 'closures'
        ? {
            ...previous,
            closures: calendar.closures,
            customHolidays: calendar.customHolidays ?? {},
          }
        : section === 'programs'
          ? { ...previous, holidayPrograms: calendar.holidayPrograms }
          : calendar;
    if (calendarProblem(merged)) throw new Error('Invalid school calendar.');
    if (calendarKey(previous) === calendarKey(merged)) return;
    const next = {
      closures: merged.closures,
      customHolidays: merged.customHolidays ?? {},
      holidayPrograms: merged.holidayPrograms,
      holidayDays: holidayDays(merged.holidayPrograms),
    };
    transaction.update(reference, next);
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'school-calendar-saved',
      subjectId: 'opening',
    });
  });
}
