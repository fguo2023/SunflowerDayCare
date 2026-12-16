import { log } from 'node:console';
import process from 'node:process';
import { cert, initializeApp } from 'firebase-admin/app';
import { FieldPath, FieldValue, getFirestore } from 'firebase-admin/firestore';

const timeZone = 'America/Los_Angeles';
const projectId = process.env.FIREBASE_PROJECT_ID ?? 'demo-sunflower-connect';
const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

if (!emulator && !serviceAccountJson) {
  throw new Error(
    'Set FIRESTORE_EMULATOR_HOST for local testing or provide an authorized service account.',
  );
}

const app = initializeApp({
  projectId,
  ...(serviceAccountJson && {
    credential: cert(JSON.parse(serviceAccountJson)),
  }),
});
const db = getFirestore(app);
const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function schoolDayAt(date) {
  return dayFormatter.format(date);
}

function shiftSchoolDay(day, offset) {
  const date = new Date(`${day}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function isAfterArchiveTime(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hour = Number(parts.find(({ type }) => type === 'hour')?.value);
  const minute = Number(parts.find(({ type }) => type === 'minute')?.value);
  return hour > 20 || (hour === 20 && minute >= 50);
}

async function archiveSchoolDay(schoolRef, day, source) {
  const controlRef = schoolRef.collection('attendanceDays').doc(day);
  const recordsRef = controlRef.collection('records');
  const archiveRef = schoolRef.collection('attendanceArchives').doc(day);

  await db.runTransaction(async (transaction) => {
    const controlSnapshot = await transaction.get(controlRef);
    const recordsSnapshot = await transaction.get(recordsRef);
    const controlData = controlSnapshot.data();
    const generation = controlData?.generation ?? 0;
    const revision = controlData?.revision ?? 0;
    const archivedAt = FieldValue.serverTimestamp();

    for (const record of recordsSnapshot.docs) {
      transaction.set(
        archiveRef.collection('records').doc(`g${generation}_${record.id}`),
        {
          ...record.data(),
          studentId: record.id,
          generation,
          archivedAt,
          archiveSource: source,
          capturedRevision: revision,
        },
      );
    }

    transaction.set(
      archiveRef,
      {
        day,
        archivedAt,
        archiveSource: source,
        generation,
        capturedRevision: revision,
        archivedBy: 'scheduled-archive',
      },
      { merge: true },
    );
    if (controlSnapshot.exists) {
      transaction.update(controlRef, { revision: revision + 1 });
    } else {
      transaction.set(controlRef, { generation: 0, revision: 1 });
    }
  });
}

async function backfillSchool(schoolRef, today) {
  const firstDay = shiftSchoolDay(today, -364);
  const dayDocuments = await schoolRef
    .collection('attendanceDays')
    .listDocuments();
  for (const dayDocument of dayDocuments) {
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(dayDocument.id) &&
      dayDocument.id >= firstDay &&
      dayDocument.id < today
    ) {
      await archiveSchoolDay(schoolRef, dayDocument.id, 'backfill');
    }
  }
}

async function deleteExpiredArchives(schoolRef, today) {
  const expirationDay = shiftSchoolDay(today, -364);
  const expired = await schoolRef
    .collection('attendanceArchives')
    .where(FieldPath.documentId(), '<', expirationDay)
    .get();
  for (const archive of expired.docs) {
    await db.recursiveDelete(archive.ref);
  }
}

async function main() {
  const mode = process.argv[2] ?? 'scheduled';
  if (!['scheduled', 'backfill'].includes(mode)) {
    throw new Error(
      'Usage: node scripts/archive-attendance.mjs [scheduled|backfill]',
    );
  }
  const now = new Date();
  const today = schoolDayAt(now);
  if (mode === 'scheduled' && !isAfterArchiveTime(now)) {
    log('Skipped: it is before the Los Angeles archive time.');
    return;
  }

  const schools = await db.collection('schools').get();
  for (const school of schools.docs) {
    if (mode === 'backfill') {
      await backfillSchool(school.ref, today);
    } else {
      const currentArchive = await school.ref
        .collection('attendanceArchives')
        .doc(today)
        .get();
      if (currentArchive.data()?.archiveSource === 'scheduled') continue;
      await archiveSchoolDay(
        school.ref,
        shiftSchoolDay(today, -1),
        'late-backfill',
      );
      await archiveSchoolDay(school.ref, today, 'scheduled');
    }
    await deleteExpiredArchives(school.ref, today);
  }
  log(`Archived attendance for ${schools.size} school(s) in ${mode} mode.`);
}

await main();
