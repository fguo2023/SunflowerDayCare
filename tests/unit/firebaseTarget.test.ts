import { expect, test } from 'vitest';
import targets from '../../firebase.targets.json';
import {
  branchTarget,
  checkAccount,
  checkHosting,
  checkTarget,
  hostingSite,
} from '../../scripts/firebase-target.ts';

const { cloud, release } = targets;
test('only named deployment branches have a Firebase project', () => {
  expect(cloud.projectId).not.toBe(release.projectId);
  expect(cloud.outDir).not.toBe(release.outDir);
  for (const branch of [
    '',
    'feature/demo',
    'release/other',
    'refs/tags/master',
  ]) {
    expect(() => branchTarget(branch)).toThrow();
  }
});

test('release publishes to sunflower-daycare; the test channel stays on its project', () => {
  expect(hostingSite('release')).toBe('sunflower-daycare');
  expect(hostingSite('cloud')).toBe(cloud.projectId);
  // Site names are global: never the test project's own site.
  expect(hostingSite('release')).not.toBe(cloud.projectId);
});

for (const mode of ['cloud', 'release'] as const) {
  const target = targets[mode];
  const other = mode === 'cloud' ? release : cloud;

  test(`${mode} rejects a different branch, project or service account`, () => {
    const { projectId, branch } = target;
    expect(checkTarget(mode, branch, projectId)).toEqual(target);
    expect(() => checkTarget(mode, other.branch, projectId)).toThrow();
    expect(() => checkTarget(mode, branch, other.projectId)).toThrow();
    const account = {
      project_id: projectId,
      client_email: `fixture@${projectId}.iam.gserviceaccount.com`,
    };
    expect(() => checkAccount(projectId, account, branch)).not.toThrow();
    expect(() => checkAccount(projectId, account, other.branch)).toThrow();
    expect(() => checkAccount(undefined, account, branch)).toThrow();
    expect(() =>
      checkAccount(
        projectId,
        { ...account, project_id: other.projectId },
        branch,
      ),
    ).toThrow();
    expect(() =>
      checkAccount(
        projectId,
        {
          ...account,
          client_email: `fixture@${other.projectId}.iam.gserviceaccount.com`,
        },
        branch,
      ),
    ).toThrow();
  });

  test(`${mode} rejects a swapped directory, mismatched Firebase app and stale build`, () => {
    const version = {
      mode,
      projectId: target.projectId,
      appId: target.appId,
      buildId: 'current',
    };
    const check = (marker: typeof version, dir = target.outDir) =>
      checkHosting(mode, dir, marker, 'current');
    expect(() => check(version)).not.toThrow();
    expect(() => check(version, other.outDir)).toThrow();
    expect(() => check(version, 'dist')).toThrow();
    expect(() => check({ ...version, projectId: other.projectId })).toThrow();
    expect(() => check({ ...version, appId: other.appId })).toThrow();
    expect(() => check({ ...version, buildId: 'previous' })).toThrow();
  });
}
