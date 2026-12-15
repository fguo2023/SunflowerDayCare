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

export const firebaseEmulator = {
  projectId: 'demo-sunflower-connect',
  host: '127.0.0.1',
  authPort: 9099,
  firestorePort: 8080,
} as const;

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
