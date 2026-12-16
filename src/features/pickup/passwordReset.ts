import { FirebaseError } from 'firebase/app';
import { sendPasswordResetEmail, type Auth } from 'firebase/auth';

export async function requestPasswordReset(auth: Auth, email: string) {
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'auth/user-not-found')
      return;
    throw error;
  }
}
