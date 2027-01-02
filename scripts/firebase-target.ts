import { execFileSync } from 'node:child_process';
import targets from '../firebase.targets.json' with { type: 'json' };

export type Mode = keyof typeof targets;

export function currentBranch() {
  return execFileSync('git', ['branch', '--show-current'], {
    encoding: 'utf8',
  }).trim();
}

export function branchTarget(branch: string) {
  const target = Object.values(targets).find(
    (entry) => entry.branch === branch,
  );
  if (!target) throw Error('Expected master or release/release-preparation.');
  return target;
}

// The Hosting site each target publishes to: release uses its own named
// site, sunflower-daycare.web.app (owner, 2027-01-01); otherwise the
// project's default site.
export function hostingSite(mode: Mode) {
  const target = targets[mode];
  return 'site' in target ? target.site : target.projectId;
}

export function checkTarget(
  mode: Mode,
  branch: string,
  projectId: string | undefined,
) {
  const target = targets[mode];
  if (target.branch !== branch || projectId !== target.projectId)
    throw Error(
      `Expected ${target.branch} and Firebase project ${target.projectId}.`,
    );
  return target;
}

// Check before cert() or any Admin SDK call. The service account must be
// issued by this project even when another project has granted it access.
export function checkAccount(
  projectId: string | undefined,
  account: { project_id?: string; client_email?: string },
  branch = currentBranch(),
) {
  if (
    !projectId ||
    branchTarget(branch).projectId !== projectId ||
    account?.project_id !== projectId ||
    !account.client_email?.endsWith(
      '@' + projectId + '.iam.gserviceaccount.com',
    )
  )
    throw Error('Branch, FIREBASE_PROJECT_ID and service account must agree.');
}

export function checkHosting(
  mode: Mode,
  directory: string,
  version: {
    mode?: string;
    projectId?: string;
    appId?: string;
    buildId?: string;
  },
  buildId: string | undefined,
) {
  const target = targets[mode];
  if (
    directory !== target.outDir ||
    version.mode !== mode ||
    version.projectId !== target.projectId ||
    version.appId !== target.appId ||
    !buildId ||
    version.buildId !== buildId
  )
    throw Error(
      'Hosting directory or build does not match the requested Firebase target.',
    );
}
