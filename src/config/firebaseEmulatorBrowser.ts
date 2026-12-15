import { browserSessionPersistence } from 'firebase/auth';
import { createEmulatorClient } from './firebaseEmulator';

export const localSchoolId = 'school-01';
export const emulatorBrowser = createEmulatorClient(
  'sunflower-local-accounts',
  browserSessionPersistence,
);
