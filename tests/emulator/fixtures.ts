import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { FirebaseError } from 'firebase/app';
import {
  applyActionCode,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, writeBatch } from 'firebase/firestore';
import { firebaseEmulator } from '../../src/config/firebaseEmulator';

export const sampleSchools = [
  { id: 'school-01', name: 'Demo Sunflower', studentName: 'Sample Avery' },
  { id: 'school-02', name: 'Demo Clover', studentName: 'Sample Robin' },
] as const;
export const sampleStudentId = 'student-01';
export const extraStudents = [
  { id: 'student-02', displayName: 'Sample Blair' },
  { id: 'student-03', displayName: 'Sample Finley' },
  { id: 'student-04', displayName: 'Sample Harper' },
  { id: 'student-05', displayName: 'Sample River' },
] as const;
export const emulatorPassword = 'sunflower-emulator-fixture';
export const schoolRoles = ['PARENT', 'TEACHER', 'DISPLAY', 'ADMIN'] as const;

type School = (typeof sampleSchools)[number];
type Role = (typeof schoolRoles)[number];
type SampleAccount = {
  schoolId: School['id'];
  role: Role;
  uid: string;
  displayName: string;
};

export function sampleAccountEmail(school: School, role: Role) {
  return `${role.toLowerCase()}.${school.id}@example.test`;
}

async function ensureAccount(auth: Auth, email: string) {
  try {
    return await createUserWithEmailAndPassword(auth, email, emulatorPassword);
  } catch (error) {
    if (
      error instanceof FirebaseError &&
      error.code === 'auth/email-already-in-use'
    ) {
      return signInWithEmailAndPassword(auth, email, emulatorPassword);
    }
    throw error;
  }
}

async function verifyFixtureEmail(auth: Auth, user: User) {
  if (user.emailVerified) return;
  await sendEmailVerification(user);
  const { host, authPort, projectId } = firebaseEmulator;
  const response = await fetch(
    `http://${host}:${authPort}/emulator/v1/projects/${projectId}/oobCodes`,
  );
  if (!response.ok)
    throw new Error('Could not read emulator verification codes.');
  const { oobCodes } = (await response.json()) as {
    oobCodes: { email: string; requestType: string; oobCode: string }[];
  };
  const code = oobCodes
    .reverse()
    .find(
      ({ email, requestType }) =>
        email === user.email && requestType === 'VERIFY_EMAIL',
    );
  if (!code) throw new Error('Emulator fixture verification code is missing.');
  await applyActionCode(auth, code.oobCode);
}

export async function seedEmulatorFixtures(
  auth: Auth,
  environment: RulesTestEnvironment,
) {
  const accounts: SampleAccount[] = [];
  for (const school of sampleSchools) {
    for (const role of schoolRoles) {
      const email = sampleAccountEmail(school, role);
      const { user } = await ensureAccount(auth, email);
      await verifyFixtureEmail(auth, user);
      accounts.push({
        schoolId: school.id,
        role,
        uid: user.uid,
        displayName: `Sample ${role.toLowerCase()} for ${school.name}`,
      });
    }
  }
  await signOut(auth);

  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = writeBatch(db);
    for (const { id, name, studentName } of sampleSchools) {
      batch.set(doc(db, 'schools', id), {
        name,
        timezone: 'America/Los_Angeles',
        active: true,
        parentEnrollmentOpen: true,
      });
      batch.set(doc(db, 'schools', id, 'students', sampleStudentId), {
        displayName: studentName,
        active: true,
      });
    }
    for (const { id, displayName } of extraStudents) {
      batch.set(doc(db, 'schools', sampleSchools[0].id, 'students', id), {
        displayName,
        active: true,
      });
    }

    for (const { uid, schoolId, role, displayName } of accounts) {
      const profile = doc(db, 'users', uid);
      if (!(await getDocFromServer(profile)).exists()) {
        batch.set(profile, { schoolIds: [schoolId], displayName });
      }
      batch.set(doc(db, 'schools', schoolId, 'members', uid), {
        role,
        displayName,
        active: true,
      });
      if (role === 'PARENT') {
        const studentIds =
          schoolId === sampleSchools[0].id
            ? [sampleStudentId, extraStudents[0].id]
            : [sampleStudentId];
        for (const studentId of studentIds) {
          batch.set(
            doc(db, 'schools', schoolId, 'guardians', studentId, 'grants', uid),
            { authorized: true, relationship: 'parent' },
          );
          batch.set(
            doc(
              db,
              'schools',
              schoolId,
              'members',
              uid,
              'studentRefs',
              studentId,
            ),
            { studentId },
          );
        }
      }
    }
    await batch.commit();
  });
  return accounts;
}
