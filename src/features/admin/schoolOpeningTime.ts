import {
  doc,
  onSnapshot,
  setDoc,
  type DocumentReference,
} from 'firebase/firestore';

const openingTimePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidOpeningTime(value: string) {
  return openingTimePattern.test(value);
}

export function watchOpeningTime(
  school: DocumentReference,
  onTime: (time: string | undefined) => void,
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
        onTime('');
        return;
      }
      const time: unknown = snapshot.data().openingTime;
      if (typeof time !== 'string' || !isValidOpeningTime(time)) {
        onError();
        return;
      }
      onTime(time);
    },
    onError,
  );
}

export async function saveOpeningTime(school: DocumentReference, time: string) {
  if (!isValidOpeningTime(time)) throw new Error('Invalid opening time.');
  await setDoc(doc(school, 'settings', 'opening'), { openingTime: time });
}
