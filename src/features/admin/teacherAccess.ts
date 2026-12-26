import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signOut,
  updatePassword,
  type Auth,
} from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import {
  deleteField,
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { createEmulatorClient } from '../../config/firebaseEmulator';
import { linkRecoveryAccount, type RecoveryTarget } from './teacherRecovery';
import { writeManagementActivity } from './managementActivity';

const domain = 'teacher.sunflower.invalid';
const usernamePattern = /^[a-z0-9][a-z0-9_-]{2,31}$/;

export class TeacherUsernameTakenError extends Error {}

export function normalizeTeacherUsername(username: string) {
  const normalized = username.trim().toLowerCase();
  if (!usernamePattern.test(normalized))
    throw new Error('Invalid teacher username.');
  return normalized;
}

export async function teacherLoginEmail(schoolId: string, username: string) {
  const normalized = normalizeTeacherUsername(username);
  const bytes = new TextEncoder().encode(`${schoolId}\0${normalized}`);
  let digest: Uint8Array;
  if (globalThis.crypto?.subtle) {
    digest = new Uint8Array(
      await globalThis.crypto.subtle.digest('SHA-256', bytes),
    );
  } else if (
    import.meta.env.DEV &&
    import.meta.env.MODE === 'firebase-emulator-lan-accounts'
  ) {
    const { sha256 } = await import('@noble/hashes/sha256');
    digest = sha256(bytes);
  } else {
    throw new Error('Teacher username sign-in requires Web Crypto.');
  }
  const identifier = Array.from(digest, (value) =>
    value.toString(16).padStart(2, '0'),
  ).join('');
  return `${identifier}@${domain}`;
}

export function isInternalTeacherEmail(email: string) {
  return email.endsWith(`@${domain}`);
}

export function isTeacherUsernameEmail(email: string) {
  return /^[a-f0-9]{64}@teacher\.sunflower\.invalid$/.test(email);
}

export async function submitTeacherApplication(
  school: DocumentReference,
  uid: string,
  displayName: string,
  username: string,
) {
  const name = displayName.trim();
  const normalized = normalizeTeacherUsername(username);
  if (!name || name.length > 100) throw new Error('Invalid teacher name.');
  const application = doc(school, 'teacherApplications', uid);
  await runTransaction(school.firestore, async (transaction) => {
    const existing = await transaction.get(application);
    if (existing.exists()) {
      if (
        existing.data().displayName !== name ||
        existing.data().username !== normalized
      )
        throw new Error(
          'An application with different details already exists.',
        );
      return;
    }
    transaction.set(application, {
      displayName: name,
      username: normalized,
      status: 'pending',
      submittedAt: serverTimestamp(),
    });
  });
}

export async function approveTeacherApplication(
  school: DocumentReference,
  uid: string,
  reviewerUid: string,
) {
  const application = doc(school, 'teacherApplications', uid);
  await runTransaction(school.firestore, async (transaction) => {
    const snapshot = await transaction.get(application);
    const data = snapshot.data();
    if (
      !snapshot.exists() ||
      data?.status !== 'pending' ||
      typeof data.displayName !== 'string' ||
      typeof data.username !== 'string'
    )
      throw new Error('Teacher application is not pending.');
    transaction.set(doc(school, 'teacherRoster', uid), {
      displayName: data.displayName,
      username: data.username,
      accessAccount: true,
    });
    transaction.set(doc(school, 'members', uid), {
      displayName: data.displayName,
      role: 'TEACHER',
      active: true,
      accessAccount: true,
    });
    transaction.update(application, {
      status: 'approved',
      reviewedAt: serverTimestamp(),
      reviewedBy: reviewerUid,
    });
    writeManagementActivity(transaction, school, reviewerUid, {
      kind: 'teacher-added',
      subjectId: uid,
      name: data.displayName,
    });
  });
}

export async function changeTeacherPassword(
  auth: Auth,
  currentPassword: string,
  newPassword: string,
) {
  const user = auth.currentUser;
  if (!user?.email || !isTeacherUsernameEmail(user.email))
    throw new Error('A username-based teacher account is required.');
  await changeAccountPassword(auth, currentPassword, newPassword);
}

export async function changeAccountPassword(
  auth: Auth,
  currentPassword: string,
  newPassword: string,
) {
  const user = auth.currentUser;
  if (!user?.email) throw new Error('A signed-in account is required.');
  if (newPassword.length < 6)
    throw new Error('Password must contain at least 6 characters.');
  await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email, currentPassword),
  );
  if (auth.currentUser !== user) throw new Error('Account session changed.');
  await updatePassword(user, newPassword);
}

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let password = '';
  while (password.length < 12) {
    const values = crypto.getRandomValues(new Uint8Array(16));
    for (const value of values) {
      if (value >= 256 - (256 % alphabet.length)) continue;
      password += alphabet[value % alphabet.length];
      if (password.length === 12) break;
    }
  }
  return password;
}

export async function createTeacherAccount(
  school: DocumentReference,
  actorUid: string,
  displayName: string,
  username: string,
  /** Private note on initial creation. Reissues copy the current roster note. */
  note?: string,
  recovery?: RecoveryTarget,
) {
  const name = displayName.trim();
  if (!name || name.length > 100) throw new Error('Invalid teacher name.');
  const normalized = normalizeTeacherUsername(username);
  if (note && note.trim().length > teacherNoteLimit)
    throw new Error('Note is too long.');
  const password = randomPassword();
  const email = await teacherLoginEmail(school.id, normalized);
  const result = await provisionTeacher(
    school,
    actorUid,
    name,
    { email, password },
    normalized,
    note?.trim() || undefined,
    recovery,
  );
  return { username: normalized, password, ...result };
}

async function provisionTeacher(
  school: DocumentReference,
  actorUid: string,
  name: string,
  credentials: { email: string; password: string },
  username: string,
  note?: string,
  recovery?: RecoveryTarget,
) {
  const auth = createEmulatorClient('sunflower-teacher-provisioner').auth;
  let user;
  try {
    ({ user } = await createUserWithEmailAndPassword(
      auth,
      credentials.email,
      credentials.password,
    ));
  } catch (error) {
    try {
      await signOut(auth);
      if (
        error instanceof FirebaseError &&
        error.code === 'auth/email-already-in-use'
      )
        throw new TeacherUsernameTakenError(
          'Teacher username is already in use.',
        );
      return {
        accountCreationConfirmed: false,
        authorizationConfirmed: false,
        signOutFailed: false,
      };
    } catch (cleanupError) {
      if (cleanupError instanceof TeacherUsernameTakenError) throw cleanupError;
      return {
        accountCreationConfirmed: false,
        authorizationConfirmed: false,
        signOutFailed: true,
      };
    }
  }
  let authorizationConfirmed = false;
  try {
    await runTransaction(school.firestore, async (transaction) => {
      const privateNote = recovery
        ? await linkRecoveryAccount(
            transaction,
            school,
            actorUid,
            recovery,
            user.uid,
            name,
          )
        : note;
      transaction.set(doc(school, 'teacherRoster', user.uid), {
        displayName: name,
        accessAccount: true,
        username,
        ...(privateNote && { note: privateNote }),
      });
      transaction.set(doc(school, 'members', user.uid), {
        displayName: name,
        role: 'TEACHER',
        active: true,
        accessAccount: true,
      });
      writeManagementActivity(transaction, school, actorUid, {
        kind: 'teacher-added',
        subjectId: user.uid,
        name,
      });
    });
    authorizationConfirmed = true;
  } catch {
    // The server may have committed despite a lost response; retain the sign-in details.
  }

  try {
    await signOut(auth);
    return {
      accountCreationConfirmed: true,
      signOutFailed: false,
      authorizationConfirmed,
    };
  } catch {
    return {
      accountCreationConfirmed: true,
      signOutFailed: true,
      authorizationConfirmed,
    };
  }
}

export async function updateTeacher(
  school: DocumentReference,
  actorUid: string,
  teacherId: string,
  change: { active: boolean } | 'delete',
  recoveryId?: string,
) {
  const roster = doc(school, 'teacherRoster', teacherId);
  await runTransaction(school.firestore, async (transaction) => {
    const snapshot = await transaction.get(roster);
    if (!snapshot.exists()) throw new Error('Teacher is missing.');
    const data = snapshot.data();
    const member = doc(school, 'members', teacherId);
    if (change === 'delete') {
      transaction.delete(roster);
      if (data.accessAccount === true) transaction.delete(member);
      writeManagementActivity(transaction, school, actorUid, {
        kind: 'teacher-deleted',
        subjectId: teacherId,
        name: data.displayName,
      });
    } else {
      if (recoveryId) {
        const request = doc(school, 'teacherRecoveryRequests', recoveryId);
        const submission = await transaction.get(request);
        if (
          change.active ||
          submission.data()?.status !== 'issued' ||
          submission.data()?.teacherUid !== teacherId
        )
          throw new Error('Recovery request has changed.');
        transaction.update(request, {
          status: 'completed',
          closedAt: serverTimestamp(),
          closedBy: actorUid,
        });
      }
      if (change.active === (data.active !== false)) return;
      transaction.update(roster, change);
      if (data.accessAccount === true) transaction.update(member, change);
      writeManagementActivity(transaction, school, actorUid, {
        kind: change.active ? 'teacher-restored' : 'teacher-deactivated',
        subjectId: teacherId,
        name: data.displayName,
      });
    }
  });
}

export const teacherNoteLimit = 50;

/**
 * The administrator's private note about a teacher (owner, 2026-12-25).
 * Teachers cannot read the roster, so they never see it. Empty clears it.
 */
export async function saveTeacherNote(
  school: DocumentReference,
  teacherId: string,
  note: string,
) {
  const trimmed = note.trim();
  if (trimmed.length > teacherNoteLimit) throw new Error('Note is too long.');
  await updateDoc(doc(school, 'teacherRoster', teacherId), {
    note: trimmed || deleteField(),
  });
}

/**
 * A teacher changes their own name (owner, 2026-12-25); administrators no
 * longer rename teachers. The roster and member record change together.
 */
export async function changeOwnTeacherName(
  school: DocumentReference,
  uid: string,
  displayName: string,
) {
  const name = displayName.trim();
  if (!name || name.length > 100) throw new Error('Invalid teacher name.');
  const batch = writeBatch(school.firestore);
  batch.update(doc(school, 'members', uid), { displayName: name });
  batch.update(doc(school, 'teacherRoster', uid), { displayName: name });
  await batch.commit();
}
