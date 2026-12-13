import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  initializeAuth,
  inMemoryPersistence,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';

export const firebaseEmulator = {
  projectId: 'demo-sunflower-connect',
  host: '127.0.0.1',
  authPort: 9099,
  firestorePort: 8080,
} as const;

export function createEmulatorClient(name: string) {
  const { projectId, host, authPort, firestorePort } = firebaseEmulator;
  const app = initializeApp({ projectId, apiKey: 'demo-emulator-only' }, name);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, `http://${host}:${authPort}`, {
    disableWarnings: true,
  });

  const firestore = initializeFirestore(app, {
    localCache: memoryLocalCache(),
  });
  connectFirestoreEmulator(firestore, host, firestorePort);
  return { app, auth, firestore };
}
