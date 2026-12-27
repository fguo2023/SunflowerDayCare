import { browserSessionPersistence } from 'firebase/auth';
import { cloudTest, createEmulatorClient } from './firebaseEmulator';

export { defaultSchoolId, localSchoolId } from './firebaseEmulator';
export const emulatorBrowser = createEmulatorClient(
  cloudTest && /^\/admin\/?$/i.test(window.location.pathname)
    ? 'sunflower-test-admin'
    : 'sunflower-local-accounts',
  browserSessionPersistence,
);
