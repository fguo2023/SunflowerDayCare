import { afterEach, expect, test, vi } from 'vitest';
import { schoolIdFromUrl } from '../../src/config/firebaseEmulator';
import { roleUrl } from '../../src/features/admin/RoleAccessGuide';
import { newSchoolId } from '../../src/features/admin/schools';

// Unit tests run without a DOM: stand in for the page address.
function openPage(path: string) {
  vi.stubGlobal('window', { location: new URL(path, 'https://example.test') });
}

afterEach(() => vi.unstubAllGlobals());

test('a page takes its school from the link and ignores anything else', () => {
  expect(schoolIdFromUrl()).toBeUndefined();
  openPage('/teacher');
  expect(schoolIdFromUrl()).toBeUndefined();
  openPage('/teacher?school=school-01');
  expect(schoolIdFromUrl()).toBe('school-01');
  for (const bad of [
    '../x',
    'school-',
    'School-01',
    'school-01/students',
    'other',
  ]) {
    openPage(`/teacher?school=${encodeURIComponent(bad)}`);
    expect(schoolIdFromUrl()).toBeUndefined();
  }
});

test('role links and new school ids name the school', () => {
  const origin = new URL('https://example.test');
  expect(roleUrl('/teacher', origin)).toBe('https://example.test/teacher');
  expect(roleUrl('/display', origin, 'school-abc')).toBe(
    'https://example.test/display?school=school-abc',
  );
  const id = newSchoolId();
  expect(id).toMatch(/^school-[a-z0-9]{12}$/);
  openPage(`/admin?school=${id}`);
  expect(schoolIdFromUrl()).toBe(id);
});
