import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

type HeaderRule = {
  source: string;
  headers: { key: string; value: string }[];
};

const hosting = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting as {
  headers: HeaderRule[];
};

function cacheControl(rule: HeaderRule) {
  return rule.headers.find(({ key }) => key === 'Cache-Control')?.value;
}

test('pages, the version file and the notification worker are checked on every visit', () => {
  const [first] = hosting.headers;
  expect(first.source).toBe('**');
  expect(cacheControl(first)).toBe('no-cache');
});

test('hashed build files are kept for a year, and the rule comes after the catch-all', () => {
  const index = hosting.headers.findIndex(
    ({ source }) => source === '/assets/**',
  );
  expect(index).toBeGreaterThan(0);
  expect(cacheControl(hosting.headers[index])).toBe(
    'public, max-age=31536000, immutable',
  );
  // Only Vite's hashed output lives under /assets; nothing there may be a
  // file whose name stays the same between builds.
  expect(hosting.headers[hosting.headers.length - 1].source).toBe('/assets/**');
});
