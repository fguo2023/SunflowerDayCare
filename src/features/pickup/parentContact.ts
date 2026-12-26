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
  await updateParentContact(school, uid, 'phone', phone);
}

// An administrator corrects one contact field of a linked parent.
export async function updateParentContact(
  school: DocumentReference,
  uid: string,
  field: keyof ParentContact,
  value: string,
) {
  const reference = parentContactDocument(school, uid);
  const trimmed = value.trim();
  await runTransaction(school.firestore, async (transaction) => {
    const snapshot = await transaction.get(reference);
    if (snapshot.exists()) {
      transaction.update(reference, { [field]: trimmed });
    } else {
      transaction.set(reference, { email: '', phone: '', [field]: trimmed });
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
