import { checkAccount } from './firebase-target.ts';
import { log, error } from 'node:console';
import process from 'node:process';
import { cert, initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { boardCutoff } from '../src/features/board/boardRetention.ts';
import { schoolDayAt } from '../src/features/pickup/schoolPickupTime.ts';

async function cleanup() {
  const {
    FIREBASE_PROJECT_ID: projectId,
    BOARD_SCHOOL_ID: schoolId,
    FIRESTORE_EMULATOR_HOST: host,
    BOARD_CLEANUP_CREDENTIALS: secret,
  } = process.env;
  if (!projectId || !schoolId || !/^[a-zA-Z0-9_-]+$/.test(schoolId))
    throw Error('Invalid scope.');
  const config = { projectId };
  if (host) {
    if (
      !/^127[.]0[.]0[.]1:[0-9]+$/.test(host) ||
      !projectId.startsWith('demo-') ||
      secret
    )
      throw Error('Invalid emulator.');
  } else {
    if (!secret || projectId.startsWith('demo-'))
      throw Error('Missing credentials.');
    const account = JSON.parse(secret);
    checkAccount(projectId, account);
    config.credential = cert(account);
  }
  const dryRun = process.argv[2] !== '--delete';
  const app = initializeApp(config);
  try {
    const school = getFirestore(app).collection('schools').doc(schoolId);
    const today = schoolDayAt((await school.get()).readTime.toMillis());
    for (const part of ['announcements', 'evaluations']) {
      const cutoff = boardCutoff(today, part);
      const expired = school.collection(part).where('day', '<', cutoff);
      let count = 0;
      if (dryRun) {
        count = (await expired.count().get()).data().count;
      } else {
        for (;;) {
          const page = await expired.limit(250).get();
          if (page.empty) break;
          const batch = school.firestore.batch();
          for (const item of page.docs) {
            const day = item.get('day');
            if (
              typeof day !== 'string' ||
              !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day) ||
              day >= cutoff
            )
              throw Error('Invalid post date.');
            batch.delete(item.ref, { lastUpdateTime: item.updateTime });
          }
          await batch.commit();
          count += page.size;
          if (page.size < 250) break;
        }
      }
      log({ collection: part, cutoff, dryRun, count });
    }
  } finally {
    await deleteApp(app);
  }
}
cleanup().catch(() => {
  error('Board cleanup failed. Check authorization and retry.');
  process.exitCode = 1;
});
