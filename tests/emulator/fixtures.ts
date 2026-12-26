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
import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  demoEmulatorPassword,
  firebaseEmulator,
} from '../../src/config/firebaseEmulator';
import { studentDisplayLabel } from '../../src/features/attendance/studentDisplayLabel';
import { studentName as preferredStudentName } from '../../src/features/attendance/studentName';

export const sampleSchools = [
  { id: 'school-01', name: 'Demo Sunflower', studentName: 'Avery Lin' },
  { id: 'school-02', name: 'Demo Clover', studentName: 'Robin Li' },
] as const;
export const sampleStudentId = 'student-01';
export const extraStudents = [
  { id: 'student-02', displayName: 'Blair Chen' },
  { id: 'student-03', displayName: 'Finley Huang' },
  { id: 'student-04', displayName: 'Harper Liu' },
  { id: 'student-05', displayName: 'River Chou' },
] as const;
// Synthetic former students so the inactive and graduated roster lists have
// something to show. They are kept apart from extraStudents, which tests use
// as active children.
export const archivedStudents = [
  {
    id: 'student-06',
    displayName: 'Morgan Huang',
    deactivatedAt: '2026-11-14T17:20:00Z',
  },
  {
    id: 'student-07',
    displayName: 'Rowan Yang',
    graduatedAt: '2026-06-12T23:30:00Z',
  },
] as const;
// Fake added times: 8:30 PT on consecutive school days, oldest first.
function fakeAddedAt(index: number) {
  return Timestamp.fromDate(
    new Date(Date.UTC(2025, 8, 2 + index, 15, 30 + index * 5)),
  );
}
// Fake enrollment days (YYYY-MM-DD), about five weeks apart from Sep 2024, so
// the roster shows a spread of 学龄 values.
function fakeEnrolledOn(index: number) {
  return new Date(Date.UTC(2024, 8, 3 + index * 37)).toISOString().slice(0, 10);
}
export { demoEmulatorPassword as emulatorPassword };
export const schoolRoles = ['PARENT', 'TEACHER', 'DISPLAY', 'ADMIN'] as const;

type School = (typeof sampleSchools)[number];
type Role = (typeof schoolRoles)[number];
const sampleStaffNames: Record<School['id'], Record<Role, string>> = {
  'school-01': {
    PARENT: 'Olivia Lin',
    TEACHER: 'Helen Hayes',
    DISPLAY: 'Theo Young',
    ADMIN: 'Sophie Yang',
  },
  'school-02': {
    PARENT: 'Clara Li',
    TEACHER: 'Claire Walker',
    DISPLAY: 'Julian Park',
    ADMIN: 'Irene Chen',
  },
};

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
    return await createUserWithEmailAndPassword(
      auth,
      email,
      demoEmulatorPassword,
    );
  } catch (error) {
    if (
      error instanceof FirebaseError &&
      error.code === 'auth/email-already-in-use'
    ) {
      return signInWithEmailAndPassword(auth, email, demoEmulatorPassword);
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
        displayName: sampleStaffNames[school.id][role],
      });
    }
  }
  await signOut(auth);

  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = writeBatch(db);
    for (const { id, name, studentName } of sampleSchools) {
      const school = doc(db, 'schools', id);
      batch.set(school, {
        name,
        timezone: 'America/Los_Angeles',
        active: true,
        parentEnrollmentOpen: true,
      });
      const students = collection(school, 'students');
      const enrolled = new Map(
        (await getDocsFromServer(students)).docs.map((student) => [
          student.id,
          student.data(),
        ]),
      );
      const samples = [
        { id: sampleStudentId, displayName: studentName },
        ...(id === sampleSchools[0].id ? extraStudents : []),
      ];
      for (const sample of samples) {
        if (!enrolled.has(sample.id)) {
          const data = { displayName: sample.displayName, active: true };
          batch.set(doc(students, sample.id), data);
          enrolled.set(sample.id, data);
        }
      }
      const metadata = new Map(
        (
          await getDocsFromServer(collection(school, 'studentRosterMetadata'))
        ).docs.map((record) => [record.id, record.data()]),
      );
      if (id === sampleSchools[0].id) {
        for (const archived of archivedStudents) {
          if (enrolled.has(archived.id)) continue;
          const data = { displayName: archived.displayName, active: false };
          batch.set(doc(students, archived.id), data);
          enrolled.set(archived.id, data);
          const stamp = Timestamp.fromDate(
            new Date(
              'graduatedAt' in archived
                ? archived.graduatedAt
                : archived.deactivatedAt,
            ),
          );
          const times =
            'graduatedAt' in archived
              ? { graduatedAt: stamp }
              : { deactivatedAt: stamp };
          batch.set(doc(school, 'studentRosterMetadata', archived.id), times, {
            merge: true,
          });
          metadata.set(archived.id, { ...metadata.get(archived.id), ...times });
        }
      }
      // Fill in fake times wherever the roster has none yet; real writes from
      // the app keep their server timestamps.
      [...enrolled.keys()].sort().forEach((studentId, index) => {
        const saved = metadata.get(studentId) ?? {};
        const student = enrolled.get(studentId);
        const fake: Record<string, Timestamp | string> = {};
        if (saved.createdAt === undefined) fake.createdAt = fakeAddedAt(index);
        if (saved.enrolledOn === undefined)
          fake.enrolledOn = fakeEnrolledOn(index);
        if (
          student?.active === false &&
          saved.graduatedAt === undefined &&
          saved.deactivatedAt === undefined
        )
          fake.deactivatedAt = Timestamp.fromDate(
            new Date(Date.UTC(2026, 10, 3 + index, 18, 0)),
          );
        if (Object.keys(fake).length > 0)
          batch.set(doc(school, 'studentRosterMetadata', studentId), fake, {
            merge: true,
          });
      });
      for (const [studentId, student] of enrolled) {
        if (
          typeof student.displayName === 'string' &&
          typeof student.active === 'boolean'
        ) {
          batch.set(doc(school, 'displayRoster', studentId), {
            label: studentDisplayLabel(
              preferredStudentName(student.displayName, student.preferredName),
            ),
            active: student.active,
          });
        }
      }
    }

    for (const { uid, schoolId, role, displayName } of accounts) {
      const profile = doc(db, 'users', uid);
      if (!(await getDocFromServer(profile)).exists()) {
        batch.set(profile, { schoolIds: [schoolId], displayName });
      }
      batch.set(doc(db, 'schools', schoolId, 'members', uid), {
        role,
        displayName,
        ...(role === 'ADMIN' && {
          adminEmail: `admin.${schoolId}@example.test`,
        }),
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
