import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteApp } from 'firebase/app';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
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
} from '../../src/features/admin/studentRoster';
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
  const student = await createStudent(adminSchool, ' Sample Roster Student ');
  const projection = doc(tvRoster, student.id);
  const denied = { code: 'permission-denied' };

  try {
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
    await expect(getDocFromServer(doc(tv, student.path))).rejects.toMatchObject(
      denied,
    );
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
    await renameStudent(adminSchool, student.id, ' Sample Renamed ');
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
  const student = await createStudent(adminSchool, 'Sample Attendance Student');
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
  const student = await createStudent(adminSchool, 'Sample Pickup Student');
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
  const student = await createStudent(admin.school, 'Sample Estimate Student');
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
      );
      await linkParentStudent(
        admin.school,
        guardian.uid,
        student.id,
        admin.uid,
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
    });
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
    expect((await getDocFromServer(tv)).data()).toMatchObject({ minutes: 10 });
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
    );
    await submitParentApplication(
      doc(secondDb, 'schools', schoolId),
      second,
      'Sample guardian B',
      loginEmail(second),
      { email: '', phone: '000-000-0000' },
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
    ).rejects.toMatchObject(deny);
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
      changeParentStudent(doc(firstDb, 'schools', schoolId), first, studentId),
    ).rejects.toMatchObject(deny);
    await expect(
      changeParentStudent(
        doc(otherAdmin, 'schools', schoolId),
        first,
        studentId,
      ),
    ).rejects.toMatchObject(deny);
    await expect(
      changeParentStudent(
        adminSchool,
        first,
        anotherStudentId,
        'missing-student',
      ),
    ).rejects.toMatchObject(deny);
    expect(
      await readParentChildren(doc(firstDb, 'schools', schoolId), [
        anotherStudentId,
      ]),
    ).toHaveLength(1);

    await changeParentStudent(
      adminSchool,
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

    await changeParentStudent(adminSchool, first, studentId);
    expect(
      await readParentChildren(doc(firstDb, 'schools', schoolId), [studentId]),
    ).toHaveLength(0);
    expect(
      await readParentChildren(doc(secondDb, 'schools', schoolId), [studentId]),
    ).toHaveLength(1);
    await changeParentStudent(adminSchool, first, replacementId);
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
