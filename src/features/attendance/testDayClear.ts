import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  runTransaction,
  where,
  type DocumentReference,
} from 'firebase/firestore';

/**
 * TEST ONLY, remove before launch (owner, 2026-12-27).
 *
 * Deletes today's attendance and pickup records with no archive, so the day
 * starts again as before opening: every student awaiting check-in, no
 * arrival notices or estimates, no saved or reset report for today. The
 * rules allow it only while the school record has `testTools: true`, set by
 * hand; the app never writes it.
 */
export class TestToolsOffError extends Error {
  override name = 'TestToolsOffError';
}

const groupSize = 200;

export async function clearTodayForTesting(
  school: DocumentReference,
  day: string,
) {
  if ((await getDocFromServer(school)).data()?.testTools !== true)
    throw new TestToolsOffError('Test tools are off for this school.');
  const nested = [
    ['attendanceDays', 'records'],
    ['displayAttendanceDays', 'records'],
    ['displayClockOutDays', 'records'],
    ['attendanceArchives', 'records'],
    ['attendanceArchives', 'scheduledRecords'],
    ['attendanceArchives', 'corrections'],
    ['attendanceArchives', 'makeups'],
    ['pickupEstimateDays', 'records'],
    ['pickupEstimateDays', 'owners'],
    ['pickupReadyDays', 'records'],
    ['dropoffEstimateDays', 'records'],
    ['dropoffEstimateDays', 'times'],
    ['dropoffEstimateDays', 'owners'],
    ['pickupMessageDays', 'owners'],
    ['pickupMessageDays', 'records'],
    ['dropoffEstimateDays', 'replies'],
    ['pickupMessageDays', 'replies'],
    ['dropoffEstimateDays', 'seen'],
    ['pickupMessageDays', 'seen'],
  ] as const;
  const snapshots = await Promise.all([
    ...nested.map(([parent, child]) =>
      getDocsFromServer(collection(school, parent, day, child)),
    ),
    getDocsFromServer(
      query(collection(school, 'pickupRequests'), where('day', '==', day)),
    ),
    getDocsFromServer(
      query(collection(school, 'activePickups'), where('day', '==', day)),
    ),
  ]);
  const references = snapshots.flatMap((snapshot) =>
    snapshot.docs.map(({ ref }) => ref),
  );
  // The day documents last, once nothing under them is left.
  references.push(
    doc(school, 'attendanceDays', day),
    doc(school, 'attendanceArchives', day),
    doc(school, 'displayAttendanceDays', day),
  );
  for (let start = 0; start < references.length; start += groupSize) {
    const group = references.slice(start, start + groupSize);
    // A transaction, so nothing is queued offline.
    await runTransaction(school.firestore, async (transaction) => {
      for (const reference of group) transaction.delete(reference);
    });
  }
  return references.length;
}
