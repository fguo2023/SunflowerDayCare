import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  requestSchool,
  withdrawSchoolRequest,
} from '../../src/features/admin/schoolRequests';

const projectId = 'demo-sunflower-school-requests';
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
let schoolId = '';
let schoolCount = 0;

function dbFor(uid: string, verified = true) {
  return environment!
    .authenticatedContext(uid, { email_verified: verified })
    .firestore();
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
  schoolId = `request-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true, name: 'Sample school' });
    for (const role of ['ADMIN', 'TEACHER', 'DISPLAY'])
      batch.set(doc(school, 'members', role), { role, active: true });
    batch.set(doc(school, 'members', 'OLD-ADMIN'), {
      role: 'ADMIN',
      active: false,
    });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

test('an administrator asks for a school, reads only their own request and can withdraw it', async () => {
  const db = dbFor('ADMIN');
  await requestSchool(
    doc(db, 'schools', schoolId),
    'ADMIN',
    '  Sample school two ',
  );
  const saved = await assertSucceeds(
    getDoc(doc(db, 'schoolRequests', 'ADMIN')),
  );
  expect(saved.data()).toMatchObject({
    name: 'Sample school two',
    requestedFrom: schoolId,
  });
  // One request per account: a second one is refused until it is withdrawn.
  await expect(
    requestSchool(doc(db, 'schools', schoolId), 'ADMIN', 'Another'),
  ).rejects.toThrow();
  // Others cannot read it, nor list requests.
  await assertFails(getDoc(doc(dbFor('TEACHER'), 'schoolRequests', 'ADMIN')));
  await assertFails(getDocs(collection(db, 'schoolRequests')));
  // Not editable, and not removable by anyone else.
  await assertFails(
    updateDoc(doc(db, 'schoolRequests', 'ADMIN'), { name: 'Changed' }),
  );
  await assertFails(
    deleteDoc(doc(dbFor('TEACHER'), 'schoolRequests', 'ADMIN')),
  );
  await withdrawSchoolRequest(doc(db, 'schools', schoolId).firestore, 'ADMIN');
  expect((await getDoc(doc(db, 'schoolRequests', 'ADMIN'))).exists()).toBe(
    false,
  );
});

test('only an active administrator can ask, and no school or role is created', async () => {
  const valid = (from = schoolId) => ({
    name: 'Sample school two',
    requestedFrom: from,
    requestedAt: serverTimestamp(),
  });
  for (const uid of ['TEACHER', 'DISPLAY', 'OLD-ADMIN', 'outsider'])
    await assertFails(setDoc(doc(dbFor(uid), 'schoolRequests', uid), valid()));
  // Unverified email, another school, someone else's id.
  await assertFails(
    setDoc(doc(dbFor('ADMIN', false), 'schoolRequests', 'ADMIN'), valid()),
  );
  await assertFails(
    setDoc(doc(dbFor('ADMIN'), 'schoolRequests', 'ADMIN'), valid('elsewhere')),
  );
  await assertFails(
    setDoc(doc(dbFor('ADMIN'), 'schoolRequests', 'TEACHER'), valid()),
  );
  // Bad fields.
  const db = dbFor('ADMIN');
  const ref = doc(db, 'schoolRequests', 'ADMIN');
  for (const fields of [
    { ...valid(), name: '' },
    { ...valid(), name: ' padded ' },
    { ...valid(), name: 'x'.repeat(61) },
    { ...valid(), requestedAt: Timestamp.now() },
    { ...valid(), role: 'ADMIN' },
    { name: 'Sample school two', requestedFrom: schoolId },
  ])
    await assertFails(setDoc(ref, fields));
  // A client still cannot create a school or make itself a member.
  await assertFails(setDoc(doc(db, 'schools', 'new-school'), { active: true }));
  await assertFails(
    setDoc(doc(db, 'schools', 'new-school', 'members', 'ADMIN'), {
      role: 'ADMIN',
      active: true,
    }),
  );
  await assertSucceeds(setDoc(ref, valid()));
});
