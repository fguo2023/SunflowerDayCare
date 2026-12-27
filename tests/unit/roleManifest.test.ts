import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { roleManifestPath } from '../../src/app/roleManifest';

test('each role page links its own manifest', () => {
  expect(roleManifestPath('/')).toBe('/manifests/parent.webmanifest');
  expect(roleManifestPath('/parent')).toBe('/manifests/parent.webmanifest');
  expect(roleManifestPath('/login')).toBe('/manifests/parent.webmanifest');
  expect(roleManifestPath('/Teacher')).toBe('/manifests/teacher.webmanifest');
  expect(roleManifestPath('/admin/')).toBe('/manifests/admin.webmanifest');
  expect(roleManifestPath('/display')).toBe('/manifests/display.webmanifest');
  expect(roleManifestPath('/preview')).toBeUndefined();
});

test('role apps have distinct ids and scopes that do not overlap', () => {
  const manifests = ['parent', 'teacher', 'admin', 'display'].map(
    (role) =>
      [
        role,
        JSON.parse(
          readFileSync(`public/manifests/${role}.webmanifest`, 'utf8'),
        ) as Record<string, unknown>,
      ] as const,
  );
  for (const [role, manifest] of manifests) {
    expect(manifest).toMatchObject({
      id: `/${role}`,
      start_url: `/${role}`,
      scope: `/${role}`,
      display: 'standalone',
    });
  }
  expect(new Set(manifests.map(([, m]) => m.short_name)).size).toBe(4);
});
