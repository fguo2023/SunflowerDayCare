import {
  collection,
  deleteField,
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
} from 'firebase/firestore';
import { studentDisplayLabel } from '../attendance/studentDisplayLabel';
import { studentName } from '../attendance/studentName';
import { writeManagementActivity } from './managementActivity';
import {
  defaultEnrollment,
  sameEnrollment,
  type StudentEnrollment,
} from '../attendance/studentPrograms';

export async function createStudent(
  school: DocumentReference,
  actorUid: string,
  displayName: string,
  preferredName = '',
  enrolledOn = '',
  // Which programs the child enrolls in; holiday programs need none.
  enrollment: StudentEnrollment = defaultEnrollment,
) {
  const student = doc(collection(school, 'students'));
  const name = displayName.trim();
  const preferred = preferredName.trim();
  if (enrolledOn && !/^\d{4}-\d{2}-\d{2}$/.test(enrolledOn))
    throw new Error('Enrollment date must be a calendar day.');
  await runTransaction(school.firestore, async (transaction) => {
    transaction.set(student, {
      displayName: name,
      ...(preferred && { preferredName: preferred }),
      active: true,
    });
    transaction.set(doc(school, 'displayRoster', student.id), {
      label: studentDisplayLabel(studentName(name, preferred)),
      active: true,
    });
    transaction.set(doc(school, 'studentRosterMetadata', student.id), {
      createdAt: serverTimestamp(),
      ...(enrolledOn && { enrolledOn }),
    });
    if (!sameEnrollment(enrollment, defaultEnrollment))
      transaction.set(doc(school, 'studentPrograms', student.id), {
        regular: enrollment.regular,
        weekend: enrollment.weekend,
      });
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'student-enrolled',
      subjectId: student.id,
      name,
      preferredName: preferred,
    });
  });
  return student;
}

// Children already checked in can still be handed off and clocked out.
export async function setStudentActive(
  school: DocumentReference,
  actorUid: string,
  studentId: string,
  active: boolean,
  graduated = false,
  // The graduation day the admin picked (YYYY-MM-DD); empty keeps only the
  // server time of the action.
  graduatedOn = '',
) {
  if (graduated && active)
    throw new Error('A graduated student cannot be active.');
  if (graduatedOn && (!graduated || !/^\d{4}-\d{2}-\d{2}$/.test(graduatedOn)))
    throw new Error('Graduation date must be a calendar day.');
  const student = doc(school, 'students', studentId);
  const metadata = doc(school, 'studentRosterMetadata', studentId);
  await runTransaction(school.firestore, async (transaction) => {
    const before = await transaction.get(student);
    const data = before.data();
    if (!data || typeof data.displayName !== 'string')
      throw new Error('Student is missing.');
    if (data.active === active) {
      if (graduated) throw new Error('The student is no longer active.');
      return;
    }
    const savedMetadata = active ? await transaction.get(metadata) : undefined;
    transaction.update(student, { active });
    transaction.set(doc(school, 'displayRoster', studentId), {
      label: studentDisplayLabel(
        studentName(data.displayName, data.preferredName),
      ),
      active,
    });
    if (!active) {
      transaction.set(
        metadata,
        graduated
          ? {
              graduatedAt: serverTimestamp(),
              ...(graduatedOn && { graduatedOn }),
            }
          : { deactivatedAt: serverTimestamp() },
        { merge: true },
      );
    } else {
      const saved = savedMetadata?.data();
      if (saved?.graduatedAt !== undefined)
        throw new Error('A graduated student cannot be restored.');
      if (saved?.deactivatedAt !== undefined)
        transaction.update(metadata, { deactivatedAt: deleteField() });
    }
    writeManagementActivity(transaction, school, actorUid, {
      kind: active
        ? 'student-restored'
        : graduated
          ? 'student-graduated'
          : 'student-deactivated',
      subjectId: studentId,
      name: data.displayName,
      preferredName: data.preferredName ?? '',
    });
  });
}

export async function renameStudent(
  school: DocumentReference,
  actorUid: string,
  studentId: string,
  displayName: string,
  preferredName = '',
) {
  const student = doc(school, 'students', studentId);
  const name = displayName.trim();
  const preferred = preferredName.trim();
  await runTransaction(school.firestore, async (transaction) => {
    const before = await transaction.get(student);
    if (!before.exists()) throw new Error('Student is missing.');
    if (before.data().active !== true)
      throw new Error('Inactive or graduated students cannot be renamed.');
    const oldName = before.data().displayName;
    const oldPreferredName = before.data().preferredName ?? '';
    if (oldName === name && oldPreferredName === preferred) return;
    transaction.update(student, {
      displayName: name,
      ...(preferred || 'preferredName' in before.data()
        ? { preferredName: preferred }
        : {}),
    });
    transaction.set(doc(school, 'displayRoster', studentId), {
      label: studentDisplayLabel(studentName(name, preferred)),
      active: before.data().active === true,
    });
    writeManagementActivity(transaction, school, actorUid, {
      kind: 'student-renamed',
      subjectId: studentId,
      name,
      preferredName: preferred,
      previousName: oldName,
      previousPreferredName: oldPreferredName,
    });
  });
}
