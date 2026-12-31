import react from '@vitejs/plugin-react';
import { randomUUID } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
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
  plugins: [
    react(),
    {
      name: 'release-marker',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ buildId }),
        });
      },
    },
    {
      name: 'validate-cloud-test',
      apply: 'build',
      configResolved(config) {
        if (mode !== 'cloud') return;
        const env = loadEnv(mode, config.envDir, 'VITE_TEST_');
        if (
          !env.VITE_TEST_WEB_KEY ||
          !env.VITE_TEST_WEB_APP_ID?.startsWith('1:402419200980:web:')
        )
          throw new Error(
            'Missing sunflower-connect test Web SDK configuration.',
          );
      },
    },
    {
      name: 'validate-release',
      apply: 'build',
      configResolved(config) {
        if (mode !== 'release') return;
        const problem = releaseConfigProblem(
          loadEnv(mode, config.envDir, 'VITE_RELEASE_'),
        );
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
