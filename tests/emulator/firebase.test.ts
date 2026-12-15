import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteApp } from 'firebase/app';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDocFromServer,
  getDocsFromServer,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  createEmulatorClient,
  firebaseEmulator,
} from '../../src/config/firebaseEmulator';
import {
  linkParentStudent,
  readParentChildren,
  saveParentAccount,
  submitParentApplication,
} from '../../src/features/pickup/parentAccountData';
import {
  emulatorPassword,
  extraStudents,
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

test('verified parents can read only authorized children and their own profile', async () => {
  const [ownSchool, anotherSchool] = sampleSchools;
  const db = webClient.firestore;
  const school = doc(db, 'schools', ownSchool.id);
  await signOut(webClient.auth);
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
  expect(token.claims.email_verified).toBe(true);

  expect((await getDocFromServer(ownStudent)).data()?.displayName).toBe(
    ownSchool.studentName,
  );
  expect(
    (
      await readParentChildren(school, [
        sampleStudentId,
        extraStudents[0].id,
        extraStudents[1].id,
      ])
    ).map(({ name }) => name),
  ).toEqual([ownSchool.studentName, extraStudents[0].displayName]);
  await expect(
    getDocsFromServer(collection(school, 'students')),
  ).rejects.toMatchObject({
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
  const profile = doc(db, 'users', user.uid);
  const original = (await getDocFromServer(profile)).data()!;
  const otherParent = accounts.find(
    ({ schoolId, role }) => schoolId === anotherSchool.id && role === 'PARENT',
  )!;
  await expect(
    getDocFromServer(doc(db, 'users', otherParent.uid)),
  ).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(
    updateDoc(profile, { schoolIds: [anotherSchool.id] }),
  ).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(updateDoc(profile, { displayName: '  ' })).rejects.toMatchObject(
    {
      code: 'permission-denied',
    },
  );
  try {
    await saveParentAccount(db, user.uid, {
      name: 'Sample updated parent',
      email: 'sample-contact@example.test',
    });
    await signOut(webClient.auth);
    await signInWithEmailAndPassword(webClient.auth, email, emulatorPassword);
    expect((await getDocFromServer(profile)).data()).toMatchObject({
      displayName: 'Sample updated parent',
      contactEmail: 'sample-contact@example.test',
    });
  } finally {
    await updateDoc(profile, {
      displayName: original.displayName,
      contactEmail: original.contactEmail ?? deleteField(),
    });
  }
});

test('the school admin receives verified applications and can link multiple guardians and children', async () => {
  const [school, otherSchool] = sampleSchools;
  const schoolId = school.id;
  const parents = ['rules-new-guardian-a', 'rules-new-guardian-b'];
  const [first, second] = parents;
  const verifiedEmail = (uid: string) => `${uid}@example.test`;
  const parentClient = (uid: string, verified = true) =>
    environment
      .authenticatedContext(uid, {
        email: verifiedEmail(uid),
        email_verified: verified,
      })
      .firestore();
  const [firstDb, secondDb] = parents.map((uid) => parentClient(uid));
  const admin = (schoolId: string) =>
    environment
      .authenticatedContext(
        accounts.find(
          (account) =>
            account.schoolId === schoolId && account.role === 'ADMIN',
        )!.uid,
        { email_verified: true },
      )
      .firestore();
  const adminDb = admin(schoolId);
  const otherAdmin = admin(otherSchool.id);
  const application = (db: typeof firstDb, uid: string) =>
    doc(db, 'schools', schoolId, 'parentApplications', uid);
  const studentId = extraStudents[1].id;
  const anotherStudentId = extraStudents[2].id;
  const deny = { code: 'permission-denied' };

  try {
    await expect(
      submitParentApplication(
        doc(parentClient(first, false), 'schools', schoolId),
        first,
        'Sample guardian A',
        verifiedEmail(first),
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      setDoc(application(firstDb, first), {
        displayName: 'Sample guardian A',
        email: verifiedEmail(second),
        submittedAt: serverTimestamp(),
        status: 'pending',
      }),
    ).rejects.toMatchObject(deny);
    await submitParentApplication(
      doc(firstDb, 'schools', schoolId),
      first,
      'Sample guardian A',
      verifiedEmail(first),
    );
    await submitParentApplication(
      doc(secondDb, 'schools', schoolId),
      second,
      'Sample guardian B',
      verifiedEmail(second),
    );
    expect(
      (await getDocFromServer(application(adminDb, first))).data(),
    ).toMatchObject({
      email: verifiedEmail(first),
      status: 'pending',
    });
    await expect(
      getDocFromServer(application(firstDb, second)),
    ).rejects.toMatchObject(deny);
    await expect(
      getDocsFromServer(
        collection(firstDb, 'schools', schoolId, 'parentApplications'),
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      getDocFromServer(application(otherAdmin, first)),
    ).rejects.toMatchObject(deny);
    await expect(
      linkParentStudent(doc(otherAdmin, 'schools', schoolId), first, studentId),
    ).rejects.toMatchObject(deny);
    await expect(
      linkParentStudent(doc(firstDb, 'schools', schoolId), first, studentId),
    ).rejects.toMatchObject(deny);
    await expect(
      setDoc(doc(firstDb, 'schools', schoolId, 'members', first), {
        role: 'ADMIN',
        active: true,
      }),
    ).rejects.toMatchObject(deny);
    await expect(
      setDoc(
        doc(
          firstDb,
          'schools',
          schoolId,
          'guardians',
          studentId,
          'grants',
          first,
        ),
        {
          authorized: true,
          relationship: 'guardian',
        },
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      getDocFromServer(
        doc(firstDb, 'schools', schoolId, 'students', studentId),
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      linkParentStudent(
        doc(adminDb, 'schools', schoolId),
        first,
        'missing-student',
      ),
    ).rejects.toMatchObject(deny);
    expect(
      (await getDocFromServer(application(adminDb, first))).data()?.status,
    ).toBe('pending');

    await linkParentStudent(
      doc(adminDb, 'schools', schoolId),
      first,
      studentId,
    );
    await linkParentStudent(
      doc(adminDb, 'schools', schoolId),
      first,
      anotherStudentId,
    );
    await linkParentStudent(
      doc(adminDb, 'schools', schoolId),
      second,
      studentId,
    );
    expect(
      (
        await getDocsFromServer(
          collection(
            firstDb,
            'schools',
            schoolId,
            'members',
            first,
            'studentRefs',
          ),
        )
      ).size,
    ).toBe(2);
    expect(
      await readParentChildren(doc(firstDb, 'schools', schoolId), [
        studentId,
        anotherStudentId,
      ]),
    ).toHaveLength(2);
    expect(
      await readParentChildren(doc(secondDb, 'schools', schoolId), [
        studentId,
        anotherStudentId,
      ]),
    ).toHaveLength(1);

    await environment.withSecurityRulesDisabled(async (context) => {
      await updateDoc(
        doc(
          context.firestore(),
          'schools',
          schoolId,
          'guardians',
          studentId,
          'grants',
          first,
        ),
        { authorized: false },
      );
    });
    expect(
      await readParentChildren(doc(firstDb, 'schools', schoolId), [
        studentId,
        anotherStudentId,
      ]),
    ).toEqual([{ id: anotherStudentId, name: extraStudents[2].displayName }]);
    expect(
      await readParentChildren(doc(secondDb, 'schools', schoolId), [studentId]),
    ).toHaveLength(1);
  } finally {
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const batch = writeBatch(db);
      for (const uid of parents) {
        batch.delete(doc(db, 'users', uid));
        batch.delete(application(db, uid));
        const member = doc(db, 'schools', schoolId, 'members', uid);
        batch.delete(member);
        for (const id of [studentId, anotherStudentId]) {
          batch.delete(doc(member, 'studentRefs', id));
          batch.delete(
            doc(db, 'schools', schoolId, 'guardians', id, 'grants', uid),
          );
        }
      }
      await batch.commit();
    });
  }
});
