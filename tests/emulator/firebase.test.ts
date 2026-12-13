import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteApp } from 'firebase/app';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDocFromServer, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  createEmulatorClient,
  firebaseEmulator,
} from '../../src/config/firebaseEmulator';
import {
  emulatorPassword,
  sampleAccountEmail,
  sampleSchools,
  sampleStudentId,
  seedEmulatorFixtures,
} from './fixtures';

const seedClient = createEmulatorClient('emulator-fixture-seed');
const webClient = createEmulatorClient('emulator-web-client');
let environment: RulesTestEnvironment;
let accounts: Awaited<ReturnType<typeof seedEmulatorFixtures>>;

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: firebaseEmulator.projectId,
    firestore: {
      host: firebaseEmulator.host,
      port: firebaseEmulator.firestorePort,
    },
  });
  accounts = await seedEmulatorFixtures(seedClient.auth, environment);
}, 30_000);

afterAll(async () => {
  await Promise.all([
    environment?.cleanup(),
    deleteApp(seedClient.app),
    deleteApp(webClient.app),
  ]);
});

test('seeds the same Auth accounts and Firestore documents on a second run', async () => {
  const seededAgain = await seedEmulatorFixtures(seedClient.auth, environment);
  expect(seededAgain).toEqual(accounts);
  expect(accounts).toHaveLength(8);

  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const school of sampleSchools) {
      const schoolDocument = await getDocFromServer(
        doc(db, 'schools', school.id),
      );
      const student = await getDocFromServer(
        doc(db, 'schools', school.id, 'students', sampleStudentId),
      );
      expect(schoolDocument.data()).toMatchObject({
        name: school.name,
        active: true,
      });
      expect(student.data()).toMatchObject({
        displayName: school.studentName,
        active: true,
      });
      for (const account of accounts.filter(
        ({ schoolId }) => schoolId === school.id,
      )) {
        const member = await getDocFromServer(
          doc(db, 'schools', school.id, 'members', account.uid),
        );
        expect(member.data()).toMatchObject({
          role: account.role,
          active: true,
        });
        if (account.role === 'PARENT') {
          const grant = await getDocFromServer(
            doc(
              db,
              'schools',
              school.id,
              'guardians',
              sampleStudentId,
              'grants',
              account.uid,
            ),
          );
          expect(grant.data()).toEqual({
            authorized: true,
            relationship: 'parent',
          });
        }
      }
    }
  });
});

test('authenticates against the emulator and rejects direct client Firestore access by default', async () => {
  const [ownSchool, anotherSchool] = sampleSchools;
  const ownStudent = doc(
    webClient.firestore,
    'schools',
    ownSchool.id,
    'students',
    sampleStudentId,
  );
  const otherStudent = doc(
    webClient.firestore,
    'schools',
    anotherSchool.id,
    'students',
    sampleStudentId,
  );

  await expect(getDocFromServer(ownStudent)).rejects.toMatchObject({
    code: 'permission-denied',
  });
  const email = sampleAccountEmail(ownSchool, 'PARENT');
  const { user } = await signInWithEmailAndPassword(
    webClient.auth,
    email,
    emulatorPassword,
  );
  const token = await user.getIdTokenResult();
  expect(user.email).toBe(email);
  expect(token.claims.aud).toBe(firebaseEmulator.projectId);

  await expect(getDocFromServer(ownStudent)).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(getDocFromServer(otherStudent)).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(
    setDoc(ownStudent, { active: false }, { merge: true }),
  ).rejects.toMatchObject({
    code: 'permission-denied',
  });
});
