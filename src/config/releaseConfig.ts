/**
 * The production Web SDK settings for `npm run build:release`, read from the
 * Git-ignored `.env.release.local`. The build stops when one is missing or
 * points at the cloud test project, so a release cannot reach test data and
 * a test build cannot reach the release project.
 */
export type ReleaseEnv = Partial<
  Record<
    | 'VITE_RELEASE_PROJECT_ID'
    | 'VITE_RELEASE_WEB_KEY'
    | 'VITE_RELEASE_WEB_APP_ID'
    | 'VITE_RELEASE_AUTH_DOMAIN',
    string
  >
>;

/** The cloud test project and its sender number (docs/DEPLOYMENT.md). */
export const cloudTestProjectId = 'sunflower-connect';
const cloudTestSender = '402419200980';

export function releaseConfigProblem(env: ReleaseEnv): string | undefined {
  const projectId = env.VITE_RELEASE_PROJECT_ID ?? '';
  const appId = env.VITE_RELEASE_WEB_APP_ID ?? '';
  const authDomain = env.VITE_RELEASE_AUTH_DOMAIN ?? '';
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId))
    return 'Set VITE_RELEASE_PROJECT_ID to the release Firebase project ID.';
  if (projectId === cloudTestProjectId || projectId.startsWith('demo-'))
    return 'VITE_RELEASE_PROJECT_ID names the test or emulator project.';
  if (!/^AIza[0-9A-Za-z_-]{35}$/.test(env.VITE_RELEASE_WEB_KEY ?? ''))
    return 'Set VITE_RELEASE_WEB_KEY to the release Web API key.';
  if (!/^1:\d+:web:[0-9a-f]+$/.test(appId))
    return 'Set VITE_RELEASE_WEB_APP_ID to the release Web app ID.';
  if (appId.startsWith(`1:${cloudTestSender}:`))
    return 'VITE_RELEASE_WEB_APP_ID belongs to the test project.';
  if (
    authDomain &&
    !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(
      authDomain,
    )
  )
    return 'VITE_RELEASE_AUTH_DOMAIN must be a host name, such as example.com.';
  return undefined;
}

/** Firebase options for a checked release environment. */
export function releaseFirebaseOptions(env: ReleaseEnv) {
  const projectId = env.VITE_RELEASE_PROJECT_ID ?? '';
  return {
    projectId,
    authDomain: env.VITE_RELEASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    apiKey: env.VITE_RELEASE_WEB_KEY,
    appId: env.VITE_RELEASE_WEB_APP_ID,
  };
}
