import { browserSessionPersistence } from 'firebase/auth';
import { createEmulatorClient } from './firebaseEmulator';

export { defaultSchoolId, localSchoolId } from './firebaseEmulator';
export const emulatorBrowser = createEmulatorClient(
  'sunflower-local-accounts',
  browserSessionPersistence,
);
