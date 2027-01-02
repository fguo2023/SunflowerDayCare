import react from '@vitejs/plugin-react';
import { randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { defineConfig } from 'vitest/config';
import { checkTarget, currentBranch } from './scripts/firebase-target.ts';
import targets from './firebase.targets.json';
import { isPrivateLanIPv4 } from './src/app/previewAccess.ts';
import { releaseConfigProblem } from './src/config/releaseConfig.ts';

// The administrator uses loopback, but a phone scanning a QR code needs the
// computer's private address. Keep the address editable on multi-NIC hosts.
function lanPreviewOrigin() {
  for (const [name, adapters] of Object.entries(networkInterfaces())) {
    if (/virtual|vethernet|docker|wsl|vmware|virtualbox/i.test(name)) continue;
    const adapter = adapters?.find(
      (entry) =>
        !entry.internal &&
        entry.family === 'IPv4' &&
        isPrivateLanIPv4(entry.address),
    );
    if (adapter) return 'http://' + adapter.address + ':5175';
  }
  return '';
}

const buildId = randomUUID();

export default defineConfig(({ command, mode }) => ({
  build: {
    outDir:
      mode === 'release'
        ? targets.release.outDir
        : mode === 'cloud'
          ? targets.cloud.outDir
          : 'dist',
  },
  plugins: [
    react(),
    {
      name: 'release-marker',
      apply: 'build',
      generateBundle(_, bundle) {
        const target =
          mode === 'cloud' || mode === 'release' ? targets[mode] : undefined;
        if (target) {
          // Check the compiled SDK options, not just the input .env file.
          const chunks = Object.values(bundle).filter(
            (file) => file.type === 'chunk',
          );
          for (const value of [target.projectId, target.appId]) {
            if (!chunks.some((chunk) => chunk.code.includes(value)))
              throw Error(
                'Missing expected Firebase project or Web app in the bundle.',
              );
          }
        }
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({
            buildId,
            ...(target && {
              mode,
              projectId: target.projectId,
              appId: target.appId,
            }),
          }),
        });
      },
    },
    {
      name: 'validate-cloud-test',
      apply: 'build',
      configResolved(config) {
        if (mode !== 'cloud') return;
        const { projectId, appId, outDir } = targets.cloud;
        checkTarget(mode, currentBranch(), projectId);
        if (
          !config.isProduction ||
          config.build.outDir !== outDir ||
          !config.env.VITE_TEST_WEB_KEY ||
          config.env.VITE_TEST_WEB_APP_ID !== appId
        )
          throw Error(
            'Expected test Web SDK settings and test output directory.',
          );
      },
    },
    {
      name: 'validate-release',
      apply: 'build',
      configResolved(config) {
        if (mode !== 'release') return;
        const { projectId, outDir } = targets.release;
        checkTarget(mode, currentBranch(), projectId);
        if (!config.isProduction || config.build.outDir !== outDir)
          throw Error('Expected release mode and release output directory.');
        const problem = releaseConfigProblem(config.env);
        if (problem) throw new Error(`.env.release.local: ${problem}`);
      },
    },
  ],
  define: {
    'import.meta.env.VITE_BUILD_ID': JSON.stringify(buildId),
    'import.meta.env.VITE_LAN_PREVIEW_ORIGIN': JSON.stringify(
      command === 'serve' &&
        ['firebase-emulator-lan', 'firebase-emulator-lan-accounts'].includes(
          mode,
        )
        ? lanPreviewOrigin()
        : '',
    ),
  },
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12,pfx,cer,der}',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
        '**/.firebase/**',
        '**/firebase-export-*/**',
      ],
    },
  },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
  },
}));
