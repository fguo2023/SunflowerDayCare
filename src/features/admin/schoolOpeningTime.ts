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
        onTime({ openingTime: '', closingTime: '' });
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
      onTime({ openingTime: time, closingTime: closing ?? '' });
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
    if (current?.openingTime === hours.openingTime && current?.closingTime === hours.closingTime) return;
    transaction.set(reference, hours);
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'school-hours-saved', subjectId: 'opening',
    });
  });
}
