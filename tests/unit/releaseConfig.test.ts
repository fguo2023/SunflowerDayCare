import { expect, test } from 'vitest';
import {
  releaseConfigProblem,
  releaseFirebaseOptions,
} from '../../src/config/releaseConfig';

// Synthetic values in the shape Firebase uses; not a real project.
const valid = {
  VITE_RELEASE_PROJECT_ID: 'sunflower-release-test',
  VITE_RELEASE_WEB_KEY: 'AIza' + 'x'.repeat(35),
  VITE_RELEASE_WEB_APP_ID: '1:123456789012:web:0123456789abcdef',
};

test('a complete release environment passes and names its own project', () => {
  expect(releaseConfigProblem(valid)).toBeUndefined();
  expect(releaseFirebaseOptions(valid)).toEqual({
    projectId: 'sunflower-release-test',
    authDomain: 'sunflower-release-test.firebaseapp.com',
    apiKey: valid.VITE_RELEASE_WEB_KEY,
    appId: valid.VITE_RELEASE_WEB_APP_ID,
  });
  expect(
    releaseFirebaseOptions({
      ...valid,
      VITE_RELEASE_AUTH_DOMAIN: 'sign-in.example.com',
    }).authDomain,
  ).toBe('sign-in.example.com');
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
      VITE_RELEASE_WEB_APP_ID: '1:402419200980:web:b25d56e9',
    }),
  ).toMatch(/test project/);
  expect(
    releaseConfigProblem({
      ...valid,
      VITE_RELEASE_AUTH_DOMAIN: 'https://example.com',
    }),
  ).toMatch(/host name/);
});
