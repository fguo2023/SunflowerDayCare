import { expect, test } from 'vitest';
import { isPrivateLanIPv4 } from '../../src/app/previewAccess';
import { firebaseEmulator } from '../../src/config/firebaseEmulator';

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
