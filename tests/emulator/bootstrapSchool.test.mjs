import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { afterAll, expect, test } from 'vitest';
import {
  bootstrapProblem,
  bootstrapSchool,
  connection,
  schoolId,
} from '../../scripts/bootstrap-school.mjs';

const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? '';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '';
const isolatedEmulator =
  /^127\.0\.0\.1:\d+$/.test(firestoreHost) &&
  /^127\.0\.0\.1:\d+$/.test(authHost) &&
  !firestoreHost.endsWith(':8080');
const projectId = `demo-sunflower-bootstrap-${randomUUID().slice(0, 8)}`;
const app = initializeApp({ projectId }, projectId);

// Synthetic accounts only.
const plan = {
  schoolName: 'Synthetic Sunflower',
  admin: { email: 'first.admin@example.test', displayName: 'Sample Admin' },
  display: { email: 'tv.screen@example.test', displayName: 'Sample TV' },
};

afterAll(async () => {
  if (isolatedEmulator) {
    await getFirestore(app).recursiveDelete(
      getFirestore(app).collection('schools').doc(schoolId),
    );
    const auth = getAuth(app);
    for (const { email } of [plan.admin, plan.display])
      await auth
        .getUserByEmail(email)
        .then(({ uid }) => auth.deleteUser(uid))
        .catch(() => undefined);
  }
  await deleteApp(app);
});

test('the setup file needs a school name and two distinct named accounts', () => {
  expect(bootstrapProblem(plan)).toBeUndefined();
  expect(bootstrapProblem({ ...plan, schoolName: ' ' })).toBe('schoolName');
  expect(
    bootstrapProblem({ ...plan, admin: { ...plan.admin, email: 'nobody' } }),
  ).toBe('admin.email');
  expect(
    bootstrapProblem({
      ...plan,
      display: { ...plan.display, email: 'FIRST.ADMIN@example.test' },
    }),
  ).toBe('display.email');
});

test('a real project must match the service account; emulators stay local', () => {
  const account = { project_id: 'sunflower-release' };
  expect(() => connection({}, undefined)).toThrow(/service account/);
  expect(() => connection({ FIREBASE_PROJECT_ID: 'other' }, account)).toThrow(
    /service account/,
  );
  expect(() =>
    connection(
      {
        FIREBASE_PROJECT_ID: 'demo-x',
        FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
        FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      },
      undefined,
    ),
  ).toThrow(/loopback/);
  expect(() =>
    connection(
      {
        FIREBASE_PROJECT_ID: 'sunflower-release',
        FIRESTORE_EMULATOR_HOST: '127.0.0.1:8282',
        FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9299',
      },
      undefined,
    ),
  ).toThrow(/demo-/);
});

test.skipIf(!isolatedEmulator)(
  'sets up the school, administrator and display once, and never overwrites',
  async () => {
    const links = await bootstrapSchool({ projectId }, plan);
    expect(links.map(({ role, email }) => [role, email])).toEqual([
      ['ADMIN', plan.admin.email],
      ['DISPLAY', plan.display.email],
    ]);
    expect(links.every(({ link }) => link.includes('resetPassword'))).toBe(
      true,
    );

    const auth = getAuth(app);
    const db = getFirestore(app);
    const school = db.collection('schools').doc(schoolId);
    expect((await school.get()).data()).toEqual({
      name: 'Synthetic Sunflower',
      timezone: 'America/Los_Angeles',
      active: true,
      parentEnrollmentOpen: true,
    });
    for (const [role, account] of [
      ['ADMIN', plan.admin],
      ['DISPLAY', plan.display],
    ]) {
      const user = await auth.getUserByEmail(account.email);
      expect(user.emailVerified).toBe(true);
      expect(user.passwordHash).toBeUndefined();
      expect(
        (await school.collection('members').doc(user.uid).get()).data(),
      ).toEqual({ role, displayName: account.displayName, active: true });
    }

    await expect(bootstrapSchool({ projectId }, plan)).rejects.toThrow(
      /already exists/,
    );
    expect(
      (await school.collection('members').get()).docs.map(
        (member) => member.data().role,
      ),
    ).toHaveLength(2);
  },
);
