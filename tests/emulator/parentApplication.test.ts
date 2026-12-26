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
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentReference,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  linkParentStudent,
  submitParentApplication,
} from '../../src/features/pickup/parentAccountData';
import {
  updateParentContact,
  updateParentPhone,
} from '../../src/features/pickup/parentContact';

const projectId = 'demo-sunflower-parent-application';
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
let schoolId = '';
let schoolCount = 0;

/** A parent signed in with an email account. */
function emailSchool(uid: string, verified = true) {
  const db = environment!
    .authenticatedContext(uid, {
      email: `${uid.toLowerCase()}@example.test`,
      email_verified: verified,
    })
    .firestore();
  return doc(db, 'schools', schoolId);
}

const loginEmail = (uid: string) => `${uid.toLowerCase()}@example.test`;

beforeEach(async () => {
  environment ??= await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  schoolId = `application-school-${++schoolCount}`;
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    await setDoc(school, { active: true, parentEnrollmentOpen: true });
    await setDoc(doc(school, 'members', 'ADMIN'), {
      role: 'ADMIN',
      active: true,
      displayName: 'Sample Admin',
    });
    await setDoc(doc(school, 'students', 'kid-a'), {
      displayName: 'Sample kid-a',
      active: true,
    });
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

/** Writes an application directly, bypassing the app's own checks. */
function apply(
  school: DocumentReference,
  uid: string,
  fields: Record<string, unknown>,
  phone = '',
) {
  return runTransaction(school.firestore, async (transaction) => {
    transaction.set(doc(school, 'parentContacts', uid), { email: '', phone });
    transaction.set(doc(school, 'parentApplications', uid), {
      displayName: 'Sample Applicant',
      email: loginEmail(uid),
      status: 'pending',
      submittedAt: serverTimestamp(),
      ...fields,
    });
  });
}

test('a parent applies with child names and no phone', async () => {
  const school = emailSchool('P1');
  await assertSucceeds(
    submitParentApplication(
      school,
      'P1',
      'Sample Parent',
      loginEmail('P1'),
      { email: '', phone: '' },
      { relationship: 'mother', relationshipNote: '' },
      { childNames: 'Sample kid-a' },
    ),
  );
  expect(
    (await getDoc(doc(school, 'parentApplications', 'P1'))).data(),
  ).toMatchObject({ childNames: 'Sample kid-a' });
});

test('child names and phone are validated, and usernames are no longer accepted', async () => {
  const school = emailSchool('P2');
  await assertFails(apply(school, 'P2', { childNames: 'x'.repeat(101) }));
  await assertFails(apply(school, 'P2', { childNames: '  ' }));
  await assertFails(apply(school, 'P2', {}, '123'));
  // Parents sign in with an email again (owner, 2026-12-25).
  await assertFails(apply(school, 'P2', { username: 'sample-two' }));
  await assertSucceeds(apply(school, 'P2', {}, '123-456-7890'));
});

test('the administrator adds a missing phone after linking, and the parent is approved without a verified email', async () => {
  const parent = emailSchool('P3', false);
  await submitParentApplication(
    parent,
    'P3',
    'Sample Parent',
    loginEmail('P3'),
    { email: '', phone: '' },
    { relationship: 'father', relationshipNote: '' },
  );
  const admin = emailSchool('ADMIN');
  await assertFails(updateParentPhone(admin, 'P3', '123-456-7890'));
  await linkParentStudent(admin, 'P3', 'kid-a', 'ADMIN', {
    relationship: 'father',
    relationshipNote: '',
  });
  await assertFails(updateParentPhone(admin, 'P3', '12345'));
  await assertSucceeds(updateParentPhone(admin, 'P3', '123-456-7890'));
  // Manual approval stands in for email verification.
  await assertSucceeds(getDoc(doc(parent, 'students', 'kid-a')));
});

test("the administrator corrects a linked parent's contact email, and only that", async () => {
  const parent = emailSchool('P4');
  await submitParentApplication(
    parent,
    'P4',
    'Sample Parent',
    loginEmail('P4'),
    { email: '', phone: '' },
    { relationship: 'mother', relationshipNote: '' },
  );
  const admin = emailSchool('ADMIN');
  await assertFails(
    updateParentContact(admin, 'P4', 'email', 'four@example.test'),
  );
  await linkParentStudent(admin, 'P4', 'kid-a', 'ADMIN', {
    relationship: 'mother',
    relationshipNote: '',
  });
  await assertFails(updateParentContact(admin, 'P4', 'email', 'not-an-email'));
  await assertSucceeds(
    updateParentContact(admin, 'P4', 'email', 'four@example.test'),
  );
  await assertSucceeds(updateParentContact(admin, 'P4', 'email', ''));
  await assertFails(
    updateDoc(doc(admin, 'parentContacts', 'P4'), { note: 'extra' }),
  );
});
