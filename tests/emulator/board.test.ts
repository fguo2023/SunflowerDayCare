import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { shiftDay } from '../../src/features/admin/schoolTerm';
import {
  clearExpiredBoard,
  evaluationDocument,
  publishAnnouncement,
  saveEvaluation,
  updateAnnouncement,
  watchAnnouncements,
  watchChildEvaluations,
  type Announcement,
  type Evaluation,
} from '../../src/features/board/boardData';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

/** The board (owner, 2026-12-28): administrator announcements to every
 * parent, and staff reports read by the child's guardians; five days. */
const projectId = 'demo-sunflower-board';
const today = schoolDayAt(Date.now());
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment | undefined;
let schoolId = '';
let schoolCount = 0;

function schoolFor(uid: string) {
  const db = environment!
    .authenticatedContext(uid, { email_verified: true })
    .firestore();
  return doc(db, 'schools', schoolId);
}

async function seed() {
  schoolId = `board-school-${++schoolCount}`;
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true });
    for (const [uid, role] of [
      ['ADMIN', 'ADMIN'],
      ['TEACHER', 'TEACHER'],
      ['DISPLAY', 'DISPLAY'],
      ['PARENT', 'PARENT'],
      ['OTHER_PARENT', 'PARENT'],
      ['LINKED', 'PARENT'],
    ])
      batch.set(doc(school, 'members', uid), {
        role,
        active: true,
        displayName: `Sample ${uid}`,
      });
    batch.set(doc(school, 'students', 'kid1'), { active: true, name: 'kid1' });
    batch.set(doc(school, 'students', 'kid2'), { active: true, name: 'kid2' });
    batch.set(doc(school, 'students', 'gone'), { active: false, name: 'gone' });
    for (const [kid, uid] of [
      ['kid1', 'PARENT'],
      ['kid2', 'OTHER_PARENT'],
      ['kid1', 'LINKED'],
    ])
      batch.set(doc(school, 'guardians', kid, 'grants', uid), {
        authorized: true,
        relationship: 'mother',
        relationshipNote: '',
      });
    await batch.commit();
  });
}

async function serverDoc(path: string[]) {
  let data: Record<string, unknown> | undefined;
  await environment!.withSecurityRulesDisabled(async (context) => {
    const [first, ...rest] = path;
    data = (
      await getDoc(
        doc(doc(context.firestore(), 'schools', schoolId), first, ...rest),
      )
    ).data();
  });
  return data;
}

beforeEach(async () => {
  environment ??= await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  await seed();
});

afterAll(async () => {
  await environment?.cleanup();
});

const announcementData = (uid = 'ADMIN') => ({
  text: '明天是睡衣日',
  day: today,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  createdBy: uid,
  updatedBy: uid,
});

test('the administrator posts and changes an announcement; teachers and parents read it', async () => {
  const id = await publishAnnouncement(
    schoolFor('ADMIN'),
    today,
    'ADMIN',
    '明天是睡衣日',
  );
  expect(await serverDoc(['announcements', id])).toMatchObject({
    text: '明天是睡衣日',
    day: today,
    createdBy: 'ADMIN',
  });
  await updateAnnouncement(schoolFor('ADMIN'), id, 'ADMIN', '后天是睡衣日');
  expect(await serverDoc(['announcements', id])).toMatchObject({
    text: '后天是睡衣日',
  });
  for (const uid of ['ADMIN', 'TEACHER', 'PARENT', 'OTHER_PARENT']) {
    await assertSucceeds(getDoc(doc(schoolFor(uid), 'announcements', id)));
    await assertSucceeds(getDocs(collection(schoolFor(uid), 'announcements')));
  }
  await assertFails(getDocs(collection(schoolFor('DISPLAY'), 'announcements')));
  await assertFails(
    getDocs(collection(schoolFor('STRANGER'), 'announcements')),
  );

  const seen: Announcement[][] = [];
  const stop = watchAnnouncements(
    schoolFor('PARENT'),
    today,
    (next) => seen.push(next),
    () => {},
  );
  await expect
    .poll(() => seen.at(-1)?.[0]?.text, { timeout: 10_000 })
    .toBe('后天是睡衣日');
  stop();
});

test('only the administrator writes announcements, and only valid ones', async () => {
  const list = (uid: string) => collection(schoolFor(uid), 'announcements');
  for (const uid of ['TEACHER', 'PARENT', 'DISPLAY'])
    await assertFails(addDoc(list(uid), announcementData(uid)));
  const valid = announcementData();
  await assertFails(
    addDoc(list('ADMIN'), { ...valid, text: '好'.repeat(601) }),
  );
  await assertFails(addDoc(list('ADMIN'), { ...valid, text: '   ' }));
  await assertFails(
    addDoc(list('ADMIN'), { ...valid, day: shiftDay(today, -1) }),
  );
  await assertFails(
    addDoc(list('ADMIN'), { ...valid, createdAt: Timestamp.now() }),
  );
  await assertFails(addDoc(list('ADMIN'), { ...valid, createdBy: 'TEACHER' }));
  await assertFails(addDoc(list('ADMIN'), { ...valid, extra: 'x' }));
  const entry = await assertSucceeds(
    addDoc(list('ADMIN'), { ...valid, text: '好'.repeat(600) }),
  );
  const own = (uid: string) => doc(schoolFor(uid), 'announcements', entry.id);
  // Changes keep the day and the author; teachers cannot change or delete.
  await assertFails(
    updateDoc(own('ADMIN'), {
      text: '改',
      day: shiftDay(today, -1),
      updatedAt: serverTimestamp(),
      updatedBy: 'ADMIN',
    }),
  );
  await assertFails(
    updateDoc(own('TEACHER'), {
      text: '改',
      updatedAt: serverTimestamp(),
      updatedBy: 'TEACHER',
    }),
  );
  for (const uid of ['TEACHER', 'PARENT'])
    await assertFails(deleteDoc(own(uid)));
  await assertSucceeds(deleteDoc(own('ADMIN')));
});

test('a teacher writes a report; only that child’s guardians read it', async () => {
  await saveEvaluation(
    schoolFor('TEACHER'),
    today,
    'kid1',
    'TEACHER',
    ' 今天很开心 ',
  );
  expect(await serverDoc(['evaluations', `${today}_kid1`])).toMatchObject({
    studentId: 'kid1',
    day: today,
    text: '今天很开心',
    updatedBy: 'TEACHER',
  });
  // The administrator changes it the same day.
  await saveEvaluation(schoolFor('ADMIN'), today, 'kid1', 'ADMIN', '午睡很好');
  const report = (uid: string, kid = 'kid1', day = today) =>
    getDoc(evaluationDocument(schoolFor(uid), day, kid));
  for (const uid of ['ADMIN', 'TEACHER', 'PARENT', 'LINKED'])
    await assertSucceeds(report(uid));
  for (const uid of ['OTHER_PARENT', 'DISPLAY']) await assertFails(report(uid));
  // A guardian may look for a report not written yet, for their own child only.
  await assertSucceeds(report('PARENT', 'kid1', shiftDay(today, -1)));
  await assertFails(report('PARENT', 'kid2'));
  // Only staff list reports.
  await assertSucceeds(
    getDocs(collection(schoolFor('TEACHER'), 'evaluations')),
  );
  await assertFails(getDocs(collection(schoolFor('PARENT'), 'evaluations')));

  const seen: Evaluation[][] = [];
  const stop = watchChildEvaluations(
    schoolFor('PARENT'),
    today,
    ['kid1'],
    (next) => seen.push(next),
    () => seen.push([]),
  );
  await expect
    .poll(() => seen.at(-1)?.[0]?.text, { timeout: 10_000 })
    .toBe('午睡很好');
  stop();

  // An empty report deletes it.
  await saveEvaluation(schoolFor('TEACHER'), today, 'kid1', 'TEACHER', '');
  expect(await serverDoc(['evaluations', `${today}_kid1`])).toBeUndefined();
});

test('the rules refuse forged reports', async () => {
  const valid = {
    studentId: 'kid1',
    day: today,
    text: '很棒',
    updatedAt: serverTimestamp(),
    updatedBy: 'TEACHER',
  };
  const write = (
    uid: string,
    data: Record<string, unknown>,
    id = `${today}_kid1`,
  ) => setDoc(doc(schoolFor(uid), 'evaluations', id), data);
  for (const uid of ['PARENT', 'LINKED', 'DISPLAY'])
    await assertFails(write(uid, { ...valid, updatedBy: uid }));
  await assertFails(write('TEACHER', { ...valid, text: '好'.repeat(201) }));
  await assertFails(write('TEACHER', { ...valid, text: '  ' }));
  await assertFails(write('TEACHER', { ...valid, updatedBy: 'ADMIN' }));
  await assertFails(write('TEACHER', { ...valid, updatedAt: Timestamp.now() }));
  await assertFails(write('TEACHER', { ...valid, extra: 'x' }));
  // Only today, under its own id, for an active child.
  const yesterday = shiftDay(today, -1);
  await assertFails(
    write('TEACHER', { ...valid, day: yesterday }, `${yesterday}_kid1`),
  );
  await assertFails(write('TEACHER', valid, `${today}_kid2`));
  await assertFails(
    write('TEACHER', { ...valid, studentId: 'gone' }, `${today}_gone`),
  );
  await assertSucceeds(write('TEACHER', { ...valid, text: '好'.repeat(200) }));
  for (const uid of ['PARENT', 'DISPLAY'])
    await assertFails(
      deleteDoc(doc(schoolFor(uid), 'evaluations', `${today}_kid1`)),
    );
});

test('staff clear what is older than five days; teachers only the reports', async () => {
  const old = shiftDay(today, -5);
  const kept = shiftDay(today, -4);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    for (const day of [old, kept]) {
      batch.set(doc(school, 'announcements', `a-${day}`), {
        text: '公告',
        day,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        createdBy: 'ADMIN',
        updatedBy: 'ADMIN',
      });
      batch.set(doc(school, 'evaluations', `${day}_kid1`), {
        studentId: 'kid1',
        day,
        text: '很好',
        updatedAt: Timestamp.now(),
        updatedBy: 'TEACHER',
      });
    }
    await batch.commit();
  });
  await clearExpiredBoard(schoolFor('TEACHER'), today, false);
  expect(await serverDoc(['evaluations', `${old}_kid1`])).toBeUndefined();
  expect(await serverDoc(['evaluations', `${kept}_kid1`])).toBeDefined();
  expect(await serverDoc(['announcements', `a-${old}`])).toBeDefined();
  // Teachers may not clear announcements.
  await expect(
    clearExpiredBoard(schoolFor('TEACHER'), today, true),
  ).rejects.toThrow();
  await clearExpiredBoard(schoolFor('ADMIN'), today, true);
  expect(await serverDoc(['announcements', `a-${old}`])).toBeUndefined();
  expect(await serverDoc(['announcements', `a-${kept}`])).toBeDefined();
});
