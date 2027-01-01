import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, writeBatch } from 'firebase/firestore';
import { afterAll, beforeEach, test } from 'vitest';
import { saveAttendance } from '../../src/features/attendance/firebaseAttendance';
import {
  saveDropoffMessage,
  submitDropoffEstimate,
} from '../../src/features/pickup/dropoffEstimates';
import {
  submitPickupArrival,
  submitPickupEstimate,
} from '../../src/features/pickup/firebasePickupRequests';
import { savePickupMessage } from '../../src/features/pickup/pickupMessages';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

// A closure day is for the students listed that day only (owner,
// 2026-12-31): parents of anyone else cannot send drop-off or pickup
// updates, even by calling the SDK directly.
const projectId = 'demo-sunflower-closure-parent';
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

async function asOwner(
  work: (school: ReturnType<typeof doc>) => Promise<void>,
) {
  await environment!.withSecurityRulesDisabled(async (context) => {
    await work(doc(context.firestore(), 'schools', schoolId));
  });
}

/** Today is a closure set to open all day; kid-1 is listed, kid-2 is not. */
async function seed() {
  schoolId = `closure-parent-${++schoolCount}`;
  await asOwner(async (school) => {
    const batch = writeBatch(school.firestore);
    batch.set(school, { active: true });
    for (const [uid, role] of [
      ['ADMIN', 'ADMIN'],
      ['TEACHER', 'TEACHER'],
      ['PARENT', 'PARENT'],
    ])
      batch.set(doc(school, 'members', uid), {
        role,
        active: true,
        displayName: `Sample ${uid}`,
      });
    for (const id of ['kid-1', 'kid-2']) {
      batch.set(doc(school, 'students', id), {
        active: true,
        displayName: 'Sample ' + id,
      });
      batch.set(doc(school, 'guardians', id, 'grants', 'PARENT'), {
        authorized: true,
        relationship: 'mother',
        relationshipNote: '',
      });
    }
    batch.set(doc(school, 'settings', 'opening'), {
      openingTime: '00:00',
      closingTime: '23:59',
      closures: { [today]: 'Sample holiday' },
      closureHours: {
        [today]: {
          source: 'custom',
          openingTime: '00:00',
          closingTime: '23:59',
        },
      },
    });
    batch.set(doc(school, 'programEnrollments', `${today}_kid-1`), {
      day: today,
      studentId: 'kid-1',
      addedBy: 'ADMIN',
      addedAt: new Date(),
    });
    await batch.commit();
  });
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

test('a parent cannot send drop-off or pickup updates for a child not on a closure day list', async () => {
  const parent = schoolFor('PARENT');
  await assertFails(
    submitDropoffEstimate(parent, today, 'kid-2', 'PARENT', 10),
  );
  await assertFails(
    submitDropoffEstimate(parent, today, 'kid-2', 'PARENT', 'arrived'),
  );
  await assertFails(
    saveDropoffMessage(parent, today, 'kid-2', 'PARENT', undefined, 'Late'),
  );
  await assertFails(submitPickupArrival(parent, today, 'kid-2', 'PARENT'));
  await assertFails(submitPickupEstimate(parent, today, 'kid-2', 'PARENT', 15));
  await assertFails(
    savePickupMessage(parent, today, 'kid-2', 'PARENT', undefined, 'Grandma'),
  );
});

test('a listed child on a closure day works as usual', async () => {
  const parent = schoolFor('PARENT');
  await assertSucceeds(
    submitDropoffEstimate(parent, today, 'kid-1', 'PARENT', 10),
  );
  await assertSucceeds(
    saveDropoffMessage(parent, today, 'kid-1', 'PARENT', undefined, 'Late'),
  );
  await assertSucceeds(
    submitPickupEstimate(parent, today, 'kid-1', 'PARENT', 15),
  );
  await assertSucceeds(submitPickupArrival(parent, today, 'kid-1', 'PARENT'));
});

test('a child an administrator checked in without a listing can still be picked up', async () => {
  const parent = schoolFor('PARENT');
  await saveAttendance(
    schoolFor('ADMIN'),
    today,
    'kid-2',
    'in',
    undefined,
    'ADMIN',
  );
  await assertSucceeds(
    savePickupMessage(parent, today, 'kid-2', 'PARENT', undefined, 'Grandma'),
  );
  await assertSucceeds(
    submitPickupEstimate(parent, today, 'kid-2', 'PARENT', 15),
  );
  await assertSucceeds(submitPickupArrival(parent, today, 'kid-2', 'PARENT'));
});

test('an ordinary day needs no listing', async () => {
  await asOwner((school) =>
    setDoc(doc(school, 'settings', 'opening'), {
      openingTime: '00:00',
      closingTime: '23:59',
    }),
  );
  const parent = schoolFor('PARENT');
  await assertSucceeds(
    submitDropoffEstimate(parent, today, 'kid-2', 'PARENT', 10),
  );
  await assertSucceeds(submitPickupArrival(parent, today, 'kid-2', 'PARENT'));
});

test('a parent reads only their own child’s entry on today’s list', async () => {
  const parent = schoolFor('PARENT');
  await assertSucceeds(
    getDoc(doc(parent, 'programEnrollments', `${today}_kid-1`)),
  );
  await assertSucceeds(
    getDoc(doc(parent, 'programEnrollments', `${today}_kid-2`)),
  );
  await asOwner((school) =>
    setDoc(doc(school, 'students', 'kid-3'), {
      active: true,
      displayName: 'Sample kid-3',
    }),
  );
  await assertFails(
    getDoc(doc(parent, 'programEnrollments', `${today}_kid-3`)),
  );
  await assertFails(
    getDoc(doc(parent, 'programEnrollments', `${today}_list-saved`)),
  );
  await assertFails(
    getDoc(doc(parent, 'programEnrollments', `2000-01-01_kid-1`)),
  );
});
