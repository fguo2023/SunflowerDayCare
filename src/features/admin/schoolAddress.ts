import {
  doc,
  onSnapshot,
  setDoc,
  type DocumentReference,
} from 'firebase/firestore';

export function watchSchoolAddress(
  school: DocumentReference,
  onAddress: (address: string | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    doc(school, 'settings', 'pickup'),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        onAddress(undefined);
        return;
      }
      const address: unknown = snapshot.data()?.address;
      if (address !== undefined && typeof address !== 'string') {
        onError();
        return;
      }
      onAddress(address ?? '');
    },
    onError,
  );
}

export async function saveSchoolAddress(
  school: DocumentReference,
  address: string,
) {
  await setDoc(doc(school, 'settings', 'pickup'), { address });
}
