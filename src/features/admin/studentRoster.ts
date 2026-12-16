import {
  collection,
  doc,
  runTransaction,
  type DocumentReference,
} from 'firebase/firestore';
import { studentDisplayLabel } from '../attendance/studentDisplayLabel';
import { studentName } from '../attendance/studentName';

export async function createStudent(
  school: DocumentReference,
  displayName: string,
  preferredName = '',
) {
  const student = doc(collection(school, 'students'));
  const name = displayName.trim();
  const preferred = preferredName.trim();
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
  });
  return student;
}

export async function renameStudent(
  school: DocumentReference,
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
  });
}
