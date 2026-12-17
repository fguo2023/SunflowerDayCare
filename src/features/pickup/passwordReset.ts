import { FirebaseError } from 'firebase/app';
import { sendPasswordResetEmail, type Auth } from 'firebase/auth';
import { teacherLoginEmail } from '../admin/teacherAccess';

export async function requestPasswordReset(auth: Auth, email: string) {
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'auth/user-not-found')
      return;
    throw error;
  }
}

export async function requestTeacherPasswordReset(
  auth: Auth,
  schoolId: string,
  username: string,
) {
  await requestPasswordReset(auth, await teacherLoginEmail(schoolId, username));
}
