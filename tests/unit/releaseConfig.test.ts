import { cloud, release } from '../../firebase.targets.json';
import { expect, test } from 'vitest';
import {
  releaseConfigProblem,
  releaseFirebaseOptions,
} from '../../src/config/releaseConfig';

// Public Web app identifiers, synthetic Web key.
const valid = {
  VITE_RELEASE_PROJECT_ID: release.projectId,
  VITE_RELEASE_WEB_KEY: 'AIza' + 'x'.repeat(35),
  VITE_RELEASE_WEB_APP_ID: release.appId,
};

test('a complete release environment passes and names its own project', () => {
  expect(releaseConfigProblem(valid)).toBeUndefined();
  expect(releaseFirebaseOptions(valid)).toEqual({
    projectId: release.projectId,
    authDomain: release.projectId + '.firebaseapp.com',
    apiKey: valid.VITE_RELEASE_WEB_KEY,
    appId: valid.VITE_RELEASE_WEB_APP_ID,
  });
  expect(
    releaseConfigProblem({
      ...valid,
      VITE_RELEASE_AUTH_DOMAIN: release.projectId + '.firebaseapp.com',
    }),
  ).toBeUndefined();
});
test('rejects another well-formed project, swapped app and test auth domain', () => {
  expect(
    releaseConfigProblem({
      ...valid,
      VITE_RELEASE_PROJECT_ID: 'synthetic-other',
    }),
  ).toMatch(/PROJECT_ID/);
  expect(
    releaseConfigProblem({
      ...valid,
      VITE_RELEASE_WEB_APP_ID: release.appId + '0',
    }),
  ).toMatch(/WEB_APP_ID/);
  expect(
    releaseConfigProblem({
      ...valid,
      VITE_RELEASE_AUTH_DOMAIN: cloud.projectId + '.firebaseapp.com',
    }),
  ).toMatch(/AUTH_DOMAIN/);
});

test('the build stops on missing settings or the test project', () => {
  expect(releaseConfigProblem({})).toMatch(/PROJECT_ID/);
  for (const projectId of ['sunflower-connect', 'demo-sunflower-connect'])
    expect(
      releaseConfigProblem({ ...valid, VITE_RELEASE_PROJECT_ID: projectId }),
    ).toMatch(/test or emulator/);
  expect(releaseConfigProblem({ ...valid, VITE_RELEASE_WEB_KEY: '' })).toMatch(
    /WEB_KEY/,
  );
  expect(
    releaseConfigProblem({
      ...valid,
      VITE_RELEASE_WEB_APP_ID: cloud.appId,
    }),
  ).toMatch(/test project/);
  expect(
    releaseConfigProblem({
      ...valid,
      VITE_RELEASE_AUTH_DOMAIN: 'https://example.com',
    }),
  ).toMatch(/host name/);
});
