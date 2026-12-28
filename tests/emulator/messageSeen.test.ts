import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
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
  deletePrivateMessage,
  markMessageSeen,
  messageSeenDocument,
  watchMessageReceipt,
  writePrivateMessage,
  type MessageDay,
  type MessageReceipt,
} from '../../src/features/pickup/privateMessages';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

/** Read marks (owner, 2026-12-28): staff Read tells the sender, and the mark
 * goes with the message. */
const projectId = 'demo-sunflower-message-seen';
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
  schoolId = `message-seen-school-${++schoolCount}`;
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

const seenDoc = (uid: string, kind: MessageDay = 'pickupMessageDays') =>
  messageSeenDocument(schoolFor(uid), kind, today, 'kid-1');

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

test('a teacher marks a message read; staff and the sender see it, nobody else does', async () => {
  await savePickupMessage(
    schoolFor('PARENT'),
    today,
    'kid-1',
    'PARENT',
    undefined,
    '奶奶来接',
  );
  const sentAt = await messageAt('pickupMessageDays');
  await markMessageSeen(
    schoolFor('TEACHER'),
    'pickupMessageDays',
    today,
    'kid-1',
    'TEACHER',
    sentAt,
  );
  const stored = await serverDoc(['pickupMessageDays', today, 'seen', 'kid-1']);
  expect(stored).toMatchObject({ seenBy: 'TEACHER', adminOnly: false });
  expect((stored!.messageAt as Timestamp).toMillis()).toBe(sentAt);
  // Marking again is harmless.
  await markMessageSeen(
    schoolFor('ADMIN'),
    'pickupMessageDays',
    today,
    'kid-1',
    'ADMIN',
    sentAt,
  );
  for (const uid of ['ADMIN', 'TEACHER', 'PARENT'])
    await assertSucceeds(getDoc(seenDoc(uid)));
  for (const uid of ['LINKED', 'OTHER_PARENT', 'DISPLAY'])
    await assertFails(getDoc(seenDoc(uid)));
  // A changed message is not marked.
  await expect(
    markMessageSeen(
      schoolFor('ADMIN'),
      'pickupMessageDays',
      today,
      'kid-1',
      'ADMIN',
      sentAt - 1,
    ),
  ).rejects.toThrow();
});

test('the sender’s receipt says read, until a reply or a new message', async () => {
  const parent = schoolFor('PARENT');
  await saveDropoffMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '晚点到',
  );
  const receipts: (MessageReceipt | null | undefined)[] = [];
  const stop = watchMessageReceipt(
    parent,
    'dropoffEstimateDays',
    today,
    'kid-1',
    (receipt) => receipts.push(receipt),
    () => receipts.push(undefined),
  );
  await expect
    .poll(() => receipts.at(-1)?.message, { timeout: 10_000 })
    .toBe('晚点到');
  expect(receipts.at(-1)?.seen).toBeFalsy();
  await markMessageSeen(
    schoolFor('TEACHER'),
    'dropoffEstimateDays',
    today,
    'kid-1',
    'TEACHER',
    await messageAt('dropoffEstimateDays'),
  );
  await expect
    .poll(() => receipts.at(-1)?.seen, { timeout: 10_000 })
    .toBe(true);
  // A changed message drops the read mark.
  await saveDropoffMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    { receipt: await receiptOf('dropoffEstimateDays') },
    '晚二十分钟',
  );
  await expect
    .poll(() => receipts.at(-1)?.message, { timeout: 10_000 })
    .toBe('晚二十分钟');
  await expect
    .poll(() => receipts.at(-1)?.seen ?? false, { timeout: 10_000 })
    .toBe(false);
  expect(
    await serverDoc(['dropoffEstimateDays', today, 'seen', 'kid-1']),
  ).toBeUndefined();
  stop();
});

test('a teacher cannot mark, or read the mark on, an administrators-only message', async () => {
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
    markMessageSeen(
      schoolFor('TEACHER'),
      'pickupMessageDays',
      today,
      'kid-1',
      'TEACHER',
      sentAt,
    ),
  ).rejects.toThrow();
  await markMessageSeen(
    schoolFor('ADMIN'),
    'pickupMessageDays',
    today,
    'kid-1',
    'ADMIN',
    sentAt,
  );
  expect(
    await serverDoc(['pickupMessageDays', today, 'seen', 'kid-1']),
  ).toMatchObject({ adminOnly: true });
  await assertFails(getDoc(seenDoc('TEACHER')));
  await assertSucceeds(getDoc(seenDoc('PARENT')));
});

test('the rules refuse forged read marks', async () => {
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
    seenAt: serverTimestamp(),
    seenBy: 'ADMIN',
    adminOnly: false,
    messageAt: sentAt,
  };
  const write = (uid: string, data: Record<string, unknown>, kid = 'kid-1') =>
    setDoc(
      messageSeenDocument(schoolFor(uid), 'pickupMessageDays', today, kid),
      data,
    );
  await assertFails(write('ADMIN', { ...valid, seenBy: 'TEACHER' }));
  await assertFails(write('ADMIN', { ...valid, seenAt: Timestamp.now() }));
  await assertFails(write('ADMIN', { ...valid, adminOnly: true }));
  await assertFails(
    write('ADMIN', { ...valid, messageAt: Timestamp.fromMillis(1) }),
  );
  await assertFails(write('ADMIN', { ...valid, extra: 'x' }));
  // Parents and the display may not mark, even as themselves.
  for (const uid of ['PARENT', 'LINKED', 'DISPLAY'])
    await assertFails(write(uid, { ...valid, seenBy: uid }));
  // No message, no mark.
  await assertFails(write('ADMIN', valid, 'kid-2'));
  await assertSucceeds(write('ADMIN', valid));
  // Only staff or the sender delete it.
  for (const uid of ['LINKED', 'OTHER_PARENT', 'DISPLAY'])
    await assertFails(deleteDoc(seenDoc(uid)));
});

test('the mark goes with the message: staff deletion, withdrawal, check-in and clock-out', async () => {
  const parent = schoolFor('PARENT');
  const mark = async (kind: MessageDay) =>
    markMessageSeen(
      schoolFor('TEACHER'),
      kind,
      today,
      'kid-1',
      'TEACHER',
      await messageAt(kind),
    );
  const gone = async (kind: MessageDay) =>
    expect(await serverDoc([kind, today, 'seen', 'kid-1'])).toBeUndefined();

  // Staff deletion.
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '奶奶来接',
  );
  await mark('pickupMessageDays');
  await deletePrivateMessage(
    schoolFor('TEACHER'),
    'pickupMessageDays',
    today,
    'kid-1',
  );
  await gone('pickupMessageDays');

  // The sender withdraws it.
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '爷爷来接',
  );
  await mark('pickupMessageDays');
  await writePrivateMessage(
    parent,
    'pickupMessageDays',
    today,
    'kid-1',
    'PARENT',
    await receiptOf('pickupMessageDays'),
    '',
  );
  await gone('pickupMessageDays');

  // Check-in clears the attendance message and its mark.
  await saveDropoffMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '晚点到',
  );
  await mark('dropoffEstimateDays');
  await saveAttendance(
    schoolFor('ADMIN'),
    today,
    'kid-1',
    'in',
    undefined,
    'ADMIN',
  );
  await gone('dropoffEstimateDays');
  const record = await serverDoc(['attendanceDays', today, 'records', 'kid-1']);
  const expected = { clockInAt: (record!.clockInAt as Timestamp).toMillis() };

  // Clock-out clears the pickup message and its mark.
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '爸爸来接',
  );
  await mark('pickupMessageDays');
  await saveAttendance(
    schoolFor('TEACHER'),
    today,
    'kid-1',
    'out',
    expected,
    'TEACHER',
  );
  await gone('pickupMessageDays');
});
