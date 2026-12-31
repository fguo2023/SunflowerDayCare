import { expect, test } from 'vitest';
import {
  emulatorPreviewAccess,
  isPrivateLanIPv4,
} from '../../src/app/previewAccess';
import { firebaseEmulator } from '../../src/config/firebaseEmulator';

test('cloud builds require account-backed pages and keep internal previews closed', () => {
  const host = 'sunflower-connect--ui-preview-d3zips1m.web.app';
  expect(emulatorPreviewAccess(false, 'cloud', host)).toEqual({
    management: false,
    admin: true,
    accounts: true,
    display: true,
    lanAccounts: false,
  });
  expect(emulatorPreviewAccess(false, 'production', host).admin).toBe(false);
  expect(emulatorPreviewAccess(true, 'cloud', host).admin).toBe(false);
  expect(emulatorPreviewAccess(false, 'release', host)).toEqual(
    emulatorPreviewAccess(false, 'cloud', host),
  );
  expect(emulatorPreviewAccess(true, 'release', host).admin).toBe(false);
});

test('accepts only private network IPv4 addresses for the LAN display', () => {
  for (const host of ['192.168.1.20', '10.0.0.5', '172.16.0.1', '172.31.9.9'])
    expect(isPrivateLanIPv4(host)).toBe(true);
  for (const host of [
    '127.0.0.1',
    'localhost',
    '8.8.8.8',
    '172.32.0.1',
    '192.169.1.1',
    '169.254.1.1',
    '192.168.1.256',
    'sunflower.example',
    '192.168.1.20.evil.example',
  ])
    expect(isPrivateLanIPv4(host)).toBe(false);
});

test('keeps the emulator on loopback outside LAN display mode', () => {
  expect(firebaseEmulator.host).toBe('127.0.0.1');
});

test('exposes LAN accounts only in the explicitly enabled development mode', () => {
  const local = {
    management: true,
    admin: true,
    accounts: true,
    display: true,
    lanAccounts: false,
  };
  const privateAccounts = {
    management: false,
    admin: false,
    accounts: true,
    display: true,
    lanAccounts: true,
  };
  const privateDisplay = {
    management: false,
    admin: false,
    accounts: false,
    display: true,
    lanAccounts: false,
  };
  const restricted = {
    management: false,
    admin: false,
    accounts: false,
    display: false,
    lanAccounts: false,
  };
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    for (const mode of [
      'firebase-emulator',
      'firebase-emulator-lan',
      'firebase-emulator-lan-accounts',
    ])
      expect(emulatorPreviewAccess(true, mode, host)).toEqual(local);
  }
  for (const host of ['192.168.1.20', '10.0.0.5', '172.16.0.1']) {
    expect(
      emulatorPreviewAccess(true, 'firebase-emulator-lan-accounts', host),
    ).toEqual(privateAccounts);
    expect(emulatorPreviewAccess(true, 'firebase-emulator-lan', host)).toEqual(
      privateDisplay,
    );
    expect(emulatorPreviewAccess(true, 'firebase-emulator', host)).toEqual(
      restricted,
    );
    expect(
      emulatorPreviewAccess(false, 'firebase-emulator-lan-accounts', host),
    ).toEqual(restricted);
  }
  for (const host of ['8.8.8.8', 'sunflower.example', '169.254.1.1']) {
    expect(
      emulatorPreviewAccess(true, 'firebase-emulator-lan-accounts', host),
    ).toEqual(restricted);
  }
});
