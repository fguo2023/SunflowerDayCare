import {
  confirmPasswordReset,
  verifyPasswordResetCode,
  type Auth,
} from 'firebase/auth';
import { firebaseEmulator } from '../../config/firebaseEmulator';

export async function resetAdminPassword(
  auth: Auth,
  link: string,
  originalEmail: string,
  password: string,
) {
  const url = new URL(link);
  const code = url.searchParams.get('oobCode');
  if (
    url.origin !==
      `http://${firebaseEmulator.host}:${firebaseEmulator.authPort}` ||
    url.pathname !== '/emulator/action' ||
    url.searchParams.get('mode') !== 'resetPassword' ||
    !code ||
    password.length < 6
  ) {
    throw new Error('Invalid local reset link or password.');
  }
  const email = await verifyPasswordResetCode(auth, code);
  if (email.toLowerCase() !== originalEmail.trim().toLowerCase()) {
    throw new Error('The reset link belongs to a different email.');
  }
  await confirmPasswordReset(auth, code, password);
}
