import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { deleteApp as deleteClient } from 'firebase/app';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { expect, test } from 'vitest';
import { generateAdminRecoveryLink } from '../../scripts/recover-admin.mjs';
import { createEmulatorClient } from '../../src/config/firebaseEmulator';
import { resetAdminPassword } from '../../src/features/admin/adminRecovery';

const isolated = [
  process.env.FIREBASE_AUTH_EMULATOR_HOST,
  process.env.FIRESTORE_EMULATOR_HOST,
].every((endpoint) => /^127\.0\.0\.1:\d+$/.test(endpoint ?? ''));

test.skipIf(!isolated)(
  'the owner can recover only the verified original email of an active administrator',
  async () => {
    const id = randomUUID();
    const projectId = 'demo-sunflower-connect';
    const app = initializeApp({ projectId }, `recovery-test-${id}`);
    const auth = getAuth(app);
    const db = getFirestore(app);
    const client = createEmulatorClient(`recovery-client-${id}`);
    const school = db.collection('schools').doc(`recovery-${id}`);
    const email = `admin-recovery-${id}@example.test`;
    const otherEmail = `changed-${id}@example.test`;
    const oldPassword = 'synthetic-old-password';
    const newPassword = 'synthetic-new-password';
    const user = await auth.createUser({
      email,
      password: oldPassword,
      emailVerified: true,
    });
    const member = school.collection('members').doc(user.uid);
    const record = { schoolId: school.id, uid: user.uid, originalEmail: email };
    try {
      await school.set({ active: true });
      await member.set({ role: 'ADMIN', active: true });
      await expect(
        generateAdminRecoveryLink({ ...record, originalEmail: otherEmail }),
      ).rejects.toThrow();
      await expect(
        generateAdminRecoveryLink({ ...record, schoolId: 'unrelated-school' }),
      ).rejects.toThrow();
      await expect(
        generateAdminRecoveryLink({ ...record, uid: 'missing-user' }),
      ).rejects.toThrow();
      await member.update({ role: 'TEACHER' });
      await expect(generateAdminRecoveryLink(record)).rejects.toThrow();
      await member.update({ role: 'ADMIN', active: false });
      await expect(generateAdminRecoveryLink(record)).rejects.toThrow();
      await member.update({ active: true });
      await auth.updateUser(user.uid, { disabled: true });
      await expect(generateAdminRecoveryLink(record)).rejects.toThrow();
      await auth.updateUser(user.uid, {
        disabled: false,
        email: otherEmail,
        emailVerified: true,
      });
      await expect(generateAdminRecoveryLink(record)).rejects.toThrow();
      await auth.updateUser(user.uid, { email, emailVerified: false });
      await expect(generateAdminRecoveryLink(record)).rejects.toThrow();
      await auth.updateUser(user.uid, { emailVerified: true });

      const link = await generateAdminRecoveryLink(record);
      await expect(
        resetAdminPassword(client.auth, link, otherEmail, newPassword),
      ).rejects.toThrow();
      await expect(
        resetAdminPassword(
          client.auth,
          'https://example.test/reset',
          email,
          newPassword,
        ),
      ).rejects.toThrow();
      await resetAdminPassword(client.auth, link, email, newPassword);
      await expect(
        resetAdminPassword(client.auth, link, email, oldPassword),
      ).rejects.toThrow();
      await expect(
        signInWithEmailAndPassword(client.auth, email, oldPassword),
      ).rejects.toThrow();
      const result = await signInWithEmailAndPassword(
        client.auth,
        email,
        newPassword,
      );
      expect(result.user.uid).toBe(user.uid);
      expect((await member.get()).data()).toMatchObject({
        role: 'ADMIN',
        active: true,
      });
    } finally {
      await signOut(client.auth);
      await auth.deleteUser(user.uid);
      await member.delete();
      await school.delete();
      await deleteClient(client.app);
      await deleteApp(app);
    }
  },
);
