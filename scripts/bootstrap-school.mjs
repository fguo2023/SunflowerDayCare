import { checkAccount, currentBranch, checkTarget } from './firebase-target.ts';
import { error, log } from 'node:console';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { cert, deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

/**
 * Sets up the one school of a new Firebase project: the school record, its
 * first administrator and the display account (docs/DEPLOYMENT.md). The
 * project owner runs it once on their own computer. Roles are never given
 * from the app (SECURITY_DESIGN.md), so this is the trusted path.
 *
 * It never overwrites: it stops if the school or either account exists.
 * Accounts get no password; the tool prints a one-time link for each, which
 * the owner delivers privately to the verified holder.
 */

// The app works with this one school (src/config/firebaseEmulator.ts).
export const schoolId = 'school-01';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validName(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= 100
  );
}

export function bootstrapProblem(plan) {
  const { schoolName, admin, display } = plan ?? {};
  if (!validName(schoolName)) return 'schoolName';
  for (const [key, account] of [
    ['admin', admin],
    ['display', display],
  ]) {
    if (!validName(account?.displayName)) return `${key}.displayName`;
    if (typeof account?.email !== 'string' || !emailPattern.test(account.email))
      return `${key}.email`;
  }
  if (admin.email.toLowerCase() === display.email.toLowerCase())
    return 'display.email';
  return undefined;
}

/** Firebase connection: a loopback emulator pair, or a checked project. */
export function connection(env, account) {
  const emulators = [
    env.FIREBASE_AUTH_EMULATOR_HOST,
    env.FIRESTORE_EMULATOR_HOST,
  ];
  if (emulators.some(Boolean)) {
    if (
      account ||
      !emulators.every((host) => /^127\.0\.0\.1:\d+$/.test(host ?? '')) ||
      // Never the shared emulator.
      /:8080$/.test(env.FIRESTORE_EMULATOR_HOST) ||
      !env.FIREBASE_PROJECT_ID?.startsWith('demo-')
    )
      throw new Error(
        'Emulator runs need both loopback hosts, a demo- project and no service account.',
      );
    return { projectId: env.FIREBASE_PROJECT_ID };
  }
  if (
    !account ||
    !env.FIREBASE_PROJECT_ID ||
    env.FIREBASE_PROJECT_ID.startsWith('demo-') ||
    account.project_id !== env.FIREBASE_PROJECT_ID
  )
    throw new Error(
      'FIREBASE_PROJECT_ID must name the project the service account belongs to.',
    );
  const branch = currentBranch();
  checkTarget('release', branch, env.FIREBASE_PROJECT_ID);
  checkAccount(env.FIREBASE_PROJECT_ID, account, branch);
  return { projectId: env.FIREBASE_PROJECT_ID, credential: cert(account) };
}

async function emailInUse(auth, email) {
  try {
    await auth.getUserByEmail(email);
    return true;
  } catch (cause) {
    if (cause?.code === 'auth/user-not-found') return false;
    throw cause;
  }
}

export async function bootstrapSchool(options, plan) {
  const problem = bootstrapProblem(plan);
  if (problem) throw new Error(`The setup file is invalid: ${problem}.`);
  const app = initializeApp(options, `bootstrap-${randomUUID()}`);
  try {
    const auth = getAuth(app);
    const db = getFirestore(app);
    const school = db.collection('schools').doc(schoolId);
    if ((await school.get()).exists)
      throw new Error(`schools/${schoolId} already exists. Nothing changed.`);
    for (const { email } of [plan.admin, plan.display])
      if (await emailInUse(auth, email))
        throw new Error(`${email} already has an account. Nothing changed.`);

    const created = [];
    try {
      for (const [role, account] of [
        ['ADMIN', plan.admin],
        ['DISPLAY', plan.display],
      ]) {
        // The owner verified the mailbox holder before running this.
        const user = await auth.createUser({
          email: account.email,
          emailVerified: true,
          displayName: account.displayName.trim(),
        });
        created.push({ role, uid: user.uid, ...account });
      }
      const batch = db.batch();
      batch.create(school, {
        name: plan.schoolName.trim(),
        timezone: 'America/Los_Angeles',
        active: true,
        parentEnrollmentOpen: true,
      });
      for (const { role, uid, displayName } of created) {
        batch.create(school.collection('members').doc(uid), {
          role,
          displayName: displayName.trim(),
          active: true,
        });
        batch.create(db.collection('users').doc(uid), {
          displayName: displayName.trim(),
        });
      }
      await batch.commit();
    } catch (cause) {
      // Leave no half-made accounts behind; the records were one batch.
      await Promise.allSettled(created.map(({ uid }) => auth.deleteUser(uid)));
      throw cause;
    }

    const links = [];
    for (const { role, email } of created)
      links.push({
        role,
        email,
        link: await auth.generatePasswordResetLink(email),
      });
    return links;
  } finally {
    await deleteApp(app);
  }
}

async function main() {
  const [flag, planPath] = process.argv.slice(2);
  if (flag !== '--identity-verified' || !planPath || process.argv.length !== 4)
    throw new Error(
      'Usage: node scripts/bootstrap-school.mjs --identity-verified <setup.json>',
    );
  const secretPath = process.env.BOOTSTRAP_SERVICE_ACCOUNT_FILE;
  const account = secretPath
    ? JSON.parse(await readFile(secretPath, 'utf8'))
    : undefined;
  const options = connection(process.env, account);
  const plan = JSON.parse(await readFile(planPath, 'utf8'));
  const links = await bootstrapSchool(options, plan);
  log(`School ${schoolId} set up in ${options.projectId}.`);
  log(
    'Deliver each link privately to its verified holder to set a password. Do not save or share them:',
  );
  for (const { role, email, link } of links) log(`${role} ${email}\n${link}`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((cause) => {
    error(`Setup stopped: ${cause instanceof Error ? cause.message : cause}`);
    process.exitCode = 1;
  });
}
