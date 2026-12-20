import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  runTransaction,
  Timestamp,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { changeParentStudent } from '../pickup/parentAccountData';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import { writeManagementActivity } from './managementActivity';

// The owner's retention policy: a graduate's record is kept for 10 years
// after the graduation day, then deleted. The Firestore rules enforce the
// same window.
export const graduateRetentionYears = 10;

// The latest graduation day (YYYY-MM-DD) whose record may be deleted today.
export function graduateRetentionCutoff(today: string) {
  return `${Number(today.slice(0, 4)) - graduateRetentionYears}${today.slice(4)}`;
}

// The graduation day the admin picked, or else the Pacific day it was recorded.
export function graduationDay(metadata: {
  graduatedOn?: unknown;
  graduatedAt?: unknown;
}) {
  if (
    typeof metadata.graduatedOn === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(metadata.graduatedOn)
  )
    return metadata.graduatedOn;
  return metadata.graduatedAt instanceof Timestamp
    ? schoolDayAt(metadata.graduatedAt.toMillis())
    : undefined;
}

export function graduateRetentionExpired(
  day: string | undefined,
  today = schoolDayAt(Date.now()),
) {
  return day !== undefined && day <= graduateRetentionCutoff(today);
}

// Deletes one graduate whose retention period has ended. Guardian links are
// removed first, each with its own activity entry; then the student, roster
// metadata and display entry go together with a "student deleted" entry.
export async function deleteExpiredGraduate(
  school: DocumentReference,
  actorUid: string,
  studentId: string,
) {
  // Check the retention period before touching any guardian link.
  const [current, currentMetadata] = await Promise.all([
    getDocFromServer(doc(school, 'students', studentId)),
    getDocFromServer(doc(school, 'studentRosterMetadata', studentId)),
  ]);
  if (
    current.data()?.active !== false ||
    !graduateRetentionExpired(graduationDay(currentMetadata.data() ?? {}))
  )
    throw new Error('This graduate is still within the retention period.');

  const linked = await getDocsFromServer(
    query(
      collection(school, 'parentApplications'),
      where('status', '==', 'linked'),
    ),
  );
  for (const parent of linked.docs) {
    const link = await getDocFromServer(
      doc(school, 'members', parent.id, 'studentRefs', studentId),
    );
    if (link.exists())
      await changeParentStudent(school, actorUid, parent.id, studentId);
  }

  const student = doc(school, 'students', studentId);
  const metadata = doc(school, 'studentRosterMetadata', studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const [studentSnapshot, metadataSnapshot] = await Promise.all([
      transaction.get(student),
      transaction.get(metadata),
    ]);
    const data = studentSnapshot.data();
    if (!data || typeof data.displayName !== 'string')
      throw new Error('Student is missing.');
    if (
      data.active !== false ||
      !graduateRetentionExpired(graduationDay(metadataSnapshot.data() ?? {}))
    )
      throw new Error('This graduate is still within the retention period.');
    transaction.delete(student);
    transaction.delete(metadata);
    transaction.delete(doc(school, 'displayRoster', studentId));
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'student-deleted',
      subjectId: studentId,
      name: data.displayName,
      preferredName: data.preferredName ?? '',
    });
  });
}
