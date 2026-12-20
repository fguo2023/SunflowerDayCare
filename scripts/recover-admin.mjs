import { error, log } from 'node:console';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = 'demo-sunflower-connect';

export async function generateAdminRecoveryLink(record) {
  // This operator tool must never connect to production services.
  for (const endpoint of [
    process.env.FIREBASE_AUTH_EMULATOR_HOST,
    process.env.FIRESTORE_EMULATOR_HOST,
  ]) {
    if (!/^127\.0\.0\.1:\d+$/.test(endpoint ?? '')) {
      throw new Error('Both loopback emulator endpoints must be configured.');
    }
  }
  const { schoolId, uid, originalEmail } = record ?? {};
  if (
    typeof schoolId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(schoolId) ||
    typeof uid !== 'string' ||
    !/^[^/]{1,128}$/.test(uid) ||
    typeof originalEmail !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(originalEmail)
  ) {
    throw new Error('The protected original account record is invalid.');
  }

  const email = originalEmail.toLowerCase();
  const app = initializeApp({ projectId }, `admin-recovery-${randomUUID()}`);
  try {
    const auth = getAuth(app);
    const school = getFirestore(app).collection('schools').doc(schoolId);
    const checkAccount = async () => {
      const [user, schoolSnapshot, member] = await Promise.all([
        auth.getUser(uid),
        school.get(),
        school.collection('members').doc(uid).get(),
      ]);
      if (
        user.disabled ||
        !user.emailVerified ||
        user.email?.toLowerCase() !== email ||
        schoolSnapshot.data()?.active !== true ||
        member.data()?.active !== true ||
        member.data()?.role !== 'ADMIN'
      ) {
        throw new Error(
          'The original email and active administrator could not be verified.',
        );
      }
    };

    await checkAccount();
    const link = await auth.generatePasswordResetLink(email);
    // Recheck before handing out the link. Auth and Firestore remain non-atomic.
    await checkAccount();
    return link;
  } finally {
    await deleteApp(app);
  }
}

async function main() {
  const [flag, recordPath] = process.argv.slice(2);
  if (
    flag !== '--identity-verified' ||
    !recordPath ||
    process.argv.length !== 4
  ) {
    throw new Error(
      'Usage: node scripts/recover-admin.mjs --identity-verified <protected-record.json>',
    );
  }
  const record = JSON.parse(await readFile(recordPath, 'utf8'));
  const link = await generateAdminRecoveryLink(record);
  log(
    'Local emulator reset link. Deliver it privately to the verified original mailbox holder:',
  );
  log(link);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch(() => {
    error(
      'Recovery stopped. Check the protected record, identity verification, active administrator and local emulator settings. No link was delivered.',
    );
    process.exitCode = 1;
  });
}
