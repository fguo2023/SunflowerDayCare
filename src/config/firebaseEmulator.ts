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

function emulatorPort(endpoint: string | undefined, defaultPort: number) {
  if (!endpoint) return defaultPort;
  const match = /^127\.0\.0\.1:(\d+)$/.exec(endpoint);
  if (!match)
    throw new Error('Use a loopback IP address for Firebase emulator tests.');
  return Number(match[1]);
}

export const firebaseEmulator = {
  projectId: 'demo-sunflower-connect',
  host: '127.0.0.1',
  authPort: emulatorPort(
    import.meta.env.MODE === 'test'
      ? process.env.FIREBASE_AUTH_EMULATOR_HOST
      : import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST,
    9099,
  ),
  firestorePort: emulatorPort(
    import.meta.env.MODE === 'test'
      ? process.env.FIRESTORE_EMULATOR_HOST
      : import.meta.env.VITE_FIRESTORE_EMULATOR_HOST,
    8080,
  ),
} as const;

export const attendanceArchiveEnabled =
  import.meta.env.MODE === 'firebase-emulator' &&
  import.meta.env.VITE_ATTENDANCE_RESET_ENABLED === 'true' &&
  firebaseEmulator.firestorePort !== 8080 &&
  firebaseEmulator.authPort !== 9099;

export const demoEmulatorPassword = 'sunflower-emulator-fixture';
export const localSchoolId = 'school-01';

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
