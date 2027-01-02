import { checkAccount } from './firebase-target.ts';
import { log } from 'node:console';
import { appendFile } from 'node:fs/promises';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { cert, deleteApp, initializeApp } from 'firebase-admin/app';
import { FieldPath, FieldValue, getFirestore } from 'firebase-admin/firestore';

const timeZone = 'America/Los_Angeles';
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

async function archiveSchoolDay(db, schoolRef, day, source) {
  const controlRef = schoolRef.collection('attendanceDays').doc(day);
  const recordsRef = controlRef.collection('records');
  const archiveRef = schoolRef.collection('attendanceArchives').doc(day);

  return db.runTransaction(async (transaction) => {
    const previous = (await transaction.get(archiveRef)).data();
    if (source === 'scheduled') {
      if (previous?.scheduledAt) return 'alreadySaved';
      // A summer retry must not relock a day reopened after the cutoff.
      const reopened = previous?.undoneAt?.toDate();
      if (
        reopened &&
        schoolDayAt(reopened) === day &&
        isAfterArchiveTime(reopened)
      )
        return 'reopened';
    }
    const controlSnapshot = await transaction.get(controlRef);
    const recordsSnapshot = await transaction.get(recordsRef);
    const archiveRecords = archiveRef.collection('records');
    const scheduledSnapshot =
      source === 'scheduled'
        ? await transaction.get(archiveRecords)
        : undefined;
    if (source !== 'scheduled' && !previous && recordsSnapshot.empty) return;
    const controlData = controlSnapshot.data();
    const generation = controlData?.generation ?? 0;
    const revision = controlData?.revision ?? 0;
    if (
      source !== 'scheduled' &&
      previous?.generation === generation &&
      previous?.capturedRevision === revision &&
      previous.archiveSource !== 'manual-reset'
    ) {
      return;
    }
    const archivedAt = FieldValue.serverTimestamp();
    const frozen = new Map(
      scheduledSnapshot?.docs.map((record) => [record.id, record.data()]),
    );

    for (const record of recordsSnapshot.docs) {
      const id = `g${generation}_${record.id}`;
      const data = {
        ...record.data(),
        studentId: record.id,
        generation,
        archivedAt,
        archiveSource: source,
        capturedRevision: revision,
      };
      transaction.set(archiveRecords.doc(id), data);
      if (source === 'scheduled') frozen.set(id, data);
    }
    for (const [id, data] of frozen) {
      transaction.set(archiveRef.collection('scheduledRecords').doc(id), data);
    }

    if (source === 'scheduled') {
      transaction.set(schoolRef.collection('displayAttendanceDays').doc(day), {
        locked: true,
      });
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
        ...(source === 'scheduled' && {
          scheduledAt: archivedAt,
          frozen: true,
        }),
        ...(source !== 'scheduled' && { backfilledAt: archivedAt }),
      },
      { merge: true },
    );
    return 'saved';
  });
}

async function backfillSchool(db, schoolRef, today) {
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
      await archiveSchoolDay(db, schoolRef, dayDocument.id, 'backfill');
    }
  }
}

async function deleteExpiredArchives(db, schoolRef, today) {
  const expirationDay = shiftSchoolDay(today, -364);
  const expired = await schoolRef
    .collection('attendanceArchives')
    .where(FieldPath.documentId(), '<', expirationDay)
    .get();
  for (const archive of expired.docs) {
    await schoolRef
      .collection('displayAttendanceDays')
      .doc(archive.id)
      .delete();
    await db.recursiveDelete(archive.ref);
  }
}

export async function runAttendanceArchive(db, mode, now = new Date()) {
  if (!['scheduled', 'backfill', 'cleanup-emulator'].includes(mode)) {
    throw new Error('Unknown attendance archive mode.');
  }
  if (mode === 'cleanup-emulator') {
    const host = process.env.FIRESTORE_EMULATOR_HOST;
    if (
      !host ||
      !/^(127\.0\.0\.1|localhost):\d+$/.test(host) ||
      /:8080$/.test(host) ||
      !db.projectId.startsWith('demo-sunflower-archive-')
    ) {
      throw new Error(
        'Cleanup requires an isolated local attendance archive emulator and synthetic project.',
      );
    }
  }
  const today = schoolDayAt(now);
  if (mode === 'scheduled' && !isAfterArchiveTime(now)) {
    const time = now.toLocaleTimeString('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    return `Scheduled archive skipped at ${today} ${time} PT. Today’s attendance was not saved by this run. The earliest automatic save is 20:50 PT. To save early, use Save today’s attendance in the app.`;
  }

  const schools = await db.collection('schools').get();
  const counts = { saved: 0, alreadySaved: 0, reopened: 0 };
  for (const school of schools.docs) {
    if (mode === 'backfill') {
      await backfillSchool(db, school.ref, today);
    } else if (mode === 'cleanup-emulator') {
      await deleteExpiredArchives(db, school.ref, today);
    } else {
      await archiveSchoolDay(
        db,
        school.ref,
        shiftSchoolDay(today, -1),
        'late-backfill',
      );
      const outcome = await archiveSchoolDay(
        db,
        school.ref,
        today,
        'scheduled',
      );
      counts[outcome]++;
    }
  }
  if (mode === 'scheduled') {
    return `Attendance for ${today} (PT) · Schools saved now: ${counts.saved} · Already saved: ${counts.alreadySaved} · Left open after admin undo: ${counts.reopened}.`;
  }
  return `${mode} completed for ${schools.size} school(s). Today (${today} PT) is excluded.`;
}

async function main() {
  const mode = process.argv[2] ?? 'scheduled';
  const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
  const serviceAccount = emulator
    ? undefined
    : process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!emulator && (!serviceAccount || mode === 'cleanup-emulator')) {
    throw new Error(
      'Set FIRESTORE_EMULATOR_HOST or provide an authorized service account for archiving.',
    );
  }
  const projectId =
    process.env.FIREBASE_PROJECT_ID ??
    (emulator ? 'demo-sunflower-connect' : undefined);
  const account = serviceAccount ? JSON.parse(serviceAccount) : undefined;
  if (emulator) {
    if (
      !/^(127[.]0[.]0[.]1|localhost):[0-9]+$/.test(
        process.env.FIRESTORE_EMULATOR_HOST,
      ) ||
      !projectId.startsWith('demo-') ||
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    )
      throw Error('Expected a local demo emulator without credentials.');
  } else {
    checkAccount(projectId, account);
  }
  const app = initializeApp({
    projectId,
    ...(account && { credential: cert(account) }),
  });
  try {
    const result = await runAttendanceArchive(getFirestore(app), mode);
    log(result);
    if (process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY, result + '\n');
    }
  } finally {
    await deleteApp(app);
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  await main();
}
