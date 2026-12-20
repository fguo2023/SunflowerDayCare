import {
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { writeManagementActivity } from './managementActivity';

export async function submitTeacherRecoveryRequest(
  request: DocumentReference,
  displayName: string,
) {
  const name = displayName.trim();
  if (!name || name.length > 100) throw new Error('Invalid teacher name.');
  await runTransaction(request.firestore, async (transaction) => {
    transaction.set(request, {
      displayName: name,
      status: 'pending',
      submittedAt: serverTimestamp(),
    });
  });
}

export async function verifyTeacherRecovery(
  school: DocumentReference,
  requestId: string,
  teacherUid: string,
  reviewerUid: string,
) {
  const request = doc(school, 'teacherRecoveryRequests', requestId);
  const roster = doc(school, 'teacherRoster', teacherUid);
  const member = doc(school, 'members', teacherUid);
  await runTransaction(school.firestore, async (transaction) => {
    const [application, teacher, membership] = await Promise.all([
      transaction.get(request),
      transaction.get(roster),
      transaction.get(member),
    ]);
    if (
      application.data()?.status !== 'pending' ||
      typeof teacher.data()?.username !== 'string' ||
      teacher.data()?.accessAccount !== true ||
      teacher.data()?.active === false ||
      membership.data()?.role !== 'TEACHER' ||
      membership.data()?.active !== true
    )
      throw new Error('Recovery request or teacher is not eligible.');
    transaction.update(roster, { active: false });
    transaction.update(member, { active: false });
    transaction.update(request, {
      status: 'verified',
      teacherUid,
      verifiedBy: reviewerUid,
      verifiedAt: serverTimestamp(),
    });
    writeManagementActivity(transaction, school, reviewerUid, {
      kind: 'teacher-deactivated',
      subjectId: teacherUid,
      name: teacher.data()!.displayName,
    });
  });
}

export async function completeTeacherRecovery(
  school: DocumentReference,
  requestId: string,
  reviewerUid: string,
) {
  const request = doc(school, 'teacherRecoveryRequests', requestId);
  await runTransaction(school.firestore, async (transaction) => {
    const application = await transaction.get(request);
    const data = application.data();
    if (data?.status !== 'verified' || typeof data.teacherUid !== 'string')
      throw new Error('Recovery request is not verified.');
    const roster = doc(school, 'teacherRoster', data.teacherUid);
    const member = doc(school, 'members', data.teacherUid);
    const [teacher, membership] = await Promise.all([
      transaction.get(roster),
      transaction.get(member),
    ]);
    if (
      teacher.data()?.active !== false ||
      membership.data()?.role !== 'TEACHER' ||
      membership.data()?.active !== false
    )
      throw new Error('Teacher access is not disabled.');
    transaction.update(roster, { active: true });
    transaction.update(member, { active: true });
    transaction.update(request, {
      status: 'completed',
      completedAt: serverTimestamp(),
      completedBy: reviewerUid,
    });
    writeManagementActivity(transaction, school, reviewerUid, {
      kind: 'teacher-restored',
      subjectId: data.teacherUid,
      name: teacher.data()!.displayName,
    });
  });
}
