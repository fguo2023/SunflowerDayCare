import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { build } from 'vite';
import {
  checkHosting,
  checkTarget,
  currentBranch,
  hostingSite,
} from './firebase-target.ts';
import targets from '../firebase.targets.json' with { type: 'json' };
import config from '../firebase.json' with { type: 'json' };

const [mode, resource, ...extra] = process.argv.slice(2);
if (extra.length || !['hosting', 'rules'].includes(resource))
  throw Error(
    'Use the deploy scripts in package.json without extra arguments.',
  );

// The CLI supplies its resolved project and public directory to predeploy.
// Recheck both, including for someone invoking firebase deploy directly.
if (mode === 'verify') {
  const {
    DEPLOY_MODE,
    DEPLOY_RESOURCE,
    GCLOUD_PROJECT,
    RESOURCE_DIR,
    DEPLOY_BUILD_ID,
  } = process.env;
  if (DEPLOY_RESOURCE !== resource || !Object.hasOwn(targets, DEPLOY_MODE))
    throw Error('Use npm run deploy:cloud or the approved release script.');
  const target = checkTarget(DEPLOY_MODE, currentBranch(), GCLOUD_PROJECT);
  if (resource === 'hosting') {
    if (!RESOURCE_DIR || resolve(RESOURCE_DIR) !== resolve(target.outDir))
      throw Error('Unexpected Hosting public directory.');
    const marker = JSON.parse(
      readFileSync(join(RESOURCE_DIR, 'version.json'), 'utf8'),
    );
    checkHosting(DEPLOY_MODE, target.outDir, marker, DEPLOY_BUILD_ID);
  }
} else {
  if (!Object.hasOwn(targets, mode)) throw Error('Unknown Firebase target.');
  const target = checkTarget(mode, currentBranch(), targets[mode].projectId);
  const { projectId, outDir } = target;
  const rules = resource === 'rules';
  const env = { ...process.env, DEPLOY_MODE: mode, DEPLOY_RESOURCE: resource };
  if (rules) {
    execFileSync('git', ['diff', '--quiet', 'HEAD', '--', 'firestore.rules']);
    if (
      mode === 'release' &&
      /testTools|testWipeDay/.test(readFileSync(config.firestore.rules, 'utf8'))
    )
      throw Error('Test-only rules are present in the release.');
  } else {
    const result = await build({ mode });
    const marker = result.output.find(
      (file) => file.fileName === 'version.json',
    );
    env.DEPLOY_BUILD_ID = JSON.parse(marker.source).buildId;
    const version = JSON.parse(
      readFileSync(join(outDir, 'version.json'), 'utf8'),
    );
    checkHosting(mode, outDir, version, env.DEPLOY_BUILD_ID);
  }

  // Pin the target's site, independent of CLI aliases. The normal
  // firebase.json still serves dist/ in the local Hosting emulator.
  const deployment = rules
    ? { firestore: config.firestore }
    : {
        hosting: { ...config.hosting, public: outDir, site: hostingSite(mode) },
      };
  const args = rules
    ? ['deploy', '--only', 'firestore:rules']
    : mode === 'cloud'
      ? ['hosting:channel:deploy', target.channel, '--expires', '7d']
      : ['deploy', '--only', 'hosting'];
  const file = `.firebase-deploy-${randomUUID()}.json`;
  writeFileSync(file, JSON.stringify(deployment), { flag: 'wx' });
  try {
    const flags = [
      ...args,
      '--project',
      projectId,
      '--config',
      file,
      '--non-interactive',
    ];
    // Windows uses the npm firebase.cmd shim. Keep all shell arguments fixed.
    if (!flags.every((value) => /^[a-zA-Z0-9._:-]+$/.test(value)))
      throw Error('Invalid deployment argument.');
    const options = { env, stdio: 'inherit' };
    if (process.platform === 'win32')
      execFileSync('cmd.exe', ['/d', '/c', 'firebase', ...flags], options);
    else execFileSync('firebase', flags, options);
  } finally {
    unlinkSync(file);
  }
}
