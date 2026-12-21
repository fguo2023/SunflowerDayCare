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
import { isPrivateLanIPv4 } from '../app/previewAccess';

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

// The admin report's manual "save and reset" also runs on the owner's own LAN
// emulator set, never on the shared loopback emulator.
export const manualAttendanceResetEnabled =
  attendanceArchiveEnabled ||
  (lanDisplayMode &&
    firebaseEmulator.firestorePort !== 8080 &&
    firebaseEmulator.authPort !== 9099);

export const demoEmulatorPassword = 'sunflower-emulator-fixture';
export const defaultSchoolId = 'school-01';
const schoolIdPattern = /^school-[a-z0-9]{2,12}$/;

/**
 * The school a page works with, from its link (`?school=`). Role links and
 * QR codes printed for a school carry it; the administrator's school
 * selector sets it. Not private: it only names the school, and the rules
 * still check every read and write.
 */
export function schoolIdFromUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const id = new URLSearchParams(window.location.search).get('school');
  return id && schoolIdPattern.test(id) ? id : undefined;
}

export const localSchoolId = schoolIdFromUrl() ?? defaultSchoolId;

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
  const app = initializeApp({ projectId, apiKey: 'demo-emulator-only' }, name);
  const auth = initializeAuth(app, { persistence });
  connectAuthEmulator(auth, `http://${host}:${authPort}`, {
    disableWarnings: true,
  });

  const firestore = initializeFirestore(app, {
    localCache: memoryLocalCache(),
  });
  connectFirestoreEmulator(firestore, host, firestorePort);
  const client = { app, auth, firestore, persistence };
  clients.set(name, client);
  return client;
}
