import { randomUUID } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  confirmPasswordReset,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  initializeAuth,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { afterAll, expect, test } from 'vitest';
import { firebaseEmulator } from '../../src/config/firebaseEmulator';
import { teacherLoginEmail } from '../../src/features/admin/teacherAccess';
import {
  requestPasswordReset,
  requestTeacherPasswordReset,
} from '../../src/features/pickup/passwordReset';

const host =
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??
  `${firebaseEmulator.host}:${firebaseEmulator.authPort}`;
const app = initializeApp(
  { projectId: firebaseEmulator.projectId, apiKey: 'demo-emulator-only' },
  `password-reset-${randomUUID()}`,
);
const auth = initializeAuth(app);
connectAuthEmulator(auth, `http://${host}`, { disableWarnings: true });

afterAll(async () => {
  if (auth.currentUser) await deleteUser(auth.currentUser);
  await deleteApp(app);
});

test('a parent can use the generated link to reset and sign in with a new password', async () => {
  const email = `reset-${randomUUID()}@example.test`;
  const oldPassword = 'synthetic-old-password';
  const newPassword = 'synthetic-new-password';
  await createUserWithEmailAndPassword(auth, email, oldPassword);
  await signOut(auth);

  await requestPasswordReset(auth, email);
  const response = await fetch(
    `http://${host}/emulator/v1/projects/${firebaseEmulator.projectId}/oobCodes`,
  );
  expect(response.ok).toBe(true);
  const data: {
    oobCodes: { email: string; requestType: string; oobCode: string }[];
  } = await response.json();
  const reset = data.oobCodes.find(
    (code) => code.email === email && code.requestType === 'PASSWORD_RESET',
  );
  expect(reset).toBeDefined();
  if (!reset) throw new Error('The emulator did not generate a reset code.');

  await confirmPasswordReset(auth, reset.oobCode, newPassword);
  await expect(
    signInWithEmailAndPassword(auth, email, oldPassword),
  ).rejects.toThrow();
  const result = await signInWithEmailAndPassword(auth, email, newPassword);
  expect(result.user.email).toBe(email);

  await expect(
    requestPasswordReset(auth, `unknown-${randomUUID()}@example.test`),
  ).resolves.toBeUndefined();
});

test('a username-based teacher can reset using the local emulator link', async () => {
  const schoolId = 'school-01';
  const username = `teacher-${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const email = await teacherLoginEmail(schoolId, username);
  const oldPassword = 'synthetic-old-password';
  const newPassword = 'synthetic-new-password';
  await createUserWithEmailAndPassword(auth, email, oldPassword);
  await signOut(auth);

  await requestTeacherPasswordReset(auth, schoolId, username.toUpperCase());
  const response = await fetch(
    `http://${host}/emulator/v1/projects/${firebaseEmulator.projectId}/oobCodes`,
  );
  expect(response.ok).toBe(true);
  const data: {
    oobCodes: { email: string; requestType: string; oobCode: string }[];
  } = await response.json();
  const reset = data.oobCodes.find(
    (code) => code.email === email && code.requestType === 'PASSWORD_RESET',
  );
  if (!reset) throw new Error('The emulator did not generate a reset code.');
  await confirmPasswordReset(auth, reset.oobCode, newPassword);
  await expect(
    signInWithEmailAndPassword(auth, email, oldPassword),
  ).rejects.toThrow();
  await expect(
    signInWithEmailAndPassword(auth, email, newPassword),
  ).resolves.toMatchObject({ user: { email } });
  await expect(
    requestTeacherPasswordReset(
      auth,
      schoolId,
      `unknown-${randomUUID().slice(0, 8)}`,
    ),
  ).resolves.toBeUndefined();
  await expect(
    requestTeacherPasswordReset(auth, schoolId, 'invalid!'),
  ).rejects.toThrow();
});
