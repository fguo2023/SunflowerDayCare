import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  disableNetwork,
  doc,
  enableNetwork,
  setDoc,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { createArrivalChimeTracker } from '../../src/features/pickup/arrivalChime';
import {
  watchActivePickups,
  type ActivePickup,
} from '../../src/features/pickup/firebasePickupRequests';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

const projectId = 'demo-sunflower-display-sync';
const schoolId = 'chime-school';
const day = schoolDayAt(Date.now());
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
let environment: RulesTestEnvironment;
// Snapshots can take over a second while other emulator suites run in parallel.
const wait = { timeout: 10_000 };

function arrival(studentId: string, requestId: string) {
  return {
    day,
    studentId,
    requestId,
    label: 'Sample S.',
    status: 'arrived',
    arrivedAt: Timestamp.now(),
  };
}

async function seedArrival(studentId: string, requestId: string) {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), 'schools', schoolId, 'activePickups', studentId),
      arrival(studentId, requestId),
    );
  });
}

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: emulatorHost,
      port: Number(emulatorPort),
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const school = doc(context.firestore(), 'schools', schoolId);
    const batch = writeBatch(context.firestore());
    batch.set(school, { active: true, parentEnrollmentOpen: true });
    batch.set(doc(school, 'members', 'DISPLAY'), {
      role: 'DISPLAY',
      active: true,
    });
    batch.set(
      doc(school, 'activePickups', 'earlier'),
      arrival('earlier', 'earlier-request'),
    );
    await batch.commit();
  });
});

afterAll(async () => {
  await environment?.cleanup();
});

test('the display chimes once per new arrival and never replays after reconnecting', async () => {
  const db = environment
    .authenticatedContext('DISPLAY', { email_verified: true })
    .firestore();
  const school = doc(db, 'schools', schoolId);
  const tracker = createArrivalChimeTracker();
  const chimes: string[] = [];
  const snapshots: (ActivePickup[] | undefined)[] = [];
  const errors = vi.fn();
  const latestIds = () =>
    snapshots
      .at(-1)
      ?.map(({ requestId }) => requestId)
      .sort();
  const stop = watchActivePickups(
    school,
    day,
    (pickups) => {
      snapshots.push(pickups);
      if (pickups === undefined) tracker.pause();
      else chimes.push(...tracker.update(pickups));
    },
    errors,
  );
  try {
    // The first server snapshot already holds an earlier arrival: no chime.
    await vi.waitFor(
      () => expect(latestIds()).toEqual(['earlier-request']),
      wait,
    );
    expect(chimes).toEqual([]);

    await seedArrival('second', 'second-request');
    await vi.waitFor(() => expect(chimes).toEqual(['second-request']), wait);

    await disableNetwork(db);
    await vi.waitFor(() => expect(snapshots.at(-1)).toBeUndefined(), wait);
    await seedArrival('outage', 'outage-request');
    await enableNetwork(db);
    await vi.waitFor(
      () =>
        expect(latestIds()).toEqual([
          'earlier-request',
          'outage-request',
          'second-request',
        ]),
      wait,
    );
    // Reconnecting shows the outage arrival but does not replay any sound.
    expect(chimes).toEqual(['second-request']);

    await seedArrival('after', 'after-request');
    await vi.waitFor(
      () => expect(chimes).toEqual(['second-request', 'after-request']),
      wait,
    );
    expect(errors).not.toHaveBeenCalled();

    // The display account remains read-only for pickups.
    await expect(
      setDoc(
        doc(db, 'schools', schoolId, 'activePickups', 'forged'),
        arrival('forged', 'forged-request'),
      ),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  } finally {
    stop();
  }
});
