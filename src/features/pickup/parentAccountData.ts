import { FirebaseError } from 'firebase/app';
import {
  doc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
  type DocumentReference,
  type Firestore,
} from 'firebase/firestore';
import type { ParentProfileDetails } from './ParentProfile';

type FamilyChild = { id: string; name: string };

export async function readParentChildren(
  school: DocumentReference,
  studentIds: string[],
) {
  const children = await Promise.all(
    studentIds.map(async (id): Promise<FamilyChild | undefined> => {
      try {
        const snapshot = await getDocFromServer(doc(school, 'students', id));
        const name = snapshot.data()?.displayName;
        if (typeof name === 'string') return { id, name };
      } catch (error) {
        if (!(
          error instanceof FirebaseError && error.code === 'permission-denied'
        )) {
          throw error;
        }
      }
    }),
  );
  return children
    .filter((child) => child !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveParentAccount(
  db: Firestore,
  uid: string,
  profile: ParentProfileDetails,
) {
  const reference = doc(db, 'users', uid);
  await runTransaction(db, async (transaction) => {
    await transaction.get(reference);
    transaction.update(reference, {
      displayName: profile.name,
      contactEmail: profile.email,
    });
  });
}

export async function submitParentApplication(
  school: DocumentReference,
  uid: string,
  name: string,
  email: string,
) {
  const db = school.firestore;
  const application = doc(school, 'parentApplications', uid);
  const profile = doc(db, 'users', uid);
  await runTransaction(db, async (transaction) => {
    const [existingApplication, existingProfile] = await Promise.all([
      transaction.get(application),
      transaction.get(profile),
    ]);
    if (existingApplication.exists()) return;
    transaction.set(application, {
      displayName: name,
      email,
      status: 'pending',
      submittedAt: serverTimestamp(),
    });
    if (!existingProfile.exists()) {
      transaction.set(profile, { displayName: name, contactEmail: '' });
    }
  });
}

export async function linkParentStudent(
  school: DocumentReference,
  uid: string,
  studentId: string,
) {
  const db = school.firestore;
  const application = doc(school, 'parentApplications', uid);
  const member = doc(school, 'members', uid);
  const grant = doc(school, 'guardians', studentId, 'grants', uid);
  const reference = doc(member, 'studentRefs', studentId);

  await runTransaction(db, async (transaction) => {
    const applicant = (await transaction.get(application)).data();
    if (!applicant) throw new Error('Parent application is missing.');
    if (applicant.status === 'pending') {
      transaction.set(member, {
        role: 'PARENT',
        active: true,
        displayName: applicant.displayName,
      });
      transaction.update(application, {
        status: 'linked',
        firstStudentId: studentId,
      });
    }
    transaction.set(grant, { authorized: true, relationship: 'guardian' });
    transaction.set(reference, { studentId });
  });
}
