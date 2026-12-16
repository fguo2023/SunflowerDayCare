import {
  doc,
  onSnapshot,
  setDoc,
  type DocumentReference,
} from 'firebase/firestore';
import {
  isValidOpeningTime,
  validSchoolHours,
  type SchoolHours,
} from './openingTime';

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
  hours: SchoolHours,
) {
  if (!validSchoolHours(hours)) throw new Error('Invalid school hours.');
  await setDoc(doc(school, 'settings', 'opening'), hours);
}
