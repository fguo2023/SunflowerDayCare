import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  createEmulatorClient,
  firebaseEmulator,
} from '../../src/config/firebaseEmulator';
import {
  createStudent,
  renameStudent,
  setStudentActive,
} from '../../src/features/admin/studentRoster';
import {
  changeAccountPassword,
  changeTeacherPassword,
  approveTeacherApplication,
  changeOwnTeacherName,
  createTeacherAccount,
  submitTeacherApplication,
  TeacherUsernameTakenError,
  teacherLoginEmail,
  saveTeacherNote,
  updateTeacher,
} from '../../src/features/admin/teacherAccess';
import {
  submitTeacherRecoveryRequest,
  newTeacherRecoveryRequest,
  closeRecoveryRequest,
} from '../../src/features/admin/teacherRecovery';
import { studentDisplayLabel } from '../../src/features/attendance/studentDisplayLabel';
import { saveAttendance } from '../../src/features/attendance/firebaseAttendance';
import {
  pickupEstimateDocument,
  pickupEstimateOwnerDocument,
  watchOwnPickupEstimates,
} from '../../src/features/pickup/firebasePickupEstimates';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';
import {
  changeParentStudent,
  linkParentStudent,
  readParentChildren,
  saveParentAccount,
  submitParentApplication,
} from '../../src/features/pickup/parentAccountData';
import {
  cancelPickupArrival,
  PickupAlreadyHandledError,
  pickupRequestDocument,
  submitPickupArrival,
  submitPickupEstimate,
  watchParentPickupStates,
  type ParentPickupState,
} from '../../src/features/pickup/firebasePickupRequests';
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

function fixtureAdminUid(schoolId: string) {
  return accounts.find(
    (account) => account.schoolId === schoolId && account.role === 'ADMIN',
  )!.uid;
}

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: firebaseEmulator.projectId,
    firestore: {
      host: firebaseEmulator.host,
      port: firebaseEmulator.firestorePort,
      rules: readFileSync('firestore.rules', 'utf8'),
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
        displayName: expect.any(String),
        active: true,
      });
      expect(
        (
          await getDocFromServer(
            doc(db, 'schools', school.id, 'displayRoster', sampleStudentId),
          )
        ).data(),
      ).toEqual({
        label: studentDisplayLabel(student.data()?.displayName),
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

test('changing an account password requires the current password', async () => {
  const applicant = createEmulatorClient('admin-application-integration');
  const email = `admin-applicant-${crypto.randomUUID()}@example.test`;
  await createUserWithEmailAndPassword(applicant.auth, email, 'first-password');
  await expect(
    changeAccountPassword(applicant.auth, 'wrong-password', 'second-password'),
  ).rejects.toThrow();
  await changeAccountPassword(
    applicant.auth,
    'first-password',
    'second-password',
  );
  await signOut(applicant.auth);
  await expect(
    signInWithEmailAndPassword(applicant.auth, email, 'first-password'),
  ).rejects.toThrow();
  await signInWithEmailAndPassword(applicant.auth, email, 'second-password');
  await signOut(applicant.auth);
  await deleteApp(applicant.app);
});

test('a parent account changes its own password with the current one', async () => {
  const parent = createEmulatorClient('parent-password-integration');
  const email = `sample-parent-${crypto.randomUUID().slice(0, 8)}@example.test`;
  await createUserWithEmailAndPassword(parent.auth, email, 'first-password');
  await expect(
    changeAccountPassword(parent.auth, 'wrong-password', 'second-password'),
  ).rejects.toThrow();
  await expect(
    changeAccountPassword(parent.auth, 'first-password', 'short'),
  ).rejects.toThrow();
  await changeAccountPassword(parent.auth, 'first-password', 'second-password');
  await signOut(parent.auth);
  await expect(
    signInWithEmailAndPassword(parent.auth, email, 'first-password'),
  ).rejects.toThrow();
  await signInWithEmailAndPassword(parent.auth, email, 'second-password');
  await signOut(parent.auth);
  await deleteApp(parent.app);
});

test('a forgotten teacher login is replaced by a new account and the old one disabled', async () => {
  const [ownSchool] = sampleSchools;
  await signOut(webClient.auth);
  const admin = await signInWithEmailAndPassword(
    webClient.auth,
    sampleAccountEmail(ownSchool, 'ADMIN'),
    emulatorPassword,
  );
  const school = doc(webClient.firestore, 'schools', ownSchool.id);
  const anonymousSchool = doc(
    environment.unauthenticatedContext().firestore(),
    'schools',
    ownSchool.id,
  );
  const submission = newTeacherRecoveryRequest(anonymousSchool);
  const request = doc(school, 'teacherRecoveryRequests', submission.id);
  const pending = {
    displayName: 'Test',
    message: 'Please help',
    status: 'pending',
    submittedAt: serverTimestamp(),
  };
  for (const data of [
    { ...pending, displayName: '   ' },
    { ...pending, message: 'x'.repeat(241) },
    { ...pending, teacherUid: admin.user.uid },
    { ...pending, status: 'completed' },
    { ...pending, submittedAt: Timestamp.fromMillis(1) },
  ])
    await expect(
      setDoc(newTeacherRecoveryRequest(anonymousSchool), data),
    ).rejects.toThrow();
  await expect(
    submitTeacherRecoveryRequest(
      doc(
        anonymousSchool.firestore,
        'schools',
        'missing-school',
        'teacherRecoveryRequests',
        submission.id,
      ),
      'Test',
      '',
    ),
  ).rejects.toThrow();
  await submitTeacherRecoveryRequest(
    submission,
    '  Sample Reissue Teacher  ',
    '  Please help  ',
  );
  await expect(getDocFromServer(submission)).rejects.toThrow();
  await expect(
    getDocsFromServer(collection(anonymousSchool, 'teacherRecoveryRequests')),
  ).rejects.toThrow();
  await expect(setDoc(submission, pending)).rejects.toThrow();
  await expect(deleteDoc(submission)).rejects.toThrow();
  const foreignAdmin = accounts.find(
    (a) => a.role === 'ADMIN' && a.schoolId !== ownSchool.id,
  );
  if (!foreignAdmin) throw Error('Missing test administrator');
  const foreignSchool = doc(
    environment
      .authenticatedContext(foreignAdmin.uid, { email_verified: true })
      .firestore(),
    'schools',
    ownSchool.id,
  );
  await expect(
    getDocsFromServer(collection(foreignSchool, 'teacherRecoveryRequests')),
  ).rejects.toThrow();
  await expect(
    closeRecoveryRequest(
      foreignSchool,
      request.id,
      foreignAdmin.uid,
      'dismissed',
    ),
  ).rejects.toThrow();
  const pendingList = await getDocsFromServer(
    query(
      collection(school, 'teacherRecoveryRequests'),
      where('status', 'in', ['pending', 'issued']),
    ),
  );
  // The administrator's to-do count reads only the pending ones.
  const waiting = await getDocsFromServer(
    query(
      collection(school, 'teacherRecoveryRequests'),
      where('status', '==', 'pending'),
    ),
  );
  expect(waiting.docs.map(({ id }) => id)).toContain(request.id);
  expect(
    pendingList.docs.find((record) => record.id === request.id)?.data(),
  ).toMatchObject({
    displayName: 'Sample Reissue Teacher',
    message: 'Please help',
    status: 'pending',
  });
  await expect(updateDoc(request, { message: 'changed' })).rejects.toThrow();
  await expect(
    updateDoc(request, {
      status: 'completed',
      closedAt: serverTimestamp(),
      closedBy: admin.user.uid,
    }),
  ).rejects.toThrow();
  const spam = newTeacherRecoveryRequest(anonymousSchool);
  await submitTeacherRecoveryRequest(spam, 'Test', '');
  await closeRecoveryRequest(school, spam.id, admin.user.uid, 'dismissed');
  await expect(
    closeRecoveryRequest(school, spam.id, admin.user.uid, 'dismissed'),
  ).rejects.toThrow();
  const original = await createTeacherAccount(
    school,
    admin.user.uid,
    'Sample Reissue Teacher',
    'reissue-teacher',
    '  Initial admin note  ',
  );
  expect(original.authorizationConfirmed).toBe(true);
  const oldEmail = await teacherLoginEmail(ownSchool.id, original.username);
  const oldClient = createEmulatorClient('teacher-reissue-old');
  const oldUid = (
    await signInWithEmailAndPassword(
      oldClient.auth,
      oldEmail,
      original.password,
    )
  ).user.uid;
  const inbox = collection(
    oldClient.firestore,
    'schools',
    ownSchool.id,
    'teacherRecoveryRequests',
  );
  await expect(getDocsFromServer(inbox)).rejects.toThrow();
  await expect(getDocFromServer(doc(inbox, request.id))).rejects.toThrow();
  await expect(
    updateDoc(doc(inbox, request.id), {
      status: 'dismissed',
      closedBy: oldUid,
      closedAt: serverTimestamp(),
    }),
  ).rejects.toThrow();
  await expect(
    updateDoc(request, {
      status: 'issued',
      teacherUid: oldUid,
      newUid: admin.user.uid,
      issuedBy: admin.user.uid,
      issuedAt: serverTimestamp(),
    }),
  ).rejects.toThrow();
  const originalRoster = doc(school, 'teacherRoster', oldUid);
  expect((await getDocFromServer(originalRoster)).data()).toMatchObject({
    displayName: 'Sample Reissue Teacher',
    note: 'Initial admin note',
  });
  await saveTeacherNote(school, oldUid, '  Sample carried note  ');
  const reissued = await createTeacherAccount(
    school,
    admin.user.uid,
    'Sample Reissue Teacher',
    'reissue-teacher2',
    undefined,
    { requestId: request.id, teacherId: oldUid },
  );
  expect(reissued.authorizationConfirmed).toBe(true);

  expect((await getDocFromServer(request)).data()).toMatchObject({
    status: 'issued',
    teacherUid: oldUid,
    issuedBy: admin.user.uid,
  });
  await expect(
    closeRecoveryRequest(school, request.id, admin.user.uid, 'completed'),
  ).rejects.toThrow();
  await expect(
    closeRecoveryRequest(school, request.id, admin.user.uid, 'dismissed'),
  ).rejects.toThrow();
  await updateTeacher(
    school,
    admin.user.uid,
    oldUid,
    { active: false },
    request.id,
  );
  expect((await getDocFromServer(request)).data()).toMatchObject({
    status: 'completed',
    closedBy: admin.user.uid,
  });
  const duplicate = await createTeacherAccount(
    school,
    admin.user.uid,
    'Sample Reissue Teacher',
    'reissue-teacher3',
    undefined,
    { requestId: request.id, teacherId: oldUid },
  );
  expect(duplicate.authorizationConfirmed).toBe(false);
  await expect(updateDoc(request, { status: 'pending' })).rejects.toThrow();

  const rosterNotes = (
    await getDocsFromServer(collection(school, 'teacherRoster'))
  ).docs
    .filter((record) => record.data().username === 'reissue-teacher2')
    .map((record) => record.data().note);
  expect(rosterNotes).toEqual(['Sample carried note']);

  const oldSchool = doc(oldClient.firestore, 'schools', ownSchool.id);
  await expect(
    getDocFromServer(doc(oldSchool, 'students', sampleStudentId)),
  ).rejects.toThrow();
  const newClient = createEmulatorClient('teacher-reissue-new');
  await signInWithEmailAndPassword(
    newClient.auth,
    await teacherLoginEmail(ownSchool.id, reissued.username),
    reissued.password,
  );
  const newSchool = doc(newClient.firestore, 'schools', ownSchool.id);
  await expect(
    getDocFromServer(doc(newSchool, 'students', sampleStudentId)),
  ).resolves.toBeDefined();
  await changeAccountPassword(newClient.auth, reissued.password, 'abc12345');
  await signOut(newClient.auth);
  await signInWithEmailAndPassword(
    newClient.auth,
    await teacherLoginEmail(ownSchool.id, reissued.username),
    'abc12345',
  );
  await expect(
    getDocFromServer(doc(newSchool, 'students', sampleStudentId)),
  ).resolves.toBeDefined();
  for (const client of [oldClient, newClient]) {
    await signOut(client.auth);
    await deleteApp(client.app);
  }
});

test('teacher applications require atomic approval by the correct school administrator', async () => {
  const [ownSchool, anotherSchool] = sampleSchools;
  const applicantClient = createEmulatorClient('teacher-applicant-integration');
  const otherClient = createEmulatorClient(
    'other-teacher-applicant-integration',
  );
  const username = 'sample-applicant';
  const credentials = await teacherLoginEmail(ownSchool.id, username);
  const applicant = await createUserWithEmailAndPassword(
    applicantClient.auth,
    credentials,
    emulatorPassword,
  );
  const other = await createUserWithEmailAndPassword(
    otherClient.auth,
    await teacherLoginEmail(ownSchool.id, 'sample-other-applicant'),
    emulatorPassword,
  );
  const school = doc(applicantClient.firestore, 'schools', ownSchool.id);
  const application = doc(school, 'teacherApplications', applicant.user.uid);
  const otherApplication = doc(school, 'teacherApplications', other.user.uid);
  const valid = {
    displayName: 'Sample Applicant',
    username,
    status: 'pending',
    submittedAt: serverTimestamp(),
  };
  await expect(setDoc(otherApplication, valid)).rejects.toThrow();
  await expect(
    setDoc(application, { ...valid, status: 'approved' }),
  ).rejects.toThrow();
  await expect(
    setDoc(application, { ...valid, extra: true }),
  ).rejects.toThrow();
  await expect(
    setDoc(application, { ...valid, username: 'INVALID' }),
  ).rejects.toThrow();
  await expect(
    getDocsFromServer(collection(school, 'teacherApplications')),
  ).rejects.toThrow();
  await expect(getDocFromServer(otherApplication)).rejects.toThrow();
  await submitTeacherApplication(
    school,
    applicant.user.uid,
    valid.displayName,
    username,
  );
  await expect(
    submitTeacherApplication(
      school,
      applicant.user.uid,
      'Different Name',
      username,
    ),
  ).rejects.toThrow();
  await submitTeacherApplication(
    school,
    applicant.user.uid,
    valid.displayName,
    username,
  );
  expect((await getDocFromServer(application)).data()).toMatchObject({
    displayName: valid.displayName,
    username,
    status: 'pending',
  });
  await expect(
    updateDoc(application, { status: 'approved' }),
  ).rejects.toThrow();
  await expect(
    getDocFromServer(doc(school, 'students', sampleStudentId)),
  ).rejects.toThrow();
  await expect(
    getDocFromServer(
      doc(
        school,
        'attendanceDays',
        schoolDayAt(Date.now()),
        'records',
        sampleStudentId,
      ),
    ),
  ).rejects.toThrow();
  await expect(
    setDoc(doc(school, 'members', applicant.user.uid), {
      displayName: valid.displayName,
      role: 'TEACHER',
      active: true,
      accessAccount: true,
    }),
  ).rejects.toThrow();

  const crossAdmin = accounts.find(
    (account) =>
      account.schoolId === anotherSchool.id && account.role === 'ADMIN',
  );
  const ownAdmin = accounts.find(
    (account) => account.schoolId === ownSchool.id && account.role === 'ADMIN',
  );
  if (!crossAdmin || !ownAdmin) throw new Error('Admin fixtures are missing.');
  const crossDb = environment
    .authenticatedContext(crossAdmin.uid, { email_verified: true })
    .firestore();
  await expect(
    approveTeacherApplication(
      doc(crossDb, 'schools', ownSchool.id),
      applicant.user.uid,
      crossAdmin.uid,
    ),
  ).rejects.toThrow();
  const adminDb = environment
    .authenticatedContext(ownAdmin.uid, { email_verified: true })
    .firestore();
  const adminSchool = doc(adminDb, 'schools', ownSchool.id);
  const adminApplication = doc(
    adminSchool,
    'teacherApplications',
    applicant.user.uid,
  );
  // The administrator's to-do count (owner, 2026-12-26) reads the pending
  // applications.
  const pendingApplications = await getDocsFromServer(
    query(
      collection(adminSchool, 'teacherApplications'),
      where('status', '==', 'pending'),
    ),
  );
  expect(pendingApplications.docs.map(({ id }) => id)).toContain(
    applicant.user.uid,
  );
  const unverifiedAdminDb = environment
    .authenticatedContext(ownAdmin.uid, { email_verified: false })
    .firestore();
  await expect(
    getDocsFromServer(
      collection(
        unverifiedAdminDb,
        'schools',
        ownSchool.id,
        'teacherApplications',
      ),
    ),
  ).rejects.toThrow();
  await expect(
    updateDoc(adminApplication, {
      status: 'approved',
      reviewedAt: serverTimestamp(),
      reviewedBy: ownAdmin.uid,
    }),
  ).rejects.toThrow();
  const bypass = writeBatch(adminDb);
  bypass.set(doc(adminSchool, 'teacherRoster', applicant.user.uid), {
    displayName: valid.displayName,
    username,
    accessAccount: true,
  });
  bypass.set(doc(adminSchool, 'members', applicant.user.uid), {
    displayName: valid.displayName,
    role: 'TEACHER',
    active: true,
    accessAccount: true,
  });
  await expect(bypass.commit()).rejects.toThrow();
  const mismatched = writeBatch(adminDb);
  mismatched.set(doc(adminSchool, 'teacherRoster', applicant.user.uid), {
    displayName: valid.displayName,
    username: 'wrong-username',
    accessAccount: true,
  });
  mismatched.set(doc(adminSchool, 'members', applicant.user.uid), {
    displayName: valid.displayName,
    role: 'TEACHER',
    active: true,
    accessAccount: true,
  });
  mismatched.update(adminApplication, {
    status: 'approved',
    reviewedAt: serverTimestamp(),
    reviewedBy: ownAdmin.uid,
  });
  await expect(mismatched.commit()).rejects.toThrow();
  await expect(
    approveTeacherApplication(
      adminSchool,
      applicant.user.uid,
      'forged-reviewer',
    ),
  ).rejects.toThrow();
  await approveTeacherApplication(
    adminSchool,
    applicant.user.uid,
    ownAdmin.uid,
  );
  await expect(
    approveTeacherApplication(adminSchool, applicant.user.uid, ownAdmin.uid),
  ).rejects.toThrow();
  expect((await getDocFromServer(application)).data()).toMatchObject({
    status: 'approved',
    reviewedBy: ownAdmin.uid,
    reviewedAt: expect.any(Timestamp),
  });
  await expect(
    getDocFromServer(doc(school, 'students', sampleStudentId)),
  ).resolves.toBeDefined();
  await expect(
    getDocFromServer(
      doc(
        applicantClient.firestore,
        'schools',
        anotherSchool.id,
        'students',
        sampleStudentId,
      ),
    ),
  ).rejects.toThrow();
  await signOut(applicantClient.auth);
  await signOut(otherClient.auth);
  await Promise.all([
    deleteApp(applicantClient.app),
    deleteApp(otherClient.app),
  ]);
});

test('admin provisions distinct teacher usernames without changing its session, and rules enforce membership', async () => {
  const [ownSchool, anotherSchool] = sampleSchools;
  await signOut(webClient.auth);
  const admin = await signInWithEmailAndPassword(
    webClient.auth,
    sampleAccountEmail(ownSchool, 'ADMIN'),
    emulatorPassword,
  );
  const school = doc(webClient.firestore, 'schools', ownSchool.id);
  const first = await createTeacherAccount(
    school,
    admin.user.uid,
    'Sample Teacher One',
    'sample_first',
  );
  const second = await createTeacherAccount(
    school,
    admin.user.uid,
    'Sample Teacher Two',
    'sample_second',
  );
  expect(first.authorizationConfirmed).toBe(true);
  expect(second.authorizationConfirmed).toBe(true);
  expect(first.signOutFailed).toBe(false);
  expect(second.signOutFailed).toBe(false);
  expect(first.username).not.toBe(second.username);
  expect(webClient.auth.currentUser?.uid).toBe(admin.user.uid);

  const teacherClient = createEmulatorClient('teacher-access-integration');
  const firstEmail = await teacherLoginEmail(ownSchool.id, first.username);
  const secondEmail = await teacherLoginEmail(ownSchool.id, second.username);
  await expect(
    signInWithEmailAndPassword(
      teacherClient.auth,
      firstEmail,
      'wrong-password',
    ),
  ).rejects.toThrow();
  const teacher = await signInWithEmailAndPassword(
    teacherClient.auth,
    firstEmail,
    first.password,
  );
  expect(teacher.user.emailVerified).toBe(false);
  await expect(
    changeTeacherPassword(
      teacherClient.auth,
      'unused',
      'synthetic-new-password',
    ),
  ).rejects.toThrow();
  const student = (schoolId: string) =>
    doc(
      teacherClient.firestore,
      'schools',
      schoolId,
      'students',
      sampleStudentId,
    );
  expect((await getDocFromServer(student(ownSchool.id))).exists()).toBe(true);
  await expect(
    getDocFromServer(student(anotherSchool.id)),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  // A previously issued short internal identifier must fail even with a
  // matching, active member and roster record.
  const retiredIdentity = environment
    .authenticatedContext(teacher.user.uid, {
      email:
        firstEmail.slice(0, 16) + firstEmail.slice(firstEmail.indexOf('@')),
      email_verified: false,
    })
    .firestore();
  await expect(
    getDocFromServer(
      doc(
        retiredIdentity,
        'schools',
        ownSchool.id,
        'students',
        sampleStudentId,
      ),
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await environment.withSecurityRulesDisabled(async (context) => {
    const record = doc(
      context.firestore(),
      'schools',
      ownSchool.id,
      'teacherRoster',
      teacher.user.uid,
    );
    await updateDoc(record, { username: deleteField() });
    try {
      await expect(
        getDocFromServer(student(ownSchool.id)),
      ).rejects.toMatchObject({ code: 'permission-denied' });
    } finally {
      await updateDoc(record, { username: first.username });
    }
  });
  const teacherSchool = doc(teacherClient.firestore, 'schools', ownSchool.id);
  const unconfirmed = await createTeacherAccount(
    teacherSchool,
    teacher.user.uid,
    'Unauthorized Teacher',
    'sample_unconfirmed',
  );
  expect(unconfirmed.authorizationConfirmed).toBe(false);
  expect(unconfirmed.signOutFailed).toBe(false);
  const unauthorizedEmail = await teacherLoginEmail(
    ownSchool.id,
    unconfirmed.username,
  );
  const selfGrant = writeBatch(teacherClient.firestore);
  selfGrant.set(doc(teacherSchool, 'teacherRoster', 'self-grant'), {
    displayName: 'Fake',
    accessAccount: true,
  });
  selfGrant.set(doc(teacherSchool, 'members', 'self-grant'), {
    displayName: 'Fake',
    accessAccount: true,
    role: 'TEACHER',
    active: true,
  });
  await expect(selfGrant.commit()).rejects.toMatchObject({
    code: 'permission-denied',
  });
  const member = doc(school, 'members', teacher.user.uid);
  const roster = doc(school, 'teacherRoster', teacher.user.uid);
  await expect(
    updateDoc(member, { displayName: 'Unsynced' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(updateDoc(roster, { active: false })).rejects.toMatchObject({
    code: 'permission-denied',
  });
  // Only the teacher renames themself (owner, 2026-12-25); the administrator
  // keeps a private note the teacher cannot read.
  const adminRename = writeBatch(webClient.firestore);
  adminRename.update(member, { displayName: 'Admin rename' });
  adminRename.update(doc(school, 'teacherRoster', teacher.user.uid), {
    displayName: 'Admin rename',
  });
  await expect(adminRename.commit()).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(
    changeOwnTeacherName(school, teacher.user.uid, 'Admin rename'),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  const teacherMember = doc(teacherSchool, 'members', teacher.user.uid);
  const teacherRoster = doc(teacherSchool, 'teacherRoster', teacher.user.uid);
  const oneSided = writeBatch(teacherClient.firestore);
  oneSided.update(teacherRoster, { displayName: 'One sided' });
  await expect(oneSided.commit()).rejects.toMatchObject({
    code: 'permission-denied',
  });
  const withActive = writeBatch(teacherClient.firestore);
  withActive.update(teacherMember, { displayName: 'Sneaky', role: 'ADMIN' });
  withActive.update(teacherRoster, { displayName: 'Sneaky' });
  await expect(withActive.commit()).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(
    changeOwnTeacherName(teacherSchool, teacher.user.uid, ' '),
  ).rejects.toThrow();
  await expect(
    updateDoc(teacherRoster, { note: 'Self note' }),
  ).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(
    updateDoc(roster, { note: 'Invalid', displayName: 'Admin rename' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    updateDoc(roster, { note: 'x'.repeat(51) }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(updateDoc(member, { note: 'Private' })).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await saveTeacherNote(school, teacher.user.uid, '  Sample original note  ');
  expect((await getDocFromServer(roster)).data()?.note).toBe(
    'Sample original note',
  );
  expect((await getDocFromServer(teacherMember)).data()).not.toHaveProperty(
    'note',
  );
  await saveTeacherNote(school, teacher.user.uid, '  ');
  expect((await getDocFromServer(roster)).data()).not.toHaveProperty('note');
  await saveTeacherNote(school, teacher.user.uid, 'Sample admin note');
  await expect(getDocFromServer(teacherRoster)).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await changeOwnTeacherName(
    teacherSchool,
    teacher.user.uid,
    'Renamed Teacher',
  );
  expect((await getDocFromServer(roster)).data()?.note).toBe(
    'Sample admin note',
  );
  expect((await getDocFromServer(member)).data()?.displayName).toBe(
    'Renamed Teacher',
  );
  expect((await getDocFromServer(roster)).data()?.displayName).toBe(
    'Renamed Teacher',
  );
  expect((await getDocFromServer(student(ownSchool.id))).exists()).toBe(true);
  await updateTeacher(school, admin.user.uid, teacher.user.uid, {
    active: false,
  });
  expect((await getDocFromServer(member)).data()?.active).toBe(false);
  expect((await getDocFromServer(roster)).data()?.active).toBe(false);
  await expect(updateDoc(member, { active: true })).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(getDocFromServer(student(ownSchool.id))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await updateTeacher(school, admin.user.uid, teacher.user.uid, {
    active: true,
  });
  expect((await getDocFromServer(student(ownSchool.id))).exists()).toBe(true);
  await expect(deleteDoc(member)).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(deleteDoc(roster)).rejects.toMatchObject({
    code: 'permission-denied',
  });
  const selfDelete = writeBatch(teacherClient.firestore);
  selfDelete.delete(doc(teacherSchool, 'teacherRoster', teacher.user.uid));
  selfDelete.delete(doc(teacherSchool, 'members', teacher.user.uid));
  await expect(selfDelete.commit()).rejects.toMatchObject({
    code: 'permission-denied',
  });
  const otherAdmin = accounts.find(
    ({ schoolId, role }) => schoolId === anotherSchool.id && role === 'ADMIN',
  );
  if (!otherAdmin) throw new Error('Missing synthetic administrator.');
  const otherSchoolDb = environment
    .authenticatedContext(otherAdmin.uid, { email_verified: true })
    .firestore();
  await expect(
    updateTeacher(
      doc(otherSchoolDb, 'schools', ownSchool.id),
      otherAdmin.uid,
      teacher.user.uid,
      { active: false },
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    updateTeacher(
      doc(otherSchoolDb, 'schools', ownSchool.id),
      otherAdmin.uid,
      teacher.user.uid,
      'delete',
    ),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(
        context.firestore(),
        'schools',
        ownSchool.id,
        'attendanceDays',
        '2001-01-01',
        'records',
        'synthetic-delete-check',
      ),
      { recordedBy: teacher.user.uid },
    );
  });
  await updateTeacher(school, admin.user.uid, teacher.user.uid, 'delete');
  expect((await getDocFromServer(member)).exists()).toBe(false);
  expect((await getDocFromServer(roster)).exists()).toBe(false);
  await expect(getDocFromServer(student(ownSchool.id))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await environment.withSecurityRulesDisabled(async (context) => {
    expect(
      (
        await getDocFromServer(
          doc(
            context.firestore(),
            'schools',
            ownSchool.id,
            'attendanceDays',
            '2001-01-01',
            'records',
            'synthetic-delete-check',
          ),
        )
      ).data(),
    ).toEqual({ recordedBy: teacher.user.uid });
  });
  await signOut(teacherClient.auth);
  await signInWithEmailAndPassword(
    teacherClient.auth,
    firstEmail,
    first.password,
  );
  await expect(getDocFromServer(student(ownSchool.id))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await signOut(teacherClient.auth);
  await signInWithEmailAndPassword(
    teacherClient.auth,
    unauthorizedEmail,
    unconfirmed.password,
  );
  await expect(getDocFromServer(student(ownSchool.id))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await signOut(teacherClient.auth);
  const otherTeacher = await signInWithEmailAndPassword(
    teacherClient.auth,
    secondEmail,
    second.password,
  );
  expect(otherTeacher.user.uid).not.toBe(teacher.user.uid);
  expect((await getDocFromServer(student(ownSchool.id))).exists()).toBe(true);
  await signOut(teacherClient.auth);
});

test('teacher username and password sign-in stays school-scoped and respects revocation', async () => {
  const [ownSchool, anotherSchool] = sampleSchools;
  await signOut(webClient.auth);
  const admin = await signInWithEmailAndPassword(
    webClient.auth,
    sampleAccountEmail(ownSchool, 'ADMIN'),
    emulatorPassword,
  );
  const school = doc(webClient.firestore, 'schools', ownSchool.id);
  const issued = await createTeacherAccount(
    school,
    admin.user.uid,
    'Sample Username Teacher',
    'Example_Teacher',
  );
  expect(issued.authorizationConfirmed).toBe(true);
  expect(issued.username).toBe('example_teacher');
  expect(issued.signOutFailed).toBe(false);
  expect(webClient.auth.currentUser?.uid).toBe(admin.user.uid);
  await expect(
    createTeacherAccount(
      school,
      admin.user.uid,
      'Duplicate',
      'EXAMPLE_TEACHER',
    ),
  ).rejects.toBeInstanceOf(TeacherUsernameTakenError);
  await expect(
    createTeacherAccount(school, admin.user.uid, 'Invalid', 'a!'),
  ).rejects.toThrow();

  const email = await teacherLoginEmail(ownSchool.id, 'EXAMPLE_TEACHER');
  expect(email).not.toBe(
    await teacherLoginEmail(anotherSchool.id, issued.username),
  );
  const client = createEmulatorClient('teacher-username-integration');
  await expect(
    signInWithEmailAndPassword(client.auth, email, 'wrong-password'),
  ).rejects.toThrow();
  const teacher = await signInWithEmailAndPassword(
    client.auth,
    email,
    issued.password,
  );
  const roster = doc(school, 'teacherRoster', teacher.user.uid);
  expect((await getDocFromServer(roster)).data()).toMatchObject({
    displayName: 'Sample Username Teacher',
    username: 'example_teacher',
    accessAccount: true,
  });
  const student = (schoolId: string) =>
    doc(client.firestore, 'schools', schoolId, 'students', sampleStudentId);
  expect((await getDocFromServer(student(ownSchool.id))).exists()).toBe(true);
  await expect(
    getDocFromServer(student(anotherSchool.id)),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    updateDoc(roster, { username: 'different' }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(
    changeTeacherPassword(
      client.auth,
      'incorrect-password',
      'synthetic-new-password',
    ),
  ).rejects.toThrow();
  await expect(
    changeTeacherPassword(client.auth, issued.password, 'short'),
  ).rejects.toThrow();
  await changeTeacherPassword(client.auth, issued.password, 'abc123');
  await signOut(client.auth);
  await expect(
    signInWithEmailAndPassword(client.auth, email, issued.password),
  ).rejects.toThrow();
  await signInWithEmailAndPassword(client.auth, email, 'abc123');
  expect(webClient.auth.currentUser?.uid).toBe(admin.user.uid);
  await updateTeacher(school, admin.user.uid, teacher.user.uid, {
    active: false,
  });
  await expect(getDocFromServer(student(ownSchool.id))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await updateTeacher(school, admin.user.uid, teacher.user.uid, {
    active: true,
  });
  expect((await getDocFromServer(student(ownSchool.id))).exists()).toBe(true);
  await updateTeacher(school, admin.user.uid, teacher.user.uid, 'delete');
  await expect(getDocFromServer(student(ownSchool.id))).rejects.toMatchObject({
    code: 'permission-denied',
  });
  await expect(
    createTeacherAccount(school, admin.user.uid, 'Another', issued.username),
  ).rejects.toBeInstanceOf(TeacherUsernameTakenError);
  await signOut(client.auth);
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

  expect((await getDocFromServer(ownStudent)).data()?.displayName).toEqual(
    expect.any(String),
  );
  expect(
    (
      await readParentChildren(school, [
        sampleStudentId,
        extraStudents[0].id,
        extraStudents[1].id,
      ])
    )
      .map(({ id }) => id)
      .sort(),
  ).toEqual([sampleStudentId, extraStudents[0].id].sort());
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
    await saveParentAccount(school, user.uid, {
      name: 'Sample updated parent',
      email: 'sample-contact@example.test',
      phone: '000-000-0000',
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

test('student writes synchronize an abbreviated roster readable only by the school display', async () => {
  const [school, otherSchool] = sampleSchools;
  const client = (
    schoolId: string,
    role: (typeof accounts)[number]['role'],
    emailVerified = true,
  ) =>
    environment
      .authenticatedContext(
        accounts.find(
          (account) => account.schoolId === schoolId && account.role === role,
        )!.uid,
        { email_verified: emailVerified },
      )
      .firestore();
  const adminSchool = doc(client(school.id, 'ADMIN'), 'schools', school.id);
  const parent = client(school.id, 'PARENT');
  const tv = client(school.id, 'DISPLAY');
  const tvRoster = collection(tv, 'schools', school.id, 'displayRoster');
  const beforeCreation = Date.now();
  const student = await createStudent(
    adminSchool,
    fixtureAdminUid(school.id),
    ' Sample Roster Student ',
  );
  const projection = doc(tvRoster, student.id);
  const metadata = doc(adminSchool, 'studentRosterMetadata', student.id);
  const denied = { code: 'permission-denied' };

  try {
    const added = (await getDocFromServer(metadata)).data()?.createdAt;
    expect(added).toBeInstanceOf(Timestamp);
    expect(added.toMillis()).toBeGreaterThanOrEqual(beforeCreation - 1000);
    expect(added.toMillis()).toBeLessThanOrEqual(Date.now() + 1000);
    for (const db of [
      parent,
      client(school.id, 'TEACHER'),
      tv,
      client(otherSchool.id, 'ADMIN'),
      environment.unauthenticatedContext().firestore(),
    ]) {
      await expect(
        getDocFromServer(doc(db, metadata.path)),
      ).rejects.toMatchObject(denied);
      await expect(
        getDocsFromServer(
          collection(db, 'schools', school.id, 'studentRosterMetadata'),
        ),
      ).rejects.toMatchObject(denied);
    }
    await expect(
      updateDoc(metadata, { createdAt: serverTimestamp() }),
    ).rejects.toMatchObject(denied);
    await expect(deleteDoc(metadata)).rejects.toMatchObject(denied);
    await expect(
      setDoc(doc(adminSchool, 'studentRosterMetadata', sampleStudentId), {
        createdAt: serverTimestamp(),
      }),
    ).rejects.toMatchObject(denied);
    const forgedStudent = doc(collection(adminSchool, 'students'));
    const forged = writeBatch(adminSchool.firestore);
    forged.set(forgedStudent, { displayName: 'Sample Forged', active: true });
    forged.set(doc(adminSchool, 'displayRoster', forgedStudent.id), {
      label: 'Sample F.',
      active: true,
    });
    forged.set(doc(adminSchool, 'studentRosterMetadata', forgedStudent.id), {
      createdAt: Timestamp.fromMillis(0),
    });
    await expect(forged.commit()).rejects.toMatchObject(denied);
    const missingStudent = doc(collection(adminSchool, 'students'));
    const missing = writeBatch(adminSchool.firestore);
    missing.set(missingStudent, {
      displayName: 'Sample Missing',
      active: true,
    });
    missing.set(doc(adminSchool, 'displayRoster', missingStudent.id), {
      label: 'Sample M.',
      active: true,
    });
    await expect(missing.commit()).rejects.toMatchObject(denied);
    expect((await getDocFromServer(student)).data()).toEqual({
      displayName: 'Sample Roster Student',
      active: true,
    });
    expect(
      (
        await getDocsFromServer(query(tvRoster, where('active', '==', true)))
      ).docs
        .find(({ id }) => id === student.id)
        ?.data(),
    ).toEqual({ label: 'Sample S.', active: true });
    await expect(getDocsFromServer(tvRoster)).rejects.toMatchObject(denied);
    expect((await getDocFromServer(doc(tv, student.path))).data()).toEqual({
      displayName: 'Sample Roster Student',
      active: true,
    });
    await expect(
      getDocsFromServer(collection(tv, 'schools', school.id, 'students')),
    ).rejects.toMatchObject(denied);
    await expect(
      getDocFromServer(doc(client(otherSchool.id, 'DISPLAY'), projection.path)),
    ).rejects.toMatchObject(denied);
    await expect(
      getDocFromServer(doc(parent, projection.path)),
    ).rejects.toMatchObject(denied);
    await expect(
      getDocFromServer(
        doc(client(school.id, 'DISPLAY', false), projection.path),
      ),
    ).rejects.toMatchObject(denied);
    await expect(
      updateDoc(projection, { label: 'Sample S.' }),
    ).rejects.toMatchObject(denied);
    await expect(
      updateDoc(doc(adminSchool, 'displayRoster', student.id), {
        label: 'Sample Roster Student',
      }),
    ).rejects.toMatchObject(denied);
    await expect(
      updateDoc(student, { displayName: 'Different Student' }),
    ).rejects.toMatchObject(denied);
    await expect(
      getDocFromServer(doc(parent, student.path)),
    ).rejects.toMatchObject(denied);
    const unauthorized = [
      environment.unauthenticatedContext().firestore(),
      parent,
      client(school.id, 'TEACHER'),
      client(school.id, 'DISPLAY'),
      client(school.id, 'ADMIN', false),
      client(otherSchool.id, 'ADMIN'),
    ];
    for (const db of unauthorized) {
      const target = doc(collection(db, 'schools', school.id, 'students'));
      await expect(
        setDoc(target, { displayName: 'Sample Denied Student', active: true }),
      ).rejects.toMatchObject(denied);
      await expect(
        updateDoc(doc(db, student.path), {
          displayName: 'Sample Denied Rename',
        }),
      ).rejects.toMatchObject(denied);
    }
    const invalid = [
      { displayName: '  ', active: true },
      { displayName: 'A'.repeat(101), active: true },
      { displayName: 'Sample Inactive', active: false },
      {
        displayName: 'Sample Invalid Field',
        active: true,
        guardianUid: 'forged-uid',
      },
    ];
    for (const fields of invalid) {
      await expect(
        setDoc(doc(collection(adminSchool, 'students')), fields),
      ).rejects.toMatchObject(denied);
    }
    await expect(
      updateDoc(student, { displayName: '   ' }),
    ).rejects.toMatchObject(denied);
    await expect(updateDoc(student, { active: false })).rejects.toMatchObject(
      denied,
    );
    await expect(
      updateDoc(student, {
        displayName: 'Sample Renamed',
        guardianUid: 'forged-uid',
      }),
    ).rejects.toMatchObject(denied);
    await renameStudent(
      adminSchool,
      fixtureAdminUid(school.id),
      student.id,
      ' Sample Renamed ',
    );
    expect((await getDocFromServer(metadata)).data()?.createdAt).toEqual(added);
    expect((await getDocFromServer(student)).data()).toEqual({
      displayName: 'Sample Renamed',
      active: true,
    });
    expect((await getDocFromServer(projection)).data()).toEqual({
      label: 'Sample R.',
      active: true,
    });
  } finally {
    await environment.withSecurityRulesDisabled(async (context) => {
      await Promise.all([
        deleteDoc(doc(context.firestore(), student.path)),
        deleteDoc(doc(context.firestore(), projection.path)),
        deleteDoc(doc(context.firestore(), metadata.path)),
      ]);
    });
  }
});

test('display accounts can read a single absent student name only while no current attendance or pickup exists', async () => {
  const [school, otherSchool] = sampleSchools;
  const client = (
    schoolId: string,
    role: (typeof accounts)[number]['role'],
    emailVerified = true,
  ) =>
    environment
      .authenticatedContext(
        accounts.find(
          (account) => account.schoolId === schoolId && account.role === role,
        )!.uid,
        { email_verified: emailVerified },
      )
      .firestore();
  const adminSchool = doc(client(school.id, 'ADMIN'), 'schools', school.id);
  const student = await createStudent(
    adminSchool,
    fixtureAdminUid(school.id),
    'Sample Absent Student',
    'Sample Preferred',
  );
  const display = client(school.id, 'DISPLAY');
  const displayStudent = doc(display, student.path);
  const denied = { code: 'permission-denied' };
  const day = schoolDayAt(Date.now());
  const schoolPath = ['schools', school.id];
  const paths = [
    [...schoolPath, 'attendanceDays', day, 'records', student.id],
    [...schoolPath, 'displayAttendanceDays', day, 'records', student.id],
    [...schoolPath, 'displayClockOutDays', day, 'records', student.id],
    [...schoolPath, 'pickupEstimateDays', day, 'records', student.id],
    [...schoolPath, 'activePickups', student.id],
  ];
  const markerPath = (db: ReturnType<typeof client>, path: string[]) =>
    doc(db, path.join('/'));

  try {
    expect((await getDocFromServer(displayStudent)).data()?.displayName).toBe(
      'Sample Absent Student',
    );
    for (const db of [
      environment.unauthenticatedContext().firestore(),
      client(otherSchool.id, 'DISPLAY'),
      client(school.id, 'DISPLAY', false),
      client(school.id, 'PARENT'),
    ]) {
      await expect(
        getDocFromServer(doc(db, student.path)),
      ).rejects.toMatchObject(denied);
    }
    await expect(
      getDocsFromServer(
        query(
          collection(display, 'schools', school.id, 'students'),
          where('active', '==', true),
        ),
      ),
    ).rejects.toMatchObject(denied);
    await expect(
      updateDoc(displayStudent, { displayName: 'Forged Name' }),
    ).rejects.toMatchObject(denied);

    for (const path of paths) {
      await environment.withSecurityRulesDisabled(async (context) => {
        await setDoc(markerPath(context.firestore(), path), { day });
      });
      await expect(getDocFromServer(displayStudent)).rejects.toMatchObject(
        denied,
      );
      await environment.withSecurityRulesDisabled(async (context) => {
        await deleteDoc(markerPath(context.firestore(), path));
      });
      expect((await getDocFromServer(displayStudent)).data()?.displayName).toBe(
        'Sample Absent Student',
      );
    }

    await setStudentActive(
      adminSchool,
      fixtureAdminUid(school.id),
      student.id,
      false,
    );
    await expect(getDocFromServer(displayStudent)).rejects.toMatchObject(
      denied,
    );
    await setStudentActive(
      adminSchool,
      fixtureAdminUid(school.id),
      student.id,
      true,
    );
    await environment.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), student.path), {
        privateField: 'synthetic',
      });
    });
    await expect(getDocFromServer(displayStudent)).rejects.toMatchObject(
      denied,
    );
  } finally {
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await Promise.all([
        deleteDoc(doc(db, student.path)),
        deleteDoc(doc(db, 'schools', school.id, 'displayRoster', student.id)),
        deleteDoc(
          doc(db, 'schools', school.id, 'studentRosterMetadata', student.id),
        ),
        ...paths.map((path) => deleteDoc(markerPath(db, path))),
      ]);
    });
  }
});

test('school staff share daily attendance and cannot forge its dates or transitions', async () => {
  const [school, foreignSchool] = sampleSchools;
  const client = (sid: string, role: (typeof accounts)[number]['role']) =>
    environment
      .authenticatedContext(
        accounts.find(
          (account) => account.schoolId === sid && account.role === role,
        )!.uid,
        { email_verified: true },
      )
      .firestore();
  const adminSchool = doc(client(school.id, 'ADMIN'), 'schools', school.id);
  const teacher = client(school.id, 'TEACHER');
  const teacherSchool = doc(teacher, 'schools', school.id);
  const adminUid = accounts.find(
    (account) => account.schoolId === school.id && account.role === 'ADMIN',
  )!.uid;
  const teacherUid = accounts.find(
    (account) => account.schoolId === school.id && account.role === 'TEACHER',
  )!.uid;
  const display = client(school.id, 'DISPLAY');
  const day = schoolDayAt(Date.now());
  const student = await createStudent(
    adminSchool,
    fixtureAdminUid(school.id),
    'Sample Attendance Student',
  );
  const teacherRecord = doc(
    teacherSchool,
    'attendanceDays',
    day,
    'records',
    student.id,
  );
  const adminRecord = doc(
    adminSchool,
    'attendanceDays',
    day,
    'records',
    student.id,
  );
  const denied = { code: 'permission-denied' };

  try {
    expect(
      (await getDocFromServer(doc(teacher, student.path))).data()?.displayName,
    ).toBe('Sample Attendance Student');
    await expect(
      saveAttendance(
        teacherSchool,
        day,
        student.id,
        'out',
        undefined,
        teacherUid,
      ),
    ).rejects.toThrow();
    await expect(
      saveAttendance(
        teacherSchool,
        '2000-01-01',
        student.id,
        'in',
        undefined,
        teacherUid,
      ),
    ).rejects.toMatchObject(denied);
    await expect(
      setDoc(teacherRecord, {
        firstClockInAt: serverTimestamp(),
        clockInAt: serverTimestamp(),
        clockOutAt: serverTimestamp(),
      }),
    ).rejects.toMatchObject(denied);
    for (const db of [
      client(school.id, 'PARENT'),
      client(school.id, 'DISPLAY'),
      client(foreignSchool.id, 'TEACHER'),
      environment.unauthenticatedContext().firestore(),
    ]) {
      const record = doc(db, teacherRecord.path);
      await expect(getDocFromServer(record)).rejects.toMatchObject(denied);
      await expect(
        setDoc(record, {
          firstClockInAt: serverTimestamp(),
          clockInAt: serverTimestamp(),
          clockOutAt: null,
        }),
      ).rejects.toMatchObject(denied);
    }
    await saveAttendance(
      adminSchool,
      day,
      student.id,
      'in',
      undefined,
      adminUid,
    );
    const initial = (await getDocFromServer(teacherRecord)).data()!;
    expect(initial.clockOutAt).toBeNull();
    const displayRecord = doc(
      display,
      'schools',
      school.id,
      'displayAttendanceDays',
      day,
      'records',
      student.id,
    );
    expect((await getDocFromServer(displayRecord)).data()).toEqual({
      status: 'checkedIn',
    });
    const displayTimes = doc(
      display,
      'schools',
      school.id,
      'displayClockOutDays',
      day,
      'records',
      student.id,
    );
    expect((await getDocFromServer(displayTimes)).data()).toEqual({
      clockInAt: initial.clockInAt,
    });
    await expect(
      getDocFromServer(doc(display, teacherRecord.path)),
    ).rejects.toMatchObject(denied);
    expect(
      (
        await getDocFromServer(
          doc(
            teacher,
            'schools',
            school.id,
            'displayAttendanceDays',
            day,
            'records',
            student.id,
          ),
        )
      ).data(),
    ).toEqual({ status: 'checkedIn' });
    await expect(
      updateDoc(adminRecord, { clockOutAt: serverTimestamp() }),
    ).rejects.toMatchObject(denied);
    await expect(
      updateDoc(teacherRecord, { firstClockInAt: serverTimestamp() }),
    ).rejects.toMatchObject(denied);
    await saveAttendance(
      teacherSchool,
      day,
      student.id,
      'out',
      {
        clockInAt: initial.clockInAt.toMillis(),
      },
      teacherUid,
    );
    const checkedOut = (await getDocFromServer(adminRecord)).data()!;
    expect(checkedOut.clockOutAt.toMillis()).toBeGreaterThanOrEqual(
      initial.clockInAt.toMillis(),
    );
    await expect(
      saveAttendance(
        teacherSchool,
        day,
        student.id,
        'out',
        {
          clockInAt: initial.clockInAt.toMillis(),
        },
        teacherUid,
      ),
    ).rejects.toThrow();
    await saveAttendance(
      teacherSchool,
      day,
      student.id,
      'in',
      {
        clockInAt: initial.clockInAt.toMillis(),
        clockOut: { at: checkedOut.clockOutAt.toMillis(), method: 'manual' },
      },
      teacherUid,
    );
    const returned = (await getDocFromServer(adminRecord)).data()!;
    expect(returned.firstClockInAt).toEqual(initial.firstClockInAt);
    expect(returned.clockOutAt).toBeNull();
    expect((await getDocFromServer(displayTimes)).data()).toEqual({
      clockInAt: returned.clockInAt,
      clockOutAt: checkedOut.clockOutAt,
    });
    expect(
      (
        await getDocFromServer(
          doc(
            teacher,
            'schools',
            school.id,
            'displayAttendanceDays',
            day,
            'records',
            student.id,
          ),
        )
      ).data(),
    ).toEqual({ status: 'checkedIn' });
  } finally {
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await Promise.all([
        deleteDoc(doc(db, teacherRecord.path)),
        deleteDoc(doc(db, student.path)),
        deleteDoc(doc(db, 'schools', school.id, 'displayRoster', student.id)),
        deleteDoc(
          doc(db, 'schools', school.id, 'studentRosterMetadata', student.id),
        ),
        deleteDoc(
          doc(
            db,
            'schools',
            school.id,
            'displayAttendanceDays',
            day,
            'records',
            student.id,
          ),
        ),
        deleteDoc(
          doc(
            db,
            'schools',
            school.id,
            'displayClockOutDays',
            day,
            'records',
            student.id,
          ),
        ),
      ]);
    });
  }
});

test('guardians and staff synchronize pickup requests without bypassing handoff checks', async () => {
  const [school] = sampleSchools;
  const client = (role: (typeof accounts)[number]['role']) => {
    const account = accounts.find(
      (candidate) =>
        candidate.schoolId === school.id && candidate.role === role,
    )!;
    return {
      uid: account.uid,
      db: environment
        .authenticatedContext(account.uid, { email_verified: true })
        .firestore(),
    };
  };
  const createGuardian = (suffix: string) => {
    const uid = `rules-pickup-guardian-${suffix}`;
    const email = `${uid}@example.test`;
    return {
      uid,
      email,
      db: environment
        .authenticatedContext(uid, { email, email_verified: false })
        .firestore(),
    };
  };
  const parent = createGuardian('a');
  const otherParent = createGuardian('b');
  const teacher = client('TEACHER');
  const display = client('DISPLAY');
  const admin = client('ADMIN');
  const adminSchool = doc(admin.db, 'schools', school.id);
  const parentSchool = doc(parent.db, 'schools', school.id);
  const otherParentSchool = doc(otherParent.db, 'schools', school.id);
  const teacherSchool = doc(teacher.db, 'schools', school.id);
  const displaySchool = doc(display.db, 'schools', school.id);
  const day = schoolDayAt(Date.now());
  const student = await createStudent(
    adminSchool,
    fixtureAdminUid(school.id),
    'Sample Pickup Student',
  );
  const lock = doc(parentSchool, 'activePickups', student.id);
  const attendance = doc(
    teacherSchool,
    'attendanceDays',
    day,
    'records',
    student.id,
  );
  const displayAttendance = doc(
    displaySchool,
    'displayAttendanceDays',
    day,
    'records',
    student.id,
  );
  const requestIds: string[] = [];

  try {
    for (const guardian of [
      { ...parent, schoolRef: parentSchool },
      { ...otherParent, schoolRef: otherParentSchool },
    ]) {
      await submitParentApplication(
        guardian.schoolRef,
        guardian.uid,
        'Sample Pickup Guardian',
        guardian.email,
        { email: '', phone: '000-000-0000' },
        undefined,
        { childNames: 'Sample Child' },
      );
      await linkParentStudent(adminSchool, guardian.uid, student.id, admin.uid);
    }
    const arrivalResults = await Promise.allSettled([
      submitPickupArrival(parentSchool, day, student.id, parent.uid),
      submitPickupArrival(otherParentSchool, day, student.id, otherParent.uid),
    ]);
    const successfulArrivals = arrivalResults.flatMap((result, index) =>
      result.status === 'fulfilled'
        ? [
            {
              requestId: result.value,
              guardian: index === 0 ? parent : otherParent,
            },
          ]
        : [],
    );
    expect(successfulArrivals).toHaveLength(1);
    const ignored = arrivalResults.find(
      (result) => result.status === 'rejected',
    );
    expect(ignored?.reason).toBeInstanceOf(PickupAlreadyHandledError);
    const successfulArrival = successfulArrivals[0];
    if (!successfulArrival)
      throw new Error('No guardian could register the pickup arrival.');
    const { requestId: arrivedId, guardian: arrivalGuardian } =
      successfulArrival;
    requestIds.push(arrivedId);
    const arrivalSchool =
      arrivalGuardian.uid === parent.uid ? parentSchool : otherParentSchool;
    const arrivedRequest = pickupRequestDocument(arrivalSchool, arrivedId);
    expect((await getDocFromServer(arrivedRequest)).data()).toMatchObject({
      day,
      studentId: student.id,
      guardianUid: arrivalGuardian.uid,
      status: 'arrived',
    });
    expect((await getDocFromServer(lock)).data()).toMatchObject({
      requestId: arrivedId,
      studentId: student.id,
      label: 'Sample S.',
      status: 'arrived',
    });
    await expect(
      submitPickupArrival(parentSchool, day, student.id, parent.uid),
    ).rejects.toThrow('An active pickup already exists');
    await expect(
      updateDoc(pickupRequestDocument(teacherSchool, arrivedId), {
        status: 'cancelled',
        cancelledAt: serverTimestamp(),
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
    const unauthorizedGuardian =
      arrivalGuardian.uid === parent.uid ? otherParent : parent;
    await expect(
      cancelPickupArrival(
        arrivalGuardian.uid === parent.uid ? otherParentSchool : parentSchool,
        student.id,
        arrivedId,
        unauthorizedGuardian.uid,
      ),
    ).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(
      deleteDoc(doc(teacherSchool, 'activePickups', student.id)),
    ).rejects.toMatchObject({
      code: 'permission-denied',
    });
    const forgedCancellation = writeBatch(arrivalSchool.firestore);
    forgedCancellation.update(arrivedRequest, {
      status: 'cancelled',
      cancelledAt: serverTimestamp(),
      completedAt: serverTimestamp(),
      completedBy: arrivalGuardian.uid,
    });
    forgedCancellation.delete(doc(arrivalSchool, 'activePickups', student.id));
    await expect(forgedCancellation.commit()).rejects.toMatchObject({
      code: 'permission-denied',
    });
    await cancelPickupArrival(
      arrivalGuardian.uid === parent.uid ? parentSchool : otherParentSchool,
      student.id,
      arrivedId,
      arrivalGuardian.uid,
    );
    expect((await getDocFromServer(arrivedRequest)).data()?.status).toBe(
      'cancelled',
    );
    expect((await getDocFromServer(lock)).exists()).toBe(false);

    const oldReport = pickupRequestDocument(
      parentSchool,
      'rejected-parent-report',
    );
    requestIds.push(oldReport.id);
    const reportState = {
      status: 'reported',
      parentCollectedAt: serverTimestamp(),
    };
    const createReport = writeBatch(parent.db);
    createReport.set(oldReport, {
      day,
      studentId: student.id,
      guardianUid: parent.uid,
      ...reportState,
    });
    createReport.set(lock, {
      day,
      studentId: student.id,
      requestId: oldReport.id,
      label: 'Sample S.',
      ...reportState,
    });
    await expect(createReport.commit()).rejects.toMatchObject({
      code: 'permission-denied',
    });
    expect((await getDocFromServer(lock)).exists()).toBe(false);

    const nextArrival = await submitPickupArrival(
      parentSchool,
      day,
      student.id,
      parent.uid,
    );
    requestIds.push(nextArrival);
    const nextRequest = pickupRequestDocument(parentSchool, nextArrival);
    const reportAfterArrival = writeBatch(parent.db);
    reportAfterArrival.update(nextRequest, reportState);
    reportAfterArrival.update(lock, reportState);
    await expect(reportAfterArrival.commit()).rejects.toMatchObject({
      code: 'permission-denied',
    });
    expect((await getDocFromServer(nextRequest)).data()?.status).toBe(
      'arrived',
    );

    await saveAttendance(
      teacherSchool,
      day,
      student.id,
      'in',
      undefined,
      teacher.uid,
    );
    const checkedIn = (await getDocFromServer(attendance)).data()!;
    const parentCheckout = writeBatch(parent.db);
    parentCheckout.update(nextRequest, {
      status: 'completed',
      completedBy: parent.uid,
      completedAt: serverTimestamp(),
    });
    parentCheckout.update(
      doc(parentSchool, 'attendanceDays', day, 'records', student.id),
      {
        clockOutAt: serverTimestamp(),
      },
    );
    parentCheckout.delete(lock);
    await expect(parentCheckout.commit()).rejects.toMatchObject({
      code: 'permission-denied',
    });
    expect((await getDocFromServer(attendance)).data()?.clockOutAt).toBeNull();
    await saveAttendance(
      teacherSchool,
      day,
      student.id,
      'out',
      { clockInAt: checkedIn.clockInAt.toMillis() },
      teacher.uid,
    );
    expect(
      (
        await getDocFromServer(
          pickupRequestDocument(teacherSchool, nextArrival),
        )
      ).data(),
    ).toMatchObject({ status: 'completed', completedBy: teacher.uid });
    expect((await getDocFromServer(lock)).exists()).toBe(false);
    expect((await getDocFromServer(displayAttendance)).data()).toEqual({
      status: 'pickedUp',
    });
  } finally {
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const schoolRef = doc(db, 'schools', school.id);
      const batch = writeBatch(db);
      batch.delete(doc(db, student.path));
      batch.delete(doc(schoolRef, 'displayRoster', student.id));
      batch.delete(doc(schoolRef, 'studentRosterMetadata', student.id));
      batch.delete(
        doc(schoolRef, 'members', parent.uid, 'studentRefs', student.id),
      );
      batch.delete(doc(schoolRef, 'members', parent.uid));
      batch.delete(
        doc(schoolRef, 'guardians', student.id, 'grants', parent.uid),
      );
      batch.delete(doc(schoolRef, 'parentApplications', parent.uid));
      batch.delete(doc(db, 'users', parent.uid));
      batch.delete(
        doc(schoolRef, 'members', otherParent.uid, 'studentRefs', student.id),
      );
      batch.delete(doc(schoolRef, 'members', otherParent.uid));
      batch.delete(
        doc(schoolRef, 'guardians', student.id, 'grants', otherParent.uid),
      );
      batch.delete(doc(schoolRef, 'parentApplications', otherParent.uid));
      batch.delete(doc(db, 'users', otherParent.uid));
      batch.delete(doc(schoolRef, 'activePickups', student.id));
      batch.delete(
        doc(schoolRef, 'attendanceDays', day, 'records', student.id),
      );
      batch.delete(
        doc(schoolRef, 'displayAttendanceDays', day, 'records', student.id),
      );
      batch.delete(
        doc(schoolRef, 'displayClockOutDays', day, 'records', student.id),
      );
      for (const requestId of requestIds)
        batch.delete(doc(schoolRef, 'pickupRequests', requestId));
      await batch.commit();
    });
  }
});

test('guardians share a server-timed countdown with only the school display, and checkout clears it', async () => {
  const [school, otherSchool] = sampleSchools;
  const staff = (schoolId: string, role: (typeof accounts)[number]['role']) => {
    const uid = accounts.find(
      (account) => account.schoolId === schoolId && account.role === role,
    )!.uid;
    const db = environment
      .authenticatedContext(uid, { email_verified: true })
      .firestore();
    return { uid, db, school: doc(db, 'schools', school.id) };
  };
  const admin = staff(school.id, 'ADMIN');
  const display = staff(school.id, 'DISPLAY');
  const otherDisplay = staff(otherSchool.id, 'DISPLAY');
  const teacher = staff(school.id, 'TEACHER');
  const guardians = [
    'rules-estimate-guardian-a',
    'rules-estimate-guardian-b',
  ].map((uid) => {
    const email = `${uid}@example.test`;
    const db = environment
      .authenticatedContext(uid, { email, email_verified: false })
      .firestore();
    return { uid, email, school: doc(db, 'schools', school.id) };
  });
  const [primary, secondary] = guardians;
  const student = await createStudent(
    admin.school,
    admin.uid,
    'Sample Estimate Student',
  );
  const day = schoolDayAt(Date.now());
  const requestIds: string[] = [];
  const tv = pickupEstimateDocument(display.school, day, student.id);
  const own = pickupEstimateDocument(primary.school, day, student.id);
  const owner = pickupEstimateOwnerDocument(primary.school, day, student.id);
  const teacherRecord = doc(
    teacher.school,
    'attendanceDays',
    day,
    'records',
    student.id,
  );
  const deny = { code: 'permission-denied' };
  let pickupStates: ReadonlyMap<string, ParentPickupState> | undefined;
  let stopPickupStates: (() => void) | undefined;
  let stopOwnEstimates: (() => void) | undefined;

  try {
    await expect(
      submitPickupEstimate(primary.school, day, student.id, primary.uid, 5),
    ).rejects.toMatchObject(deny);
    for (const guardian of guardians) {
      await submitParentApplication(
        guardian.school,
        guardian.uid,
        'Sample Estimate Guardian',
        guardian.email,
        { email: '', phone: '000-000-0000' },
        undefined,
        { childNames: 'Sample Child' },
      );
      await linkParentStudent(
        admin.school,
        guardian.uid,
        student.id,
        admin.uid,
        guardian === primary
          ? { relationship: 'father', relationshipNote: '' }
          : { relationship: 'mother', relationshipNote: '' },
      );
    }
    await expect(
      submitPickupEstimate(
        primary.school,
        '2000-01-01',
        student.id,
        primary.uid,
        5,
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      setDoc(own, { minutes: 5, submittedAt: Timestamp.fromMillis(0) }),
    ).rejects.toMatchObject(deny);
    await expect(
      setDoc(own, {
        minutes: 5,
        submittedAt: serverTimestamp(),
        guardianUid: primary.uid,
      }),
    ).rejects.toMatchObject(deny);
    await expect(
      submitPickupEstimate(primary.school, day, student.id, primary.uid, 0),
    ).rejects.toMatchObject(deny);
    await expect(
      submitPickupEstimate(display.school, day, student.id, display.uid, 5),
    ).rejects.toMatchObject(deny);
    await expect(
      getDocFromServer(
        pickupEstimateDocument(otherDisplay.school, day, student.id),
      ),
    ).rejects.toMatchObject(deny);
    await expect(getDocsFromServer(own.parent)).rejects.toMatchObject(deny);

    await submitPickupEstimate(primary.school, day, student.id, primary.uid, 5);
    const initial = (await getDocsFromServer(tv.parent)).docs
      .find(({ id }) => id === student.id)
      ?.data();
    expect(initial).toEqual({
      minutes: 5,
      submittedAt: expect.any(Timestamp),
      claimed: true,
      relationship: 'father',
      relationshipNote: '',
    });
    // An estimate must match the submitter's grant and exclude their identity.
    for (const change of [
      { relationship: 'mother' },
      { relationshipNote: 'sample' },
      { guardianName: 'Sample' },
    ]) {
      await expect(
        setDoc(own, { ...initial, submittedAt: serverTimestamp(), ...change }),
      ).rejects.toMatchObject(deny);
    }
    expect(
      (
        await getDocFromServer(
          pickupEstimateDocument(secondary.school, day, student.id),
        )
      ).data(),
    ).toEqual(initial);
    await expect(
      submitPickupEstimate(
        secondary.school,
        day,
        student.id,
        secondary.uid,
        10,
      ),
    ).rejects.toBeInstanceOf(PickupAlreadyHandledError);
    expect((await getDocFromServer(tv)).data()).toEqual(initial);
    const foreignEstimate = pickupEstimateDocument(
      secondary.school,
      day,
      student.id,
    );
    await expect(
      setDoc(foreignEstimate, {
        minutes: 60,
        submittedAt: serverTimestamp(),
        claimed: true,
      }),
    ).rejects.toMatchObject(deny);
    for (const account of [secondary, display]) {
      await expect(
        getDocFromServer(
          pickupEstimateOwnerDocument(account.school, day, student.id),
        ),
      ).rejects.toMatchObject(deny);
    }
    let ownIds: ReadonlySet<string> | undefined;
    stopOwnEstimates = watchOwnPickupEstimates(
      primary.school,
      day,
      primary.uid,
      (ids) => {
        ownIds = ids;
      },
      () => {
        ownIds = undefined;
      },
    );
    await expect.poll(() => ownIds?.has(student.id)).toBe(true);
    await submitPickupEstimate(
      primary.school,
      day,
      student.id,
      primary.uid,
      10,
    );
    expect((await getDocFromServer(tv)).data()).toMatchObject({
      minutes: 10,
      relationship: 'father',
    });
    expect((await getDocFromServer(own)).data()).toMatchObject({ minutes: 10 });
    stopPickupStates = watchParentPickupStates(
      primary.school,
      primary.uid,
      day,
      (states) => {
        pickupStates = states;
      },
      () => {
        pickupStates = undefined;
      },
    );
    const arrival = await submitPickupArrival(
      primary.school,
      day,
      student.id,
      primary.uid,
    );
    requestIds.push(arrival);
    await expect
      .poll(() => pickupStates?.get(student.id)?.status)
      .toBe('arrived');

    await expect(
      setDoc(own, { minutes: 15, submittedAt: serverTimestamp() }),
    ).rejects.toMatchObject(deny);
    await expect(
      submitPickupEstimate(
        secondary.school,
        day,
        student.id,
        secondary.uid,
        15,
      ),
    ).rejects.toBeInstanceOf(PickupAlreadyHandledError);
    await expect(
      submitPickupEstimate(primary.school, day, student.id, primary.uid, 0),
    ).rejects.toMatchObject(deny);
    expect((await getDocFromServer(tv)).data()).toMatchObject({ minutes: 10 });
    expect(
      (
        await getDocFromServer(doc(display.school, 'activePickups', student.id))
      ).data()?.status,
    ).toBe('arrived');

    await submitPickupEstimate(
      primary.school,
      day,
      student.id,
      primary.uid,
      15,
    );
    await expect
      .poll(() => pickupStates?.get(student.id))
      .toMatchObject({
        status: undefined,
        requestId: arrival,
      });
    const updatedEstimate = (await getDocFromServer(tv)).data();
    expect(updatedEstimate).toMatchObject({
      minutes: 15,
      submittedAt: expect.any(Timestamp),
    });
    expect(
      (
        await getDocFromServer(pickupRequestDocument(primary.school, arrival))
      ).data(),
    ).toMatchObject({
      status: 'cancelled',
      cancelledAt: updatedEstimate?.submittedAt,
    });
    expect(
      (
        await getDocFromServer(doc(display.school, 'activePickups', student.id))
      ).exists(),
    ).toBe(false);
    const secondArrival = await submitPickupArrival(
      primary.school,
      day,
      student.id,
      primary.uid,
    );
    requestIds.push(secondArrival);
    await expect
      .poll(() => pickupStates?.get(student.id))
      .toMatchObject({
        status: 'arrived',
        requestId: secondArrival,
      });
    // An existing report from an older client still needs a staff checkout.
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const batch = writeBatch(db);
      const priorReport = {
        status: 'reported',
        parentCollectedAt: Timestamp.now(),
      };
      batch.update(
        doc(db, 'schools', school.id, 'pickupRequests', secondArrival),
        priorReport,
      );
      batch.update(
        doc(db, 'schools', school.id, 'activePickups', student.id),
        priorReport,
      );
      await batch.commit();
    });
    await expect(
      submitPickupEstimate(primary.school, day, student.id, primary.uid, 20),
    ).rejects.toThrow('The active pickup cannot be changed.');
    expect((await getDocFromServer(tv)).data()).toEqual(updatedEstimate);
    await expect(
      deleteDoc(pickupEstimateDocument(teacher.school, day, student.id)),
    ).rejects.toMatchObject(deny);

    await saveAttendance(
      teacher.school,
      day,
      student.id,
      'in',
      undefined,
      teacher.uid,
    );
    const clockInAt = (await getDocFromServer(teacherRecord))
      .data()!
      .clockInAt.toMillis();
    await expect(
      updateDoc(teacherRecord, { clockOutAt: serverTimestamp() }),
    ).rejects.toMatchObject(deny);
    await saveAttendance(
      admin.school,
      day,
      student.id,
      'out',
      { clockInAt },
      admin.uid,
    );
    expect(
      (
        await getDocFromServer(
          pickupRequestDocument(admin.school, secondArrival),
        )
      ).data(),
    ).toMatchObject({ status: 'completed', completedBy: admin.uid });
    expect((await getDocFromServer(tv)).exists()).toBe(false);
    expect((await getDocFromServer(owner)).exists()).toBe(false);
    await expect(
      submitPickupEstimate(primary.school, day, student.id, primary.uid, 5),
    ).rejects.toMatchObject(deny);
    const clockOutAt = (await getDocFromServer(teacherRecord))
      .data()!
      .clockOutAt.toMillis();
    await saveAttendance(
      teacher.school,
      day,
      student.id,
      'in',
      {
        clockInAt,
        clockOut: { at: clockOutAt, method: 'manual' },
      },
      teacher.uid,
    );
    const concurrent = await Promise.allSettled(
      guardians.map(({ school: parentSchool, uid }, index) =>
        submitPickupEstimate(parentSchool, day, student.id, uid, 5 + index * 5),
      ),
    );
    const successes = concurrent.filter(
      (result) => result.status === 'fulfilled',
    );
    const conflicts = concurrent.filter(
      (result) => result.status === 'rejected',
    );
    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].reason).toBeInstanceOf(PickupAlreadyHandledError);
    expect((await getDocFromServer(tv)).data()?.minutes).toBe(
      5 + concurrent.indexOf(successes[0]) * 5,
    );
  } finally {
    stopPickupStates?.();
    stopOwnEstimates?.();
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const schoolRef = doc(db, 'schools', school.id);
      const batch = writeBatch(db);
      for (const path of [
        tv.path,
        owner.path,
        teacherRecord.path,
        student.path,
      ])
        batch.delete(doc(db, path));
      batch.delete(doc(schoolRef, 'activePickups', student.id));
      for (const id of requestIds)
        batch.delete(doc(schoolRef, 'pickupRequests', id));
      batch.delete(doc(schoolRef, 'displayRoster', student.id));
      batch.delete(doc(schoolRef, 'studentRosterMetadata', student.id));
      batch.delete(
        doc(schoolRef, 'displayAttendanceDays', day, 'records', student.id),
      );
      batch.delete(
        doc(schoolRef, 'displayClockOutDays', day, 'records', student.id),
      );
      for (const { uid } of guardians) {
        batch.delete(doc(db, 'users', uid));
        batch.delete(doc(schoolRef, 'parentApplications', uid));
        batch.delete(doc(schoolRef, 'members', uid));
        batch.delete(doc(schoolRef, 'members', uid, 'studentRefs', student.id));
        batch.delete(doc(schoolRef, 'guardians', student.id, 'grants', uid));
      }
      await batch.commit();
    });
  }
});

test('only the school admin can approve applications and grant children to unverified parent accounts', async () => {
  const [school, otherSchool] = sampleSchools;
  const schoolId = school.id;
  const parents = ['rules-new-guardian-a', 'rules-new-guardian-b'];
  const [first, second] = parents;
  const loginEmail = (uid: string) => `${uid}@example.test`;
  const parentClient = (uid: string) =>
    environment
      .authenticatedContext(uid, {
        email: loginEmail(uid),
        email_verified: false,
      })
      .firestore();
  const [firstDb, secondDb] = parents.map((uid) => parentClient(uid));
  const adminUid = (sid: string) =>
    accounts.find(
      (account) => account.schoolId === sid && account.role === 'ADMIN',
    )!.uid;
  const reviewerUid = adminUid(schoolId);
  const admin = (uid: string, verified = true) =>
    environment
      .authenticatedContext(uid, { email_verified: verified })
      .firestore();
  const adminDb = admin(reviewerUid);
  const otherAdmin = admin(adminUid(otherSchool.id));
  const application = (db: typeof firstDb, uid: string) =>
    doc(db, 'schools', schoolId, 'parentApplications', uid);
  const studentId = extraStudents[1].id;
  const anotherStudentId = extraStudents[2].id;
  const replacementId = extraStudents[3].id;
  const deny = { code: 'permission-denied' };

  try {
    await expect(
      submitParentApplication(
        doc(
          environment.unauthenticatedContext().firestore(),
          'schools',
          schoolId,
        ),
        first,
        'Sample guardian A',
        loginEmail(first),
        { email: '', phone: '000-000-0000' },
        undefined,
        { childNames: 'Sample Child' },
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      setDoc(application(firstDb, first), {
        displayName: 'Sample guardian A',
        email: loginEmail(second),
        submittedAt: serverTimestamp(),
        status: 'pending',
      }),
    ).rejects.toMatchObject(deny);
    await submitParentApplication(
      doc(firstDb, 'schools', schoolId),
      first,
      'Sample guardian A',
      loginEmail(first),
      { email: '', phone: '000-000-0000' },
      undefined,
      { childNames: 'Sample Child' },
    );
    await submitParentApplication(
      doc(secondDb, 'schools', schoolId),
      second,
      'Sample guardian B',
      loginEmail(second),
      { email: '', phone: '000-000-0000' },
      undefined,
      { childNames: 'Sample Child' },
    );
    const initial = (
      await getDocFromServer(application(adminDb, first))
    ).data();
    expect(initial).toMatchObject({
      email: loginEmail(first),
      status: 'pending',
    });
    await submitParentApplication(
      doc(firstDb, 'schools', schoolId),
      first,
      'Sample guardian retried',
      loginEmail(first),
      { email: '', phone: '000-000-0000' },
      undefined,
      { childNames: 'Sample Child' },
    );
    expect(
      (await getDocFromServer(application(adminDb, first))).data(),
    ).toEqual(initial);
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
      linkParentStudent(
        doc(otherAdmin, 'schools', schoolId),
        first,
        studentId,
        adminUid(otherSchool.id),
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      linkParentStudent(
        doc(firstDb, 'schools', schoolId),
        first,
        studentId,
        reviewerUid,
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      getDocFromServer(application(admin(reviewerUid, false), first)),
    ).rejects.toMatchObject(deny);
    await expect(
      updateDoc(application(firstDb, first), {
        status: 'linked',
        reviewedAt: serverTimestamp(),
        reviewedBy: reviewerUid,
        firstStudentId: studentId,
      }),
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
        reviewerUid,
      ),
    ).rejects.toThrow('Parent or student is missing.');
    await expect(
      linkParentStudent(
        doc(adminDb, 'schools', schoolId),
        first,
        studentId,
        'forged-reviewer',
      ),
    ).rejects.toMatchObject(deny);
    expect(
      (await getDocFromServer(application(adminDb, first))).data()?.status,
    ).toBe('pending');

    await linkParentStudent(
      doc(adminDb, 'schools', schoolId),
      first,
      studentId,
      reviewerUid,
    );
    await linkParentStudent(
      doc(adminDb, 'schools', schoolId),
      first,
      anotherStudentId,
      reviewerUid,
    );
    await linkParentStudent(
      doc(adminDb, 'schools', schoolId),
      second,
      studentId,
      reviewerUid,
    );
    expect(
      (await getDocFromServer(application(adminDb, first))).data(),
    ).toMatchObject({
      status: 'linked',
      reviewedBy: reviewerUid,
      firstStudentId: studentId,
    });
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

    const adminSchool = doc(adminDb, 'schools', schoolId);
    await expect(
      deleteDoc(doc(adminSchool, 'members', first, 'studentRefs', studentId)),
    ).rejects.toMatchObject(deny);
    await expect(
      deleteDoc(doc(adminSchool, 'guardians', studentId, 'grants', first)),
    ).rejects.toMatchObject(deny);
    await expect(
      changeParentStudent(
        doc(firstDb, 'schools', schoolId),
        first,
        first,
        studentId,
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      changeParentStudent(
        doc(otherAdmin, 'schools', schoolId),
        adminUid(otherSchool.id),
        first,
        studentId,
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      changeParentStudent(
        adminSchool,
        reviewerUid,
        first,
        anotherStudentId,
        'missing-student',
      ),
    ).rejects.toThrow('The student links changed');
    expect(
      await readParentChildren(doc(firstDb, 'schools', schoolId), [
        anotherStudentId,
      ]),
    ).toHaveLength(1);

    await changeParentStudent(
      adminSchool,
      reviewerUid,
      first,
      anotherStudentId,
      replacementId,
    );
    expect(
      await readParentChildren(doc(firstDb, 'schools', schoolId), [
        anotherStudentId,
        replacementId,
      ]),
    ).toEqual([{ id: replacementId, name: expect.any(String) }]);

    await changeParentStudent(adminSchool, reviewerUid, first, studentId);
    expect(
      await readParentChildren(doc(firstDb, 'schools', schoolId), [studentId]),
    ).toHaveLength(0);
    expect(
      await readParentChildren(doc(secondDb, 'schools', schoolId), [studentId]),
    ).toHaveLength(1);
    await changeParentStudent(adminSchool, reviewerUid, first, replacementId);
    const ownLinks = collection(
      firstDb,
      'schools',
      schoolId,
      'members',
      first,
      'studentRefs',
    );
    expect((await getDocsFromServer(ownLinks)).size).toBe(0);
    await linkParentStudent(adminSchool, first, studentId, reviewerUid);
    expect(
      (await getDocsFromServer(ownLinks)).docs.map(({ id }) => id),
    ).toEqual([studentId]);
  } finally {
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const batch = writeBatch(db);
      for (const uid of parents) {
        batch.delete(doc(db, 'users', uid));
        batch.delete(application(db, uid));
        const member = doc(db, 'schools', schoolId, 'members', uid);
        batch.delete(member);
        for (const id of [studentId, anotherStudentId, replacementId]) {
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
