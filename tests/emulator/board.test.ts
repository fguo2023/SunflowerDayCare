import { execFileSync } from 'node:child_process';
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
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { boardCutoff } from '../../src/features/board/boardRetention';
import { shiftDay } from '../../src/features/admin/schoolTerm';
import {
  AlreadyEvaluatedError,
  clearExpiredBoard,
  deleteEvaluation,
  evaluationDocument,
  evaluationIds,
  publishAnnouncement,
  saveEvaluation,
  updateAnnouncement,
  watchAnnouncements,
  watchStaffEvaluations,
  watchChildEvaluations,
  type Announcement,
  type Evaluation,
} from '../../src/features/board/boardData';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

/** The board (owner, 2026-12-28): administrator announcements to every
 * parent, and staff reports read by the child's guardians; 14 days of announcements, 7 days of notes. */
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

async function readNote(uid: string, day = today, second = false) {
  const id = evaluationIds(day, 'kid1')[second ? 1 : 0];
  const data = (
    await getDoc(evaluationDocument(schoolFor(uid), day, 'kid1', id))
  ).data()!;
  return {
    ...data,
    id,
    createdAt: data.createdAt.toMillis(),
    updatedAt: data.updatedAt.toMillis(),
  } as Evaluation;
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
      ['OTHER_TEACHER', 'TEACHER'],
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
    batch.set(doc(school, 'attendanceDays', today, 'records', 'kid1'), {
      clockInAt: Timestamp.now(),
      clockOutAt: null,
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
    await assertFails(getDocs(collection(schoolFor(uid), 'announcements')));
  }
  await assertFails(getDocs(collection(schoolFor('DISPLAY'), 'announcements')));
  await assertFails(
    getDocs(collection(schoolFor('STRANGER'), 'announcements')),
  );

  const seen: Announcement[][] = [];
  const stop = watchAnnouncements(
    schoolFor('PARENT'),
    today,
    'parent',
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

test('a teacher writes a note with their name; only that child’s guardians read it', async () => {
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
    authorUid: 'TEACHER',
    authorRole: 'TEACHER',
    authorName: 'Sample TEACHER',
  });
  // The author changes it the same day.
  await saveEvaluation(
    schoolFor('TEACHER'),
    today,
    'kid1',
    'TEACHER',
    '午睡很好',
    await readNote('TEACHER'),
  );
  const note = (uid: string, kid = 'kid1', day = today) =>
    getDoc(evaluationDocument(schoolFor(uid), day, kid));
  for (const uid of ['ADMIN', 'TEACHER', 'PARENT', 'LINKED'])
    await assertSucceeds(note(uid));
  for (const uid of ['OTHER_PARENT', 'DISPLAY']) await assertFails(note(uid));
  // A guardian may look for a note not written yet, for their own child only.
  await assertSucceeds(note('PARENT', 'kid1', shiftDay(today, -1)));
  await assertFails(note('PARENT', 'kid2'));
  await assertFails(getDocs(collection(schoolFor('TEACHER'), 'evaluations')));
  await assertFails(getDocs(collection(schoolFor('PARENT'), 'evaluations')));
  // Even linked guardians cannot enumerate a child's private notes.
  await assertFails(
    getDocs(
      query(
        collection(schoolFor('PARENT'), 'evaluations'),
        where('studentId', '==', 'kid1'),
      ),
    ),
  );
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
  expect(seen.at(-1)?.[0]?.authorName).toBe('Sample TEACHER');
  expect(seen.at(-1)?.[0]).not.toHaveProperty('stars');
  stop();
});

test('two notes per child per day: nobody else writes over them', async () => {
  await saveEvaluation(schoolFor('TEACHER'), today, 'kid1', 'TEACHER', '很好');
  // The second note takes the second place, whoever writes it.
  await saveEvaluation(schoolFor('ADMIN'), today, 'kid1', 'ADMIN', '也很好');
  expect(await serverDoc(['evaluations', `${today}_kid1_2`])).toMatchObject({
    authorRole: 'ADMIN',
    text: '也很好',
  });
  // A third is refused, and neither note is written over.
  await expect(
    saveEvaluation(schoolFor('TEACHER'), today, 'kid1', 'TEACHER', '第三条'),
  ).rejects.toBeInstanceOf(AlreadyEvaluatedError);
  expect((await readNote('ADMIN')).text).toBe('很好');
  expect((await readNote('ADMIN', today, true)).text).toBe('也很好');
  // Both reach the parent, oldest last.
  const seen: Evaluation[][] = [];
  const stop = watchChildEvaluations(
    schoolFor('PARENT'),
    today,
    ['kid1'],
    (next) => seen.push(next),
    () => seen.push([]),
  );
  try {
    await expect
      .poll(() => seen.at(-1)?.map((note) => note.id), { timeout: 10_000 })
      .toHaveLength(2);
  } finally {
    stop();
  }
  for (const uid of ['OTHER_TEACHER', 'PARENT'])
    for (const id of [`${today}_kid1`, `${today}_kid1_2`])
      await assertFails(
        updateDoc(doc(schoolFor(uid), 'evaluations', id), {
          text: '改',
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        }),
      );
  // The teacher cannot change the administrator's note.
  await expect(
    saveEvaluation(
      schoolFor('TEACHER'),
      today,
      'kid1',
      'TEACHER',
      '改',
      await readNote('TEACHER', today, true),
    ),
  ).rejects.toThrow();
  const original = await readNote('ADMIN');
  await saveEvaluation(
    schoolFor('ADMIN'),
    today,
    'kid1',
    'ADMIN',
    '管理员修改',
    original,
  );
  expect(await readNote('PARENT')).toMatchObject({
    authorUid: 'TEACHER',
    updatedBy: 'ADMIN',
    text: '管理员修改',
  });
  // A stale draft does not overwrite the newer text.
  await expect(
    saveEvaluation(
      schoolFor('TEACHER'),
      today,
      'kid1',
      'TEACHER',
      '过期草稿',
      original,
    ),
  ).rejects.toThrow();
  // Another teacher cannot delete it; its author or an administrator can.
  await assertFails(
    deleteDoc(doc(schoolFor('OTHER_TEACHER'), 'evaluations', `${today}_kid1`)),
  );
  await deleteEvaluation(schoolFor('TEACHER'), await readNote('TEACHER'));
  expect(await serverDoc(['evaluations', `${today}_kid1`])).toBeUndefined();
  // Once one is deleted, its place is free again.
  await saveEvaluation(schoolFor('TEACHER'), today, 'kid1', 'TEACHER', '再写');
  expect(await serverDoc(['evaluations', `${today}_kid1`])).toMatchObject({
    authorRole: 'TEACHER',
    text: '再写',
  });
  await deleteEvaluation(
    schoolFor('ADMIN'),
    await readNote('ADMIN', today, true),
  );
  expect(await serverDoc(['evaluations', `${today}_kid1_2`])).toBeUndefined();
});

test('the rules refuse forged notes', async () => {
  const valid = {
    studentId: 'kid1',
    day: today,
    text: '很棒',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    authorUid: 'TEACHER',
    authorRole: 'TEACHER',
    authorName: 'Sample TEACHER',
  };
  const write = (
    uid: string,
    data: Record<string, unknown>,
    id = `${today}_kid1`,
  ) => setDoc(doc(schoolFor(uid), 'evaluations', id), data);
  for (const uid of ['PARENT', 'LINKED', 'DISPLAY'])
    await assertFails(
      write(uid, { ...valid, authorUid: uid, authorRole: 'PARENT' }),
    );
  // Only a child who came today (owner, 2026-12-28): kid2 has no
  // check-in, so no note; once checked in and clocked out, one is allowed.
  expect(
    await serverDoc(['attendanceDays', today, 'records', 'kid2']),
  ).toBeUndefined();
  await assertFails(
    write('TEACHER', { ...valid, studentId: 'kid2' }, `${today}_kid2`),
  );
  await environment!.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(
        context.firestore(),
        'schools',
        schoolId,
        'attendanceDays',
        today,
        'records',
        'kid2',
      ),
      { clockInAt: Timestamp.now(), clockOutAt: Timestamp.now() },
    );
  });
  await assertSucceeds(
    write('TEACHER', { ...valid, studentId: 'kid2' }, `${today}_kid2`),
  );
  await assertSucceeds(
    getDoc(doc(schoolFor('OTHER_PARENT'), 'evaluations', `${today}_kid2`)),
  );
  await assertFails(
    getDoc(doc(schoolFor('PARENT'), 'evaluations', `${today}_kid2`)),
  );
  // Notes carry no rating, and there is no third place.
  await assertFails(write('TEACHER', { ...valid, stars: 4 }));
  for (const id of [`${today}_kid1_3`, `${today}_kid1_1`, `${today}_kid1_2x`])
    await assertFails(write('TEACHER', valid, id));
  await assertFails(
    write('TEACHER', { ...valid, studentId: 'kid1_2' }, `${today}_kid1_2`),
  );
  await assertFails(write('TEACHER', { ...valid, text: '好'.repeat(201) }));
  await assertFails(write('TEACHER', { ...valid, text: '  ' }));
  await assertFails(write('TEACHER', { ...valid, authorUid: 'ADMIN' }));
  // The role and the name must be the author's own.
  await assertFails(write('TEACHER', { ...valid, authorRole: 'ADMIN' }));
  await assertFails(write('TEACHER', { ...valid, authorName: '园长' }));
  await assertFails(write('TEACHER', { ...valid, createdAt: Timestamp.now() }));
  await assertFails(write('TEACHER', { ...valid, extra: 'x' }));
  const yesterday = shiftDay(today, -1);
  await assertFails(
    write('TEACHER', { ...valid, day: yesterday }, `${yesterday}_kid1`),
  );
  await assertFails(write('TEACHER', valid, `${today}_kid2`));
  await assertFails(
    write('TEACHER', { ...valid, studentId: 'gone' }, `${today}_gone`),
  );
  await assertSucceeds(write('TEACHER', { ...valid, text: '好'.repeat(200) }));
  const saved = doc(schoolFor('ADMIN'), 'evaluations', `${today}_kid1`);
  for (const change of [
    { stars: 5 },
    { updatedBy: 'TEACHER' },
    { authorName: 'fake' },
    { day: yesterday },
    { studentId: 'kid2' },
  ])
    await assertFails(
      updateDoc(saved, {
        updatedAt: serverTimestamp(),
        updatedBy: 'ADMIN',
        ...change,
      }),
    );
  await assertFails(
    updateDoc(doc(schoolFor('TEACHER'), 'evaluations', `${today}_kid1`), {
      authorName: '园长',
      updatedAt: serverTimestamp(),
    }),
  );
  for (const uid of ['PARENT', 'DISPLAY'])
    await assertFails(
      deleteDoc(doc(schoolFor(uid), 'evaluations', `${today}_kid1`)),
    );
});

test('the administrator clears expired posts while teacher and guardian reads stop at seven days', async () => {
  const kept = shiftDay(today, -13);
  const old = shiftDay(today, -14);
  await environment!.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    for (const day of [old, kept, shiftDay(today, -7), shiftDay(today, -6)]) {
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
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        // Both authors share the cutoff. Edits use the original posting day.
        authorUid: day === shiftDay(today, -7) ? 'TEACHER' : 'ADMIN',
        authorRole: day === shiftDay(today, -7) ? 'TEACHER' : 'ADMIN',
        authorName: 'Sample Staff',
      });
    }
    await batch.commit();
  });
  const staffDoc = (uid: string, day: string) =>
    evaluationDocument(schoolFor(uid), day, 'kid1');
  await assertFails(getDoc(staffDoc('PARENT', old)));
  await assertFails(
    getDoc(doc(schoolFor('TEACHER'), 'announcements', 'a-' + old)),
  );
  const first = shiftDay(today, -6);
  const hidden = shiftDay(today, -7);
  expect(boardCutoff(today, 'evaluations')).toBe(first);
  expect(boardCutoff(today, 'announcements')).toBe(kept);
  for (const uid of ['PARENT', 'TEACHER', 'ADMIN']) {
    for (const day of [hidden, kept, old])
      await assertFails(getDoc(staffDoc(uid, day)));
    await assertSucceeds(getDoc(staffDoc(uid, first)));
    const posts = collection(schoolFor(uid), 'announcements');
    await assertSucceeds(getDoc(doc(posts, 'a-' + first)));
    if (uid !== 'ADMIN') {
      await assertFails(getDoc(doc(posts, 'a-' + kept)));
      await assertFails(getDoc(doc(posts, 'a-' + hidden)));
      await assertFails(getDocs(query(posts, where('day', '>=', kept))));
      await assertFails(
        getDocs(query(posts, where('day', 'in', [today, hidden]))),
      );
    } else {
      await assertSucceeds(getDoc(doc(posts, 'a-' + kept)));
    }
  }
  await assertSucceeds(
    getDocs(
      query(
        collection(schoolFor('TEACHER'), 'evaluations'),
        where('day', 'in', [first, today]),
      ),
    ),
  );
  await assertFails(
    getDocs(
      query(
        collection(schoolFor('TEACHER'), 'evaluations'),
        where('day', 'in', [first, hidden]),
      ),
    ),
  );
  await assertFails(
    getDocs(
      query(
        collection(schoolFor('PARENT'), 'evaluations'),
        where('day', '>=', first),
      ),
    ),
  );
  await assertFails(
    getDocs(
      query(
        collection(schoolFor('TEACHER'), 'evaluations'),
        where('day', '>=', first),
      ),
    ),
  );
  await assertFails(deleteDoc(staffDoc('TEACHER', hidden)));
  await assertFails(
    updateDoc(staffDoc('ADMIN', hidden), {
      text: 'expired',
      updatedAt: serverTimestamp(),
      updatedBy: 'ADMIN',
    }),
  );
  await assertFails(
    updateDoc(doc(schoolFor('ADMIN'), 'announcements', 'a-' + old), {
      text: 'expired',
      updatedAt: serverTimestamp(),
      updatedBy: 'ADMIN',
    }),
  );
  await assertFails(clearExpiredBoard(schoolFor('ADMIN'), shiftDay(today, 1)));
  expect(await serverDoc(['evaluations', first + '_kid1'])).toBeDefined();
  await assertSucceeds(getDoc(staffDoc('ADMIN', first)));
  await assertFails(
    getDoc(doc(schoolFor('PARENT'), 'announcements', 'a-' + old)),
  );
  for (const [uid, audience] of [
    ['TEACHER', 'teacher'],
    ['PARENT', 'parent'],
  ] as const) {
    const recentPosts: Announcement[][] = [];
    const stopPosts = watchAnnouncements(
      schoolFor(uid),
      today,
      audience,
      (items) => recentPosts.push(items),
      () => recentPosts.push([]),
    );
    try {
      await expect
        .poll(() => recentPosts.at(-1)?.map((item) => item.day), {
          timeout: 10000,
        })
        .toEqual([first]);
    } finally {
      stopPosts();
    }
  }
  await assertFails(deleteDoc(staffDoc('TEACHER', kept)));
  await assertFails(
    updateDoc(staffDoc('ADMIN', old), {
      text: 'expired',
      updatedAt: serverTimestamp(),
      updatedBy: 'ADMIN',
    }),
  );
  await assertSucceeds(
    updateDoc(staffDoc('ADMIN', first), {
      text: 'edited',
      updatedAt: serverTimestamp(),
      updatedBy: 'ADMIN',
    }),
  );
  const original = await readNote('ADMIN', first);
  await saveEvaluation(
    schoolFor('ADMIN'),
    first,
    'kid1',
    'ADMIN',
    '复核通过',
    original,
  );
  expect(await readNote('ADMIN', first)).toMatchObject({
    text: '复核通过',
  });
  const history: Evaluation[][] = [];
  const stop = watchStaffEvaluations(
    schoolFor('ADMIN'),
    today,
    (next) => history.push([...next.values()]),
    () => history.push([]),
    true,
  );
  try {
    await expect
      .poll(
        () =>
          history
            .at(-1)
            ?.map((item) => item.day)
            .sort(),
        { timeout: 10000 },
      )
      .toEqual([first]);
    expect(history.at(-1)?.find((item) => item.day === first)?.text).toBe(
      '复核通过',
    );
  } finally {
    stop();
  }
  // Guardian reads stop at seven days even before cleanup.
  const shown: Evaluation[][] = [];
  const stopParent = watchChildEvaluations(
    schoolFor('PARENT'),
    today,
    ['kid1'],
    (next) => shown.push(next),
    () => shown.push([]),
  );
  try {
    await expect
      .poll(() => shown.at(-1)?.map((item) => item.day), { timeout: 10000 })
      .toEqual([first]);
  } finally {
    stopParent();
  }
  await expect(
    clearExpiredBoard(schoolFor('TEACHER'), today),
  ).rejects.toThrow();
  await clearExpiredBoard(schoolFor('ADMIN'), today);
  expect(await serverDoc(['evaluations', `${old}_kid1`])).toBeUndefined();
  for (const day of [kept, hidden])
    expect(await serverDoc(['evaluations', day + '_kid1'])).toBeUndefined();
  expect(await serverDoc(['evaluations', first + '_kid1'])).toBeDefined();
  expect(await serverDoc(['announcements', 'a-' + hidden])).toBeDefined();
  expect(await serverDoc(['announcements', `a-${old}`])).toBeUndefined();
  expect(await serverDoc(['announcements', `a-${kept}`])).toBeDefined();
});

test('the unattended job is scoped, retryable, and defaults to a preview', async () => {
  const parts = ['announcements', 'evaluations'] as const;
  const expired = shiftDay(today, -14);
  const keptFor = (part: (typeof parts)[number]) => boardCutoff(today, part);
  const expiredFor = (part: (typeof parts)[number]) =>
    shiftDay(keptFor(part), -1);
  const other = schoolId + '-other';
  await environment!.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = writeBatch(db);
    // Exercise pagination with a full page followed by a partial page.
    for (let i = 0; i < 250; i++)
      batch.set(doc(db, 'schools', schoolId, 'announcements', 'expired-' + i), {
        day: expired,
      });
    for (const part of parts) {
      for (const day of [keptFor(part), expiredFor(part)])
        batch.set(doc(db, 'schools', schoolId, part, day), { day });
      batch.set(doc(db, 'schools', other, part, expired), { day: expired });
    }
    batch.set(doc(db, 'schools', schoolId, 'attendanceDays', expired), {
      day: expired,
    });
    await batch.commit();
  });
  const run = (...args: string[]) =>
    execFileSync(process.execPath, ['scripts/cleanup-board.mjs', ...args], {
      env: {
        ...process.env,
        BOARD_CLEANUP_CREDENTIALS: '',
        FIREBASE_PROJECT_ID: projectId,
        BOARD_SCHOOL_ID: schoolId,
        FIRESTORE_EMULATOR_HOST: emulatorHost + ':' + emulatorPort,
      },
      encoding: 'utf8',
      timeout: 18000,
    });
  const preview = run();
  expect(preview).toContain('dryRun: true');
  expect(preview).toContain('count: 251');
  for (const part of parts)
    expect(await serverDoc([part, expiredFor(part)])).toBeDefined();
  const result = run('--delete');
  expect(result).toContain('dryRun: false');
  expect(result).toContain('count: 251');
  expect(run('--delete').match(/count: 0/g)).toHaveLength(2);
  for (const part of parts) {
    expect(await serverDoc([part, expiredFor(part)])).toBeUndefined();
    expect(await serverDoc([part, keptFor(part)])).toBeDefined();
  }
  expect(await serverDoc(['attendanceDays', expired])).toBeDefined();
  await environment!.withSecurityRulesDisabled(async (context) => {
    for (const part of parts)
      expect(
        (
          await getDoc(
            doc(context.firestore(), 'schools', other, part, expired),
          )
        ).exists(),
      ).toBe(true);
  });
});
