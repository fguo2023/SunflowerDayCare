import { afterEach, expect, test, vi } from 'vitest';
import { roleUrl } from '../../src/features/admin/RoleAccessGuide';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test('every page works with the one school, whatever the link says', async () => {
  vi.stubGlobal('window', {
    location: new URL('https://example.test/teacher?school=school-02'),
  });
  const { localSchoolId } = await import('../../src/config/firebaseEmulator');
  expect(localSchoolId).toBe('school-01');
});

test('role links name no school', () => {
  const origin = new URL('https://example.test');
  expect(roleUrl('/teacher', origin)).toBe('https://example.test/teacher');
  expect(roleUrl('/display', origin)).toBe('https://example.test/display');
});

test('mobile sign-in links use the LAN accounts site and retain the display port', () => {
  const lan = new URL('http://192.168.1.22:5175');
  expect(roleUrl('/parent', lan)).toBe('http://192.168.1.22:5176/parent');
  expect(roleUrl('/teacher', lan)).toBe('http://192.168.1.22:5176/teacher');
  expect(roleUrl('/display', lan)).toBe('http://192.168.1.22:5175/display');
  expect(lan.port).toBe('5175');
  for (const site of [
    'http://localhost:5175',
    'http://127.0.0.1:5175',
    'https://192.168.1.22:5175',
    'http://192.168.1.22:5176',
    'http://server.example.test:5175',
  ]) {
    expect(roleUrl('/parent', new URL(site))).toBe(site + '/parent');
  }
});
