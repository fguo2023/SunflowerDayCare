import { browserSessionPersistence } from 'firebase/auth';
import { createEmulatorClient } from './firebaseEmulator';

export { localSchoolId } from './firebaseEmulator';
export const emulatorBrowser = createEmulatorClient(
  'sunflower-local-accounts',
  browserSessionPersistence,
);
