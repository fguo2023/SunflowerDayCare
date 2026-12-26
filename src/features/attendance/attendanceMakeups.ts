import {
  collection,
  doc,
  getDocsFromServer,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { writeManagementActivity } from '../admin/managementActivity';
import { activityStudentName } from './studentLeaves';

/**
 * Attendance made up by an administrator after the day was saved (owner,
 * 2026-12-25): the child came but was never checked in, so the saved day
 * counted an absence. The saved archive itself is kept as it was.
 */
export type AttendanceMakeup = {
  studentId: string;
  clockInAt: number;
  clockOutAt?: number;
  recordedAt?: number;
  recordedBy: string;
  reason: string;
};

export const maxMakeupReasonLength = 200;

export class MakeupExistsError extends Error {
  constructor() {
    super('Attendance was already made up for this student and day.');
  }
}

const millis = (value: unknown) =>
  value instanceof Timestamp ? value.toMillis() : undefined;

/** Administrator only: the make-ups recorded for one day, from the server. */
export async function loadAttendanceMakeups(
  school: DocumentReference,
  day: string,
): Promise<AttendanceMakeup[]> {
  const snapshot = await getDocsFromServer(
    collection(school, 'attendanceArchives', day, 'makeups'),
  );
  return snapshot.docs.flatMap((entry) => {
    const data = entry.data();
    const clockInAt = millis(data.clockInAt);
    if (
      typeof data.studentId !== 'string' ||
      clockInAt === undefined ||
      typeof data.recordedBy !== 'string' ||
      typeof data.reason !== 'string'
    )
      return [];
    const clockOutAt = millis(data.clockOutAt);
    const recordedAt = millis(data.recordedAt);
    return [
      {
        studentId: data.studentId,
        clockInAt,
        ...(clockOutAt !== undefined && { clockOutAt }),
        ...(recordedAt !== undefined && { recordedAt }),
        recordedBy: data.recordedBy,
        reason: data.reason,
      },
    ];
  });
}

/**
 * Records one make-up with its activity entry in a single transaction.
 * Never queued offline: it resolves only once the server has it.
 */
export async function saveAttendanceMakeup(
  school: DocumentReference,
  actorUid: string,
  day: string,
  makeup: {
    studentId: string;
    clockInAt: number;
    clockOutAt?: number;
    reason: string;
  },
) {
  const reference = doc(
    school,
    'attendanceArchives',
    day,
    'makeups',
    makeup.studentId,
  );
  await runTransaction(school.firestore, async (transaction) => {
    if ((await transaction.get(reference)).exists())
      throw new MakeupExistsError();
    const named = await activityStudentName(
      transaction,
      school,
      makeup.studentId,
    );
    transaction.set(reference, {
      studentId: makeup.studentId,
      clockInAt: Timestamp.fromMillis(makeup.clockInAt),
      clockOutAt:
        makeup.clockOutAt === undefined
          ? null
          : Timestamp.fromMillis(makeup.clockOutAt),
      recordedAt: serverTimestamp(),
      recordedBy: actorUid,
      reason: makeup.reason.trim().slice(0, maxMakeupReasonLength),
    });
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'student-attendance-made-up',
      subjectId: makeup.studentId,
      name: day,
      ...named,
    });
  });
}
