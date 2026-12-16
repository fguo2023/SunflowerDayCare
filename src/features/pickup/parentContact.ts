import {
  doc,
  onSnapshot,
  runTransaction,
  type DocumentReference,
} from 'firebase/firestore';

export type ParentContact = { email: string; phone: string };

export function parentContactDocument(school: DocumentReference, uid: string) {
  return doc(school, 'parentContacts', uid);
}

export async function updateParentPhone(
  school: DocumentReference,
  uid: string,
  phone: string,
) {
  const reference = parentContactDocument(school, uid);
  await runTransaction(school.firestore, async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (snapshot.exists()) {
      transaction.update(reference, { phone: phone.trim() });
    } else {
      transaction.set(reference, { email: '', phone: phone.trim() });
    }
  });
}

export function watchParentContact(
  school: DocumentReference,
  uid: string,
  onContact: (contact: ParentContact | null | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    parentContactDocument(school, uid),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        onContact(undefined);
        return;
      }
      const data = snapshot.data();
      if (!data) {
        onContact(null);
      } else if (
        typeof data.email === 'string' &&
        typeof data.phone === 'string'
      ) {
        onContact({ email: data.email, phone: data.phone });
      } else {
        onError();
      }
    },
    onError,
  );
}
