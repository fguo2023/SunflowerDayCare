import {
  collection,
  doc,
  runTransaction,
  type DocumentReference,
} from 'firebase/firestore';
import { studentDisplayLabel } from '../attendance/studentDisplayLabel';

export async function createStudent(
  school: DocumentReference,
  displayName: string,
) {
  const student = doc(collection(school, 'students'));
  const name = displayName.trim();
  await runTransaction(school.firestore, async (transaction) => {
    transaction.set(student, { displayName: name, active: true });
    transaction.set(doc(school, 'displayRoster', student.id), {
      label: studentDisplayLabel(name),
      active: true,
    });
  });
  return student;
}

export async function renameStudent(
  school: DocumentReference,
  studentId: string,
  displayName: string,
) {
  const student = doc(school, 'students', studentId);
  const name = displayName.trim();
  await runTransaction(school.firestore, async (transaction) => {
    const before = await transaction.get(student);
    if (!before.exists()) throw new Error('Student is missing.');
    transaction.update(student, { displayName: name });
    transaction.set(doc(school, 'displayRoster', studentId), {
      label: studentDisplayLabel(name),
      active: before.data().active === true,
    });
  });
}
