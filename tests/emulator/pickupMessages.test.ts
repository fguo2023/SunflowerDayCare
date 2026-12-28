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
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { saveAttendance } from '../../src/features/attendance/firebaseAttendance';
import {
  parsePickupMessage,
  pickupMessageDocument,
  savePickupMessage,
  watchPickupMessages,
} from '../../src/features/pickup/pickupMessages';
import {
  deletePrivateMessage,
  messageOwnerDocument,
  staffMessages,
} from '../../src/features/pickup/privateMessages';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-pickup-message';
const today = schoolDayAt(Date.now());
const [year, month, date] = today.split('-').map(Number);
const yesterday = new Date(Date.UTC(year, month - 1, date - 1))
  .toISOString()
  .slice(0, 10);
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

/** One school: an administrator, a teacher, a display, two parents (one
 * linked to kid-1 as mother, one linked to kid-2), and two students. */
async function seed() {
  schoolId = `pickup-message-school-${++schoolCount}`;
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
    batch.set(doc(school, 'guardians', 'kid-1', 'grants', 'PARENT'), {
      authorized: true,
      relationship: 'mother',
      relationshipNote: '',
    });
    batch.set(doc(school, 'guardians', 'kid-2', 'grants', 'OTHER_PARENT'), {
      authorized: true,
      relationship: 'father',
      relationshipNote: '',
    });
    batch.set(doc(school, 'guardians', 'kid-1', 'grants', 'LINKED'), {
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

async function checkIn(studentId: string) {
  const admin = schoolFor('ADMIN');
  await saveAttendance(admin, today, studentId, 'in', undefined, 'ADMIN');
  const record = await serverDoc([
    'attendanceDays',
    today,
    'records',
    studentId,
  ]);
  return {
    clockInAt: (record!.clockInAt as Timestamp).toMillis(),
  };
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

test('a parent sends one pickup message with no countdown, updates and deletes it; staff read it, the display does not', async () => {
  const parent = schoolFor('PARENT');
  const record = (role: string) =>
    pickupMessageDocument(schoolFor(role), today, 'kid-1');
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '奶奶来接',
  );
  const sent = parsePickupMessage((await getDoc(record('TEACHER'))).data());
  expect(sent).toMatchObject({
    message: '奶奶来接',
    relationship: { relationship: 'mother', relationshipNote: '' },
  });
  expect((await getDoc(record('ADMIN'))).data()).not.toHaveProperty(
    'guardianUid',
  );
  await assertSucceeds(
    getDocs(
      collection(schoolFor('ADMIN'), 'pickupMessageDays', today, 'records'),
    ),
  );
  const owner = messageOwnerDocument(
    parent,
    'pickupMessageDays',
    today,
    'kid-1',
  );
  // The sender reads back their own copy of the text (owner, 2026-12-28).
  expect((await getDoc(owner)).data()).toMatchObject({
    guardianUid: 'PARENT',
    message: '奶奶来接',
  });
  expect(Object.keys((await getDoc(owner)).data()!).sort()).toEqual([
    'adminOnly',
    'guardianUid',
    'message',
    'submittedAt',
  ]);
  for (const role of ['PARENT', 'LINKED', 'DISPLAY', 'OTHER_PARENT']) {
    await assertFails(getDoc(record(role)));
    await assertFails(
      getDocs(
        collection(schoolFor(role), 'pickupMessageDays', today, 'records'),
      ),
    );
    await assertFails(deleteDoc(record(role)));
  }
  await assertFails(
    getDoc(
      messageOwnerDocument(
        schoolFor('LINKED'),
        'pickupMessageDays',
        today,
        'kid-1',
      ),
    ),
  );
  await expect(
    savePickupMessage(
      schoolFor('LINKED'),
      today,
      'kid-1',
      'LINKED',
      sent!,
      '另一条',
    ),
  ).rejects.toThrow();
  await assertFails(
    getDocs(collection(parent, 'pickupMessageDays', today, 'owners')),
  );
  // The copy must match the staff text; it cannot be edited on its own.
  await assertFails(updateDoc(owner, { message: '与正文不同' }));
  // Only one: a new message must start from the one there.
  await expect(
    savePickupMessage(parent, today, 'kid-1', 'PARENT', undefined, '另一条'),
  ).rejects.toThrow();
  await savePickupMessage(parent, today, 'kid-1', 'PARENT', sent!, '晚十分钟');
  const updated = parsePickupMessage((await getDoc(record('ADMIN'))).data());
  expect(updated?.message).toBe('晚十分钟');
  await savePickupMessage(parent, today, 'kid-1', 'PARENT', updated!, '');
  expect((await getDoc(record('ADMIN'))).exists()).toBe(false);
});

test('teachers and administrators receive a pickup message live', async () => {
  for (const role of ['TEACHER', 'ADMIN']) {
    const received = new Promise<string | undefined>((resolve, reject) => {
      const stop = watchPickupMessages(
        schoolFor(role),
        today,
        (messages) => {
          const message = messages?.get('kid-1')?.message;
          if (message) {
            stop();
            resolve(message);
          }
        },
        () => reject(new Error(`${role} could not watch pickup messages`)),
      );
    });
    if (role === 'TEACHER')
      await savePickupMessage(
        schoolFor('PARENT'),
        today,
        'kid-1',
        'PARENT',
        undefined,
        '奶奶来接',
      );
    await expect(received).resolves.toBe('奶奶来接');
  }
});

test('a message marked administrators only is hidden from teachers', async () => {
  const parent = schoolFor('PARENT');
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '家里有事',
    true,
  );
  const record = (role: string) =>
    pickupMessageDocument(schoolFor(role), today, 'kid-1');
  expect(
    parsePickupMessage((await getDoc(record('ADMIN'))).data()),
  ).toMatchObject({ message: '家里有事', adminOnly: true });
  const all = await getDocs(
    staffMessages(schoolFor('ADMIN'), 'pickupMessageDays', today, true),
  );
  expect(all.docs.map((d) => d.id)).toEqual(['kid-1']);
  await assertFails(getDoc(record('TEACHER')));
  await assertFails(
    getDocs(
      collection(schoolFor('TEACHER'), 'pickupMessageDays', today, 'records'),
    ),
  );
  const teacherView = await getDocs(
    staffMessages(schoolFor('TEACHER'), 'pickupMessageDays', today, false),
  );
  expect(teacherView.empty).toBe(true);
  // The sender sees the choice on the receipt.
  const owner = messageOwnerDocument(
    parent,
    'pickupMessageDays',
    today,
    'kid-1',
  );
  expect((await getDoc(owner)).data()).toMatchObject({ adminOnly: true });
  // The receipt cannot claim a different choice from the message.
  await assertFails(updateDoc(owner, { adminOnly: false }));
  // Unticking on change shows it to teachers again.
  const receipt = {
    submittedAt: (await getDoc(owner)).get('submittedAt').toMillis(),
  };
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    receipt,
    '家里有事',
    false,
  );
  expect((await getDoc(record('TEACHER'))).get('message')).toBe('家里有事');
  // A teacher still clears it on clock-out or delete.
  await deletePrivateMessage(
    schoolFor('TEACHER'),
    'pickupMessageDays',
    today,
    'kid-1',
  );
});

test('staff delete a pickup message for everyone; the display and other parents cannot', async () => {
  const parent = schoolFor('PARENT');
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '奶奶来接',
  );
  for (const role of ['DISPLAY', 'LINKED', 'OTHER_PARENT'])
    await assertFails(
      deletePrivateMessage(
        schoolFor(role),
        'pickupMessageDays',
        today,
        'kid-1',
      ),
    );
  expect(
    await serverDoc(['pickupMessageDays', today, 'records', 'kid-1']),
  ).toBeDefined();
  await deletePrivateMessage(
    schoolFor('TEACHER'),
    'pickupMessageDays',
    today,
    'kid-1',
  );
  expect(
    await serverDoc(['pickupMessageDays', today, 'records', 'kid-1']),
  ).toBeUndefined();
  expect(
    await serverDoc(['pickupMessageDays', today, 'owners', 'kid-1']),
  ).toBeUndefined();
  // The parent may send a new one afterwards.
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '爸爸来接',
  );
  await deletePrivateMessage(
    schoolFor('ADMIN'),
    'pickupMessageDays',
    today,
    'kid-1',
  );
  expect(
    await serverDoc(['pickupMessageDays', today, 'owners', 'kid-1']),
  ).toBeUndefined();
});

test('clock-out deletes the pickup message and no new one is accepted after it', async () => {
  const parent = schoolFor('PARENT');
  const expected = await checkIn('kid-1');
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '爸爸来接',
  );
  await saveAttendance(
    schoolFor('TEACHER'),
    today,
    'kid-1',
    'out',
    expected,
    'TEACHER',
  );
  expect(
    await serverDoc(['pickupMessageDays', today, 'records', 'kid-1']),
  ).toBeUndefined();
  expect(
    await serverDoc(['pickupMessageDays', today, 'owners', 'kid-1']),
  ).toBeUndefined();
  await expect(
    savePickupMessage(parent, today, 'kid-1', 'PARENT', undefined, '迟到'),
  ).rejects.toThrow();
});

test('the rules refuse forged pickup messages', async () => {
  const parent = schoolFor('PARENT');
  const record = pickupMessageDocument(parent, today, 'kid-1');
  const message = (extra: Record<string, unknown> = {}) => ({
    message: '奶奶来接',
    adminOnly: false,
    submittedAt: serverTimestamp(),
    relationship: 'mother',
    relationshipNote: '',
    ...extra,
  });
  for (const text of [
    '一二三四五六七八九十一二三四五六七八九十多',
    '   ',
    'a\nb',
    '',
    5,
    null,
  ])
    await assertFails(setDoc(record, message({ message: text })));
  await assertFails(setDoc(record, message({ guardianUid: 'PARENT' })));
  await assertFails(setDoc(record, message({ relationship: 'father' })));
  await assertFails(setDoc(record, message({ submittedAt: Timestamp.now() })));
  await assertFails(setDoc(record, message({ minutes: 10 })));
  await assertFails(setDoc(record, message({ adminOnly: 'yes' })));
  // The message and its receipt must be written together.
  await assertFails(setDoc(record, message()));
  await assertFails(
    setDoc(messageOwnerDocument(parent, 'pickupMessageDays', today, 'kid-1'), {
      guardianUid: 'PARENT',
      submittedAt: serverTimestamp(),
    }),
  );
  await assertFails(
    setDoc(pickupMessageDocument(parent, yesterday, 'kid-1'), message()),
  );
  for (const role of ['TEACHER', 'ADMIN', 'DISPLAY'])
    await assertFails(
      setDoc(pickupMessageDocument(schoolFor(role), today, 'kid-1'), message()),
    );
  await assertFails(
    setDoc(
      pickupMessageDocument(schoolFor('OTHER_PARENT'), today, 'kid-1'),
      message({ relationship: 'father' }),
    ),
  );
  await assertFails(
    setDoc(
      record,
      message({ message: '一二三四五六七八九十一二三四五六七八九十' }),
    ),
  );
  await assertFails(
    deleteDoc(pickupMessageDocument(schoolFor('DISPLAY'), today, 'kid-1')),
  );
  await assertFails(
    deleteDoc(pickupMessageDocument(schoolFor('OTHER_PARENT'), today, 'kid-1')),
  );
  await savePickupMessage(
    parent,
    today,
    'kid-1',
    'PARENT',
    undefined,
    '一二三四五六七八九十一二三四五六七八九十',
  );
  // Staff may clear it.
  await assertSucceeds(
    deleteDoc(pickupMessageDocument(schoolFor('TEACHER'), today, 'kid-1')),
  );
});
