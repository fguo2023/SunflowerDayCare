import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { saveAttendance } from '../../src/features/attendance/firebaseAttendance';
import { saveDropoffMessage } from '../../src/features/pickup/dropoffEstimates';
import { savePickupMessage } from '../../src/features/pickup/pickupMessages';
import {
  AlreadyRepliedError,
  deletePrivateMessage,
  messageReplyDocument,
  replyToMessage,
  watchMessageReceipt,
  writePrivateMessage,
  type MessageDay,
  type MessageReceipt,
} from '../../src/features/pickup/privateMessages';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

/** Staff replies (owner, 2026-12-28): one per message, 1-20 characters,
 * read by staff and the sender alone, gone with the message. */
const projectId = 'demo-sunflower-message-reply';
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
  schoolId = `message-reply-school-${++schoolCount}`;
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
    for (const id of ['kid-1', 'kid-2'])
      batch.set(doc(school, 'students', id), { active: true, name: id });
    for (const [kid, uid] of [
      ['kid-1', 'PARENT'],
      ['kid-2', 'OTHER_PARENT'],
      ['kid-1', 'LINKED'],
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

async function messageAt(kind: MessageDay, studentId = 'kid-1') {
  const record = await serverDoc([kind, today, 'records', studentId]);
  return (record!.submittedAt as Timestamp).toMillis();
}

async function receiptOf(kind: MessageDay) {
  const owner = await serverDoc([kind, today, 'owners', 'kid-1']);
  return { submittedAt: (owner!.submittedAt as Timestamp).toMillis() };
}

async function checkIn(studentId: string) {
  await saveAttendance(
    schoolFor('ADMIN'),
    today,
    studentId,
    'in',
    undefined,
    'ADMIN',
  );
  const record = await serverDoc([
    'attendanceDays',
    today,
    'records',
    studentId,
  ]);
  return { clockInAt: (record!.clockInAt as Timestamp).toMillis() };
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

test('a teacher replies once; staff and the sender read it, nobody else does', async () => {
  const parent = schoolFor('PARENT');
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '奶奶来接',
  );
  const sentAt = await messageAt('pickupMessageDays');
  await replyToMessage(
    schoolFor('TEACHER'),
    'pickupMessageDays',
    today,
    'kid-1',
    'TEACHER',
    sentAt,
    '  收到，谢谢  ',
  );
  const stored = await serverDoc([
    'pickupMessageDays',
    today,
    'replies',
    'kid-1',
  ]);
  expect(stored).toMatchObject({
    reply: '收到，谢谢',
    repliedBy: 'TEACHER',
    adminOnly: false,
  });
  expect((stored!.messageAt as Timestamp).toMillis()).toBe(sentAt);

  // At most one reply: a second one is refused, by the client and the rules.
  await expect(
    replyToMessage(
      schoolFor('ADMIN'),
      'pickupMessageDays',
      today,
      'kid-1',
      'ADMIN',
      sentAt,
      '好的',
    ),
  ).rejects.toBeInstanceOf(AlreadyRepliedError);
  await assertFails(
    setDoc(
      messageReplyDocument(
        schoolFor('ADMIN'),
        'pickupMessageDays',
        today,
        'kid-1',
      ),
      {
        reply: '改一下',
        repliedAt: serverTimestamp(),
        repliedBy: 'ADMIN',
        adminOnly: false,
        messageAt: Timestamp.fromMillis(sentAt),
      },
    ),
  );

  const reply = (uid: string) =>
    getDoc(
      messageReplyDocument(schoolFor(uid), 'pickupMessageDays', today, 'kid-1'),
    );
  for (const uid of ['ADMIN', 'TEACHER', 'PARENT'])
    await assertSucceeds(reply(uid));
  // Another guardian of the same child, another parent and the display cannot.
  for (const uid of ['LINKED', 'OTHER_PARENT', 'DISPLAY'])
    await assertFails(reply(uid));
  // Teachers list replies only with the administrators-only filter.
  await assertFails(
    getDocs(
      collection(schoolFor('TEACHER'), 'pickupMessageDays', today, 'replies'),
    ),
  );
  await assertSucceeds(
    getDocs(
      collection(schoolFor('ADMIN'), 'pickupMessageDays', today, 'replies'),
    ),
  );
  for (const uid of ['PARENT', 'DISPLAY'])
    await assertFails(
      getDocs(
        collection(schoolFor(uid), 'pickupMessageDays', today, 'replies'),
      ),
    );
});

test('the sender receives the reply live with their receipt', async () => {
  const parent = schoolFor('PARENT');
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '晚到十分钟',
  );
  const seen: (MessageReceipt | null | undefined)[] = [];
  const stop = watchMessageReceipt(
    parent,
    'pickupMessageDays',
    today,
    'kid-1',
    (receipt) => seen.push(receipt),
    () => seen.push(undefined),
  );
  await expect
    .poll(() => seen.at(-1)?.message, { timeout: 10_000 })
    .toBe('晚到十分钟');
  expect(seen.at(-1)?.reply).toBeUndefined();
  await replyToMessage(
    schoolFor('ADMIN'),
    'pickupMessageDays',
    today,
    'kid-1',
    'ADMIN',
    await messageAt('pickupMessageDays'),
    '好的',
  );
  await expect.poll(() => seen.at(-1)?.reply, { timeout: 10_000 }).toBe('好的');
  // A changed message drops the old reply.
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    await receiptOf('pickupMessageDays'),
    '晚到二十分钟',
  );
  await expect
    .poll(() => seen.at(-1)?.message, { timeout: 10_000 })
    .toBe('晚到二十分钟');
  expect(seen.at(-1)?.reply).toBeUndefined();
  expect(
    await serverDoc(['pickupMessageDays', today, 'replies', 'kid-1']),
  ).toBeUndefined();
  stop();
});

test('a teacher cannot reply to, or read a reply to, an administrators-only message', async () => {
  await savePickupMessage(
    schoolFor('PARENT'),
    today,
    'kid-1',
    'PARENT',
    undefined,
    '家里有事',
    true,
  );
  const sentAt = await messageAt('pickupMessageDays');
  await expect(
    replyToMessage(
      schoolFor('TEACHER'),
      'pickupMessageDays',
      today,
      'kid-1',
      'TEACHER',
      sentAt,
      '收到',
    ),
  ).rejects.toThrow();
  await assertFails(
    setDoc(
      messageReplyDocument(
        schoolFor('TEACHER'),
        'pickupMessageDays',
        today,
        'kid-1',
      ),
      {
        reply: '收到',
        repliedAt: serverTimestamp(),
        repliedBy: 'TEACHER',
        adminOnly: false,
        messageAt: Timestamp.fromMillis(sentAt),
      },
    ),
  );
  await replyToMessage(
    schoolFor('ADMIN'),
    'pickupMessageDays',
    today,
    'kid-1',
    'ADMIN',
    sentAt,
    '收到',
  );
  expect(
    await serverDoc(['pickupMessageDays', today, 'replies', 'kid-1']),
  ).toMatchObject({ adminOnly: true });
  await assertFails(
    getDoc(
      messageReplyDocument(
        schoolFor('TEACHER'),
        'pickupMessageDays',
        today,
        'kid-1',
      ),
    ),
  );
  await assertSucceeds(
    getDoc(
      messageReplyDocument(
        schoolFor('PARENT'),
        'pickupMessageDays',
        today,
        'kid-1',
      ),
    ),
  );
});

test('the rules refuse forged replies', async () => {
  await savePickupMessage(
    schoolFor('PARENT'),
    today,
    'kid-1',
    'PARENT',
    undefined,
    '奶奶来接',
  );
  const sentAt = Timestamp.fromMillis(await messageAt('pickupMessageDays'));
  const valid = {
    reply: '收到',
    repliedAt: serverTimestamp(),
    repliedBy: 'ADMIN',
    adminOnly: false,
    messageAt: sentAt,
  };
  const write = (uid: string, data: Record<string, unknown>, kid = 'kid-1') =>
    setDoc(
      messageReplyDocument(schoolFor(uid), 'pickupMessageDays', today, kid),
      data,
    );
  await assertFails(write('ADMIN', { ...valid, reply: '好'.repeat(21) }));
  await assertFails(write('ADMIN', { ...valid, reply: '   ' }));
  await assertFails(write('ADMIN', { ...valid, reply: '收到\n谢谢' }));
  await assertFails(write('ADMIN', { ...valid, repliedBy: 'TEACHER' }));
  await assertFails(write('ADMIN', { ...valid, repliedAt: Timestamp.now() }));
  await assertFails(write('ADMIN', { ...valid, adminOnly: true }));
  await assertFails(
    write('ADMIN', { ...valid, messageAt: Timestamp.fromMillis(1) }),
  );
  await assertFails(write('ADMIN', { ...valid, extra: 'x' }));
  // Parents and the display may not reply, even as themselves.
  for (const uid of ['PARENT', 'LINKED', 'DISPLAY'])
    await assertFails(write(uid, { ...valid, repliedBy: uid }));
  // No message, no reply.
  await assertFails(write('ADMIN', valid, 'kid-2'));
  await assertSucceeds(write('ADMIN', { ...valid, reply: '好'.repeat(20) }));
  // Only staff or the sender delete it.
  for (const uid of ['LINKED', 'OTHER_PARENT', 'DISPLAY'])
    await assertFails(
      deleteDoc(
        messageReplyDocument(
          schoolFor(uid),
          'pickupMessageDays',
          today,
          'kid-1',
        ),
      ),
    );
});

test('the reply goes with the message: staff deletion, check-in and clock-out', async () => {
  const parent = schoolFor('PARENT');
  // Staff deletion.
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '奶奶来接',
  );
  await replyToMessage(
    schoolFor('TEACHER'),
    'pickupMessageDays',
    today,
    'kid-1',
    'TEACHER',
    await messageAt('pickupMessageDays'),
    '收到',
  );
  await deletePrivateMessage(
    schoolFor('TEACHER'),
    'pickupMessageDays',
    today,
    'kid-1',
  );
  expect(
    await serverDoc(['pickupMessageDays', today, 'replies', 'kid-1']),
  ).toBeUndefined();

  // Check-in clears the attendance message and its reply.
  await saveDropoffMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '晚点到',
  );
  await replyToMessage(
    schoolFor('TEACHER'),
    'dropoffEstimateDays',
    today,
    'kid-1',
    'TEACHER',
    await messageAt('dropoffEstimateDays'),
    '好的',
  );
  const expected = await checkIn('kid-1');
  for (const part of ['records', 'owners', 'replies'])
    expect(
      await serverDoc(['dropoffEstimateDays', today, part, 'kid-1']),
    ).toBeUndefined();

  // Clock-out clears the pickup message and its reply.
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '爸爸来接',
  );
  await replyToMessage(
    schoolFor('TEACHER'),
    'pickupMessageDays',
    today,
    'kid-1',
    'TEACHER',
    await messageAt('pickupMessageDays'),
    '收到',
  );
  await saveAttendance(
    schoolFor('TEACHER'),
    today,
    'kid-1',
    'out',
    expected,
    'TEACHER',
  );
  for (const part of ['records', 'owners', 'replies'])
    expect(
      await serverDoc(['pickupMessageDays', today, part, 'kid-1']),
    ).toBeUndefined();
});

test('the sender withdrawing the message takes the reply with it', async () => {
  const parent = schoolFor('PARENT');
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '奶奶来接',
  );
  await replyToMessage(
    schoolFor('ADMIN'),
    'pickupMessageDays',
    today,
    'kid-1',
    'ADMIN',
    await messageAt('pickupMessageDays'),
    '收到',
  );
  // An empty message withdraws it, as the parent's Delete does.
  await writePrivateMessage(
    parent,
    'pickupMessageDays',
    today,
    'kid-1',
    'PARENT',
    await receiptOf('pickupMessageDays'),
    '',
  );
  for (const part of ['records', 'owners', 'replies'])
    expect(
      await serverDoc(['pickupMessageDays', today, part, 'kid-1']),
    ).toBeUndefined();
});
