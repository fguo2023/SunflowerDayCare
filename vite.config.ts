import react from '@vitejs/plugin-react';
import { networkInterfaces } from 'node:os';
import { defineConfig } from 'vitest/config';
import { isPrivateLanIPv4 } from './src/app/previewAccess.ts';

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

export default defineConfig(({ command, mode }) => ({
  define: {
    'import.meta.env.VITE_LAN_PREVIEW_ORIGIN': JSON.stringify(
      command === 'serve' &&
        ['firebase-emulator-lan', 'firebase-emulator-lan-accounts'].includes(
          mode,
        )
        ? lanPreviewOrigin()
        : '',
    ),
  },
  plugins: [react()],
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
