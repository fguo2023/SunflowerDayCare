import {
  onSnapshot,
  runTransaction,
  type DocumentReference,
} from 'firebase/firestore';
import { writeManagementActivity } from './managementActivity';

export const maxSchoolNameLength = 60;

export function validSchoolName(value: string) {
  return value.trim().length > 0 && value.length <= maxSchoolNameLength;
}

/** Watches the school's display name; '' when none is set yet. */
export function watchSchoolName(
  school: DocumentReference,
  onName: (name: string | undefined) => void,
  onError: () => void,
) {
  return onSnapshot(
    school,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.metadata.fromCache) {
        onName(undefined);
        return;
      }
      const name: unknown = snapshot.data()?.name;
      onName(typeof name === 'string' ? name : '');
    },
    onError,
  );
}

export async function saveSchoolName(
  school: DocumentReference,
  actorUid: string,
  value: string,
) {
  const name = value.trim();
  if (!validSchoolName(name)) throw new Error('Invalid school name.');
  await runTransaction(school.firestore, async (transaction) => {
    const current: unknown = (await transaction.get(school)).data()?.name;
    const previousName = typeof current === 'string' ? current : '';
    if (previousName === name) return;
    transaction.update(school, { name });
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'school-renamed',
      subjectId: 'school',
      name,
      previousName,
    });
  });
}
