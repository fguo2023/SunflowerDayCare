import { browserSessionPersistence } from 'firebase/auth';
import { cloudBuild, createEmulatorClient } from './firebaseEmulator';

export { defaultSchoolId, localSchoolId } from './firebaseEmulator';
export const emulatorBrowser = createEmulatorClient(
  cloudBuild && /^\/admin\/?$/i.test(window.location.pathname)
    ? 'sunflower-test-admin'
    : 'sunflower-local-accounts',
  browserSessionPersistence,
);
