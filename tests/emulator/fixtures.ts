import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { FirebaseError } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
} from 'firebase/auth';
import { doc, writeBatch } from 'firebase/firestore';

export const sampleSchools = [
  { id: 'school-01', name: 'Demo Sunflower', studentName: 'Sample Avery' },
  { id: 'school-02', name: 'Demo Clover', studentName: 'Sample Robin' },
] as const;
export const sampleStudentId = 'student-01';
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

export async function seedEmulatorFixtures(
  auth: Auth,
  environment: RulesTestEnvironment,
) {
  const accounts: SampleAccount[] = [];
  for (const school of sampleSchools) {
    for (const role of schoolRoles) {
      const email = sampleAccountEmail(school, role);
      const { user } = await ensureAccount(auth, email);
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
      });
      batch.set(doc(db, 'schools', id, 'students', sampleStudentId), {
        displayName: studentName,
        active: true,
      });
    }

    for (const { uid, schoolId, role, displayName } of accounts) {
      batch.set(doc(db, 'users', uid), { schoolIds: [schoolId], displayName });
      batch.set(doc(db, 'schools', schoolId, 'members', uid), {
        role,
        displayName,
        active: true,
      });
      if (role === 'PARENT') {
        batch.set(
          doc(
            db,
            'schools',
            schoolId,
            'guardians',
            sampleStudentId,
            'grants',
            uid,
          ),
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
            sampleStudentId,
          ),
          { studentId: sampleStudentId },
        );
      }
    }
    await batch.commit();
  });
  return accounts;
}
