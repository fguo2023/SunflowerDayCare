import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  linkParentStudent,
  loadGuardianRelationships,
  submitParentApplication,
  updateGuardianRelationship,
} from '../../src/features/pickup/parentAccountData';
import { submitPickupArrival } from '../../src/features/pickup/firebasePickupRequests';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';
import { studentDisplayLabel } from '../../src/features/attendance/studentDisplayLabel';
import { studentName } from '../../src/features/attendance/studentName';

const projectId = 'demo-sunflower-guardian-relationship';
const day = schoolDayAt(Date.now());
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
let schoolId = '';
let schoolCount = 0;

function schoolFor(uid: string) {
  const db = environment!
    .authenticatedContext(uid, {
      email: `${uid.toLowerCase()}@example.test`,
      email_verified: true,
    })
    .firestore();
  return doc(db, 'schools', schoolId);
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
  schoolId = `relationship-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true, parentEnrollmentOpen: true });
    for (const [uid, role] of [
      ['ADMIN', 'ADMIN'],
      ['TEACHER', 'TEACHER'],
      ['DISPLAY', 'DISPLAY'],
    ])
      batch.set(doc(school, 'members', uid), {
        role,
        active: true,
        displayName: `Sample ${uid}`,
      });
    for (const id of ['kid-a', 'kid-b'])
      batch.set(doc(school, 'students', id), {
        displayName: `Sample ${id}`,
        active: true,
      });
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

/** A parent applies (as "mother") and the administrator links kid-a. */
async function linkedMother() {
  const parent = schoolFor('PARENT');
  await submitParentApplication(
    parent,
    'PARENT',
    'Sample Parent',
    'parent@example.test',
    { email: '', phone: '000-000-0000' },
    { relationship: 'mother', relationshipNote: '' },
    { childNames: 'Sample Child' },
  );
  await linkParentStudent(schoolFor('ADMIN'), 'PARENT', 'kid-a', 'ADMIN', {
    relationship: 'mother',
    relationshipNote: '',
  });
  return parent;
}

test('a parent states a valid relationship when applying', async () => {
  const parent = await linkedMother();
  expect(
    (await getDoc(doc(parent, 'parentApplications', 'PARENT'))).data(),
  ).toMatchObject({ relationship: 'mother', relationshipNote: '' });

  const apply = (uid: string, fields: Record<string, unknown>) => {
    const school = schoolFor(uid);
    return runTransaction(school.firestore, async (transaction) => {
      transaction.set(doc(school, 'parentContacts', uid), {
        email: '',
        phone: '000-000-0000',
      });
      transaction.set(doc(school, 'parentApplications', uid), {
        displayName: 'Sample Applicant',
        email: `${uid.toLowerCase()}@example.test`,
        status: 'pending',
        submittedAt: serverTimestamp(),
        childNames: 'Sample Child',
        ...fields,
      });
    });
  };
  await assertFails(
    apply('A1', { relationship: 'boss', relationshipNote: '' }),
  );
  await assertFails(
    apply('A2', { relationship: 'other', relationshipNote: '  ' }),
  );
  await assertFails(
    apply('A3', { relationship: 'mother', relationshipNote: 'Aunt' }),
  );
  await assertFails(
    apply('A4', { relationship: 'other', relationshipNote: 'x'.repeat(21) }),
  );
  await assertFails(apply('A5', { relationshipNote: 'Aunt' }));
  // A parent cannot claim the legacy "parent" value either.
  await assertFails(
    apply('A6', { relationship: 'guardian', relationshipNote: '' }),
  );
  await assertSucceeds(
    apply('A7', { relationship: 'other', relationshipNote: 'Aunt' }),
  );
  // Chinese notes stop at 6 characters, English ones at 20.
  await assertFails(
    apply('A8', { relationship: 'other', relationshipNote: '欧阳娜娜的姑姑' }),
  );
  await assertSucceeds(
    apply('A9', { relationship: 'other', relationshipNote: '欧阳娜娜姑姑' }),
  );
  await assertSucceeds(
    apply('A10', {
      relationship: 'other',
      relationshipNote: "Christopher's uncle",
    }),
  );
});

test('only the administrator sets or changes the relationship on a link', async () => {
  const parent = await linkedMother();
  const admin = schoolFor('ADMIN');
  const grant = (school: typeof admin) =>
    doc(school, 'guardians', 'kid-a', 'grants', 'PARENT');
  // The parent reads their own link; other accounts cannot.
  expect((await getDocFromServer(grant(parent))).data()).toMatchObject({
    authorized: true,
    relationship: 'mother',
  });
  for (const uid of ['TEACHER', 'DISPLAY', 'OUTSIDER'])
    await assertFails(getDoc(grant(schoolFor(uid))));

  await assertFails(updateDoc(grant(parent), { relationship: 'father' }));
  await assertFails(
    updateDoc(grant(schoolFor('TEACHER')), { relationship: 'father' }),
  );
  await assertFails(updateDoc(grant(admin), { relationship: 'boss' }));
  await assertFails(
    updateDoc(grant(admin), { relationship: 'father', authorized: false }),
  );
  await assertFails(
    updateDoc(grant(admin), { relationship: 'other', relationshipNote: '' }),
  );
  await assertSucceeds(
    updateGuardianRelationship(admin, 'PARENT', 'kid-a', {
      relationship: 'other',
      relationshipNote: ' Aunt ',
    }),
  );
  expect(await loadGuardianRelationships(admin, 'PARENT', ['kid-a'])).toEqual(
    new Map([['kid-a', { relationship: 'other', relationshipNote: 'Aunt' }]]),
  );
});

test('an arrival names the parent for staff and only the relationship for the display', async () => {
  const parent = await linkedMother();
  const requestId = await assertSucceeds(
    submitPickupArrival(parent, day, 'kid-a', 'PARENT'),
  );
  const request = await getDocFromServer(
    doc(schoolFor('TEACHER'), 'pickupRequests', requestId),
  );
  expect(request.data()).toMatchObject({
    guardianName: 'Sample Parent',
    relationship: 'mother',
    relationshipNote: '',
  });
  const lock = await getDocFromServer(
    doc(schoolFor('DISPLAY'), 'activePickups', 'kid-a'),
  );
  expect(lock.data()).toMatchObject({ relationship: 'mother' });
  expect(lock.data()).not.toHaveProperty('guardianName');
  // The display still cannot read the request that carries the name.
  await assertFails(
    getDoc(doc(schoolFor('DISPLAY'), 'pickupRequests', requestId)),
  );
});

test('a parent cannot claim another name or relationship when reporting an arrival', async () => {
  const parent = await linkedMother();
  const forged = (
    request: Record<string, unknown>,
    lock: Record<string, unknown>,
  ) => {
    const requestRef = doc(
      parent,
      'pickupRequests',
      `forged${Math.random().toString(36).slice(2, 10)}`,
    );
    return runTransaction(parent.firestore, async (transaction) => {
      transaction.set(requestRef, {
        day,
        studentId: 'kid-a',
        guardianUid: 'PARENT',
        guardianName: 'Sample Parent',
        relationship: 'mother',
        relationshipNote: '',
        status: 'arrived',
        arrivedAt: serverTimestamp(),
        ...request,
      });
      transaction.set(doc(parent, 'activePickups', 'kid-a'), {
        day,
        requestId: requestRef.id,
        studentId: 'kid-a',
        label: studentDisplayLabel(studentName('Sample kid-a')),
        relationship: 'mother',
        relationshipNote: '',
        status: 'arrived',
        arrivedAt: serverTimestamp(),
        ...lock,
      });
    });
  };
  await assertFails(forged({ guardianName: 'Sample Teacher' }, {}));
  await assertFails(
    forged({ relationship: 'father' }, { relationship: 'father' }),
  );
  await assertFails(forged({}, { relationship: 'father' }));
  await assertFails(forged({}, { guardianName: 'Sample Parent' }));
  // The same write with the true name and relationship goes through.
  await assertSucceeds(forged({}, {}));
  // Leaving the names out is refused too.
  await assertFails(
    setDoc(doc(parent, 'pickupRequests', 'bare'), {
      day,
      studentId: 'kid-a',
      guardianUid: 'PARENT',
      status: 'arrived',
      arrivedAt: serverTimestamp(),
    }),
  );
});
