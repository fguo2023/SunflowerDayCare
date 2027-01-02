import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  initializeAuth,
  inMemoryPersistence,
  type Persistence,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import { cloud } from '../../firebase.targets.json';
import { isPrivateLanIPv4 } from '../app/previewAccess';
import { releaseFirebaseOptions } from './releaseConfig';

function emulatorPort(endpoint: string | undefined, defaultPort: number) {
  if (!endpoint) return defaultPort;
  const match = /^127\.0\.0\.1:(\d+)$/.exec(endpoint);
  if (!match)
    throw new Error('Use a loopback IP address for Firebase emulator tests.');
  return Number(match[1]);
}

// Opt-in LAN modes use separate ports from the shared loopback emulator.
export const lanDisplayMode =
  import.meta.env.DEV &&
  (import.meta.env.MODE === 'firebase-emulator-lan' ||
    import.meta.env.MODE === 'firebase-emulator-lan-accounts');

// In LAN mode a page opened from a private network address reaches the
// emulator on the same computer through that address; every other page,
// including all loopback pages, keeps using 127.0.0.1.
function emulatorHost() {
  if (!lanDisplayMode || typeof window === 'undefined') return '127.0.0.1';
  const { hostname } = window.location;
  return isPrivateLanIPv4(hostname) ? hostname : '127.0.0.1';
}

export const firebaseEmulator = {
  projectId: 'demo-sunflower-connect',
  host: emulatorHost(),
  authPort: emulatorPort(
    import.meta.env.MODE === 'test'
      ? process.env.FIREBASE_AUTH_EMULATOR_HOST
      : import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST,
    lanDisplayMode ? 9199 : 9099,
  ),
  firestorePort: emulatorPort(
    import.meta.env.MODE === 'test'
      ? process.env.FIRESTORE_EMULATOR_HOST
      : import.meta.env.VITE_FIRESTORE_EMULATOR_HOST,
    lanDisplayMode ? 8181 : 8080,
  ),
} as const;

export const attendanceArchiveEnabled =
  import.meta.env.MODE === 'firebase-emulator' &&
  import.meta.env.VITE_ATTENDANCE_RESET_ENABLED === 'true' &&
  firebaseEmulator.firestorePort !== 8080 &&
  firebaseEmulator.authPort !== 9099;

/** The production build (`npm run build:release`), for the release project. */
export const releaseBuild =
  import.meta.env.MODE === 'release' && import.meta.env.PROD;

/** A build for a real Firebase project: the cloud test project or release. */
export const cloudBuild =
  (import.meta.env.MODE === 'cloud' && import.meta.env.PROD) || releaseBuild;

// Archived clock-out corrections: the admin's way to record a clock-out
// missed before the 20:50 save. The cloud project can run that save from
// GitHub Actions, so its report reads and offers corrections too (owner,
// 2026-12-29). Rules already limit them to administrators and to records
// archived without a clock-out.
export const attendanceCorrectionsEnabled =
  attendanceArchiveEnabled || cloudBuild;

// "Save today's attendance" (report and teacher page, with the admin's
// undo) also runs on the owner's own LAN emulator set and the cloud test
// project, where the 20:50 save may not run, so the report would never get
// a new day (owner, 2026-12-27). Never on the shared loopback emulator.
export const manualAttendanceResetEnabled =
  attendanceArchiveEnabled ||
  cloudBuild ||
  (lanDisplayMode &&
    firebaseEmulator.firestorePort !== 8080 &&
    firebaseEmulator.authPort !== 9099);

export const demoEmulatorPassword =
  import.meta.env.MODE === 'cloud' || import.meta.env.MODE === 'release'
    ? ''
    : 'sunflower-emulator-fixture';
export const defaultSchoolId = 'school-01';

/**
 * The one school every page works with (owner's decision, 2026-12-25). Page
 * addresses carry no school: a `?school=` left in an old link is ignored.
 * The multi-school plan (tasks/13-future-multi-school.md) would bring the
 * choice back.
 */
export const localSchoolId = defaultSchoolId;

type EmulatorClient = {
  app: FirebaseApp;
  auth: Auth;
  firestore: Firestore;
  persistence: Persistence;
};

const clients: Map<string, EmulatorClient> =
  import.meta.hot?.data.clients ?? new Map<string, EmulatorClient>();
if (import.meta.hot) import.meta.hot.data.clients = clients;

export function createEmulatorClient(
  name: string,
  persistence: Persistence = inMemoryPersistence,
) {
  const existing = clients.get(name);
  if (existing) {
    if (existing.persistence !== persistence)
      throw new Error(
        `The emulator client "${name}" has different persistence.`,
      );
    return existing;
  }
  const { projectId, host, authPort, firestorePort } = firebaseEmulator;
  const app = initializeApp(
    releaseBuild
      ? releaseFirebaseOptions({
          VITE_RELEASE_PROJECT_ID: import.meta.env.VITE_RELEASE_PROJECT_ID,
          VITE_RELEASE_WEB_KEY: import.meta.env.VITE_RELEASE_WEB_KEY,
          VITE_RELEASE_WEB_APP_ID: import.meta.env.VITE_RELEASE_WEB_APP_ID,
          VITE_RELEASE_AUTH_DOMAIN: import.meta.env.VITE_RELEASE_AUTH_DOMAIN,
        })
      : cloudBuild
        ? {
            projectId: cloud.projectId,
            authDomain: `${cloud.projectId}.firebaseapp.com`,
            apiKey: import.meta.env.VITE_TEST_WEB_KEY,
            appId: import.meta.env.VITE_TEST_WEB_APP_ID,
          }
        : { projectId, apiKey: 'demo-emulator-only' },
    name,
  );
  const auth = initializeAuth(app, { persistence });

  const firestore = initializeFirestore(app, {
    localCache: memoryLocalCache(),
  });
  if (!cloudBuild) {
    connectAuthEmulator(auth, `http://${host}:${authPort}`, {
      disableWarnings: true,
    });
    connectFirestoreEmulator(firestore, host, firestorePort);
  }
  const client = { app, auth, firestore, persistence };
  clients.set(name, client);
  return client;
}
