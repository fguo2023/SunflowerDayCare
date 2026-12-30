import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { afterAll, expect, test } from 'vitest';
import { runAttendanceArchive } from '../../scripts/archive-attendance.mjs';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const localEmulator = /^127\.0\.0\.1:\d+$/.test(host ?? '');
const isolatedEmulator = localEmulator && !host.endsWith(':8080');
const projectId = `demo-sunflower-archive-${randomUUID().slice(0, 8)}`;
const app = initializeApp({ projectId }, projectId);
const db = getFirestore(app);
const school = db.collection('schools').doc('synthetic');
const archives = school.collection('attendanceArchives');
const attendance = school.collection('attendanceDays');

async function seedAttendance(day, time, revision = 1) {
  const control = attendance.doc(day);
  await control.set({ generation: 0, revision });
  await control
    .collection('records')
    .doc('synthetic-student')
    .set({
      firstClockInAt: Timestamp.fromDate(new Date(time)),
      clockInAt: Timestamp.fromDate(new Date(time)),
      clockOutAt: null,
    });
}

afterAll(async () => {
  if (isolatedEmulator) await db.recursiveDelete(school);
  await deleteApp(app);
});

test.skipIf(!isolatedEmulator)(
  'schedules at 20:50 in Los Angeles during standard and daylight time and retries the summer second window idempotently',
  async () => {
    await school.set({ active: true });
    const winter = archives.doc('2026-12-16');
    const skipped = await runAttendanceArchive(
      db,
      'scheduled',
      new Date('2026-12-17T03:50:00Z'),
    );
    expect(skipped).toContain('2026-12-16 19:50 PT');
    expect(skipped).toContain('not saved by this run');
    expect((await winter.get()).exists).toBe(false);
    const saved = await runAttendanceArchive(
      db,
      'scheduled',
      new Date('2026-12-17T04:50:00Z'),
    );
    expect(saved).toContain('Schools saved now: 1');
    expect((await winter.get()).data()?.scheduledAt).toBeInstanceOf(Timestamp);

    const day = '2026-07-15';
    const summer = archives.doc(day);
    await seedAttendance(day, '2026-07-15T16:00:00Z');
    await summer
      .collection('records')
      .doc('g0_prior-reset')
      .set({ studentId: 'prior-reset' });
    await runAttendanceArchive(
      db,
      'scheduled',
      new Date('2026-07-16T03:49:00Z'),
    );
    expect((await summer.get()).exists).toBe(false);
    await runAttendanceArchive(
      db,
      'scheduled',
      new Date('2026-07-16T03:50:00Z'),
    );
    expect(
      (await school.collection('displayAttendanceDays').doc(day).get()).data(),
    ).toEqual({ locked: true });
    const first = (await summer.get()).data()?.scheduledAt;
    expect(first).toBeInstanceOf(Timestamp);
    const records = summer.collection('records');
    const frozen = summer.collection('scheduledRecords');
    const lateClockOut = Timestamp.fromDate(new Date('2026-07-16T04:10:00Z'));
    await attendance
      .doc(day)
      .collection('records')
      .doc('synthetic-student')
      .update({ clockOutAt: lateClockOut });
    await attendance.doc(day).update({ revision: 2 });
    const retry = await runAttendanceArchive(
      db,
      'scheduled',
      new Date('2026-07-16T04:50:00Z'),
    );
    expect(retry).toContain('Already saved: 1');
    expect((await summer.get()).data()?.scheduledAt.toMillis()).toBe(
      first.toMillis(),
    );
    expect(
      (await records.doc('g0_synthetic-student').get()).data()?.clockOutAt,
    ).toBeNull();
    expect((await frozen.doc('g0_prior-reset').get()).exists).toBe(true);
    await runAttendanceArchive(
      db,
      'scheduled',
      new Date('2026-07-17T03:50:00Z'),
    );
    expect(
      (await records.doc('g0_synthetic-student').get())
        .data()
        ?.clockOutAt.isEqual(lateClockOut),
    ).toBe(true);
    expect(
      (await frozen.doc('g0_synthetic-student').get()).data()?.clockOutAt,
    ).toBeNull();
    expect(
      (await archives.doc('2026-07-16').collection('records').get()).empty,
    ).toBe(true);
  },
);

test.skipIf(!isolatedEmulator)(
  'a summer retry respects a same-day admin reopen after 20:50',
  async () => {
    await school.set({ active: true });
    const day = '2026-07-20';
    const archive = archives.doc(day);
    await archive.set({
      day,
      archiveSource: 'scheduled',
      undoneAt: Timestamp.fromDate(new Date('2026-07-21T04:10:00Z')),
    });
    const reopened = await runAttendanceArchive(
      db,
      'scheduled',
      new Date('2026-07-21T04:50:00Z'),
    );
    expect(reopened).toContain('Left open after admin undo: 1');
    expect((await archive.get()).data()?.scheduledAt).toBeUndefined();
  },
);

test.skipIf(!isolatedEmulator)(
  'backfills a missed archive and retains prior reset generations',
  async () => {
    await school.set({ active: true });
    const day = '2026-12-10';
    const archive = archives.doc(day);
    await seedAttendance(day, '2026-12-10T17:00:00Z');
    await attendance.doc(day).update({ generation: 1, revision: 3 });
    await archive
      .collection('records')
      .doc('g0_synthetic-student')
      .set({ generation: 0, archiveSource: 'manual-reset' });
    const backfill = await runAttendanceArchive(
      db,
      'backfill',
      new Date('2026-12-16T18:00:00Z'),
    );
    expect(backfill).toContain('Today (2026-12-16 PT) is excluded.');
    const records = archive.collection('records');
    expect(
      (await records.doc('g0_synthetic-student').get()).data()?.archiveSource,
    ).toBe('manual-reset');
    expect(
      (await records.doc('g1_synthetic-student').get()).data()?.archiveSource,
    ).toBe('backfill');
    const completed = (await archive.get()).data()?.archivedAt;
    await runAttendanceArchive(
      db,
      'backfill',
      new Date('2026-12-16T18:10:00Z'),
    );
    expect((await archive.get()).data()?.archivedAt.toMillis()).toBe(
      completed.toMillis(),
    );
  },
);

test.skipIf(!isolatedEmulator)(
  'cleanup requires an isolated synthetic project and deletes only expired archive trees',
  async () => {
    await school.set({ active: true });
    const today = new Date('2026-12-16T18:00:00Z');
    const expired = archives.doc('2025-12-16');
    const expiredFlag = school
      .collection('displayAttendanceDays')
      .doc(expired.id);
    const boundary = archives.doc('2025-12-17');
    const child = expired.collection('corrections').doc('g0_synthetic');
    const pickup = school.collection('pickupRequests').doc('preserved');
    await Promise.all([
      expired.set({}),
      expiredFlag.set({ locked: true }),
      child.set({}),
      boundary.set({}),
      pickup.set({}),
    ]);
    await runAttendanceArchive(
      db,
      'scheduled',
      new Date('2026-12-17T04:50:00Z'),
    );
    expect((await expired.get()).exists).toBe(true);
    await expect(
      runAttendanceArchive(
        { projectId: 'demo-sunflower-connect' },
        'cleanup-emulator',
        today,
      ),
    ).rejects.toThrow(/isolated/);
    await runAttendanceArchive(db, 'cleanup-emulator', today);
    expect((await expired.get()).exists).toBe(false);
    expect((await expiredFlag.get()).exists).toBe(false);
    expect((await child.get()).exists).toBe(false);
    expect((await boundary.get()).exists).toBe(true);
    expect((await pickup.get()).exists).toBe(true);
  },
);
