import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  collection,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeEach, test } from 'vitest';
import { saveSchoolName } from '../../src/features/admin/schoolName';

// One school with one administrator (owner's decision, 2026-12-25). Adding,
// closing and deleting schools, the administrator's school list, and
// inviting or handing over to other administrators were removed. These
// requests go straight to the SDK, past the pages, and must all be refused.

const projectId = 'demo-sunflower-schools';
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
const home = 'school-home';
const admin = `${home}-ADMIN`;

function dbFor(uid: string) {
  return environment!
    .authenticatedContext(uid, {
      email_verified: true,
      email: `${uid.toLowerCase()}@example.test`,
    })
    .firestore() as unknown as Firestore;
}

beforeEach(async () => {
  environment ??= await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = writeBatch(db);
    const school = doc(db, 'schools', home);
    batch.set(school, {
      name: 'Sample home school',
      active: true,
      parentEnrollmentOpen: true,
    });
    for (const role of ['ADMIN', 'TEACHER', 'DISPLAY', 'PARENT'])
      batch.set(doc(school, 'members', `${home}-${role}`), {
        role,
        active: true,
      });
    batch.set(doc(school, 'students', 'kid-1'), {
      displayName: 'Sample Kid',
      active: true,
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

test('nobody adds a school or keeps a school list', async () => {
  for (const uid of [admin, 'outsider']) {
    const db = dbFor(uid);
    await assertFails(
      setDoc(doc(db, 'schools', 'school-abcdefghijkl'), {
        name: 'Sample second school',
        timezone: 'America/Los_Angeles',
        active: true,
        parentEnrollmentOpen: true,
        createdBy: uid,
        ownerUid: uid,
        createdAt: serverTimestamp(),
        createdFrom: home,
      }),
    );
    await assertFails(
      setDoc(doc(db, 'schoolCreationCounts', uid), { count: 1 }),
    );
    await assertFails(setDoc(doc(db, 'users', uid, 'adminSchools', home), {}));
    await assertFails(getDocs(collection(db, 'users', uid, 'adminSchools')));
  }
});

test('nobody invites, hands over to or becomes another administrator', async () => {
  const db = dbFor(admin);
  await assertFails(
    setDoc(doc(db, 'schools', home, 'adminInvites', 'a'.repeat(20)), {
      status: 'pending',
      email: 'new@example.test',
      kind: 'join',
      targetUid: '',
      invitedBy: admin,
      createdAt: serverTimestamp(),
      schoolName: 'Sample home school',
    }),
  );
  await assertFails(getDocs(collection(db, 'schools', home, 'adminInvites')));
  await assertFails(
    updateDoc(doc(db, 'schools', home), {
      ownerUid: admin,
      ownerSince: serverTimestamp(),
      handoverId: 'a'.repeat(20),
    }),
  );
  // No account makes itself an administrator: not a stranger, not a
  // teacher, and the administrator cannot add a second one.
  for (const uid of ['outsider', `${home}-TEACHER`])
    await assertFails(
      setDoc(doc(dbFor(uid), 'schools', home, 'members', uid), {
        role: 'ADMIN',
        active: true,
        adminEmail: `${uid}@example.test`,
      }),
    );
  await assertFails(
    setDoc(doc(db, 'schools', home, 'members', 'second'), {
      role: 'ADMIN',
      active: true,
    }),
  );
  // Nor can the administrator be switched off from the app.
  await assertFails(
    updateDoc(doc(db, 'schools', home, 'members', admin), {
      active: false,
      disabledBy: admin,
      disabledAt: serverTimestamp(),
    }),
  );
});

test('nobody closes or deletes the school', async () => {
  const db = dbFor(admin);
  await assertFails(
    updateDoc(doc(db, 'schools', home), { active: false, deleting: true }),
  );
  await assertFails(deleteDoc(doc(db, 'schools', home)));
  await assertFails(deleteDoc(doc(db, 'schools', home, 'students', 'kid-1')));
  // A deleting flag set outside the app opens nothing either.
  await environment!.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), 'schools', home), {
      deleting: true,
      ownerUid: admin,
    });
  });
  await assertFails(deleteDoc(doc(db, 'schools', home, 'students', 'kid-1')));
  await assertFails(deleteDoc(doc(db, 'schools', home)));
});

test('the administrator still runs the one school', async () => {
  const db = dbFor(admin);
  await assertSucceeds(getDoc(doc(db, 'schools', home)));
  await assertSucceeds(
    saveSchoolName(doc(db, 'schools', home), admin, 'Sample renamed school'),
  );
});
