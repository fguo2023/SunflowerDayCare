import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

/** Every .ts and .tsx file under src. */
function sources(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The argument text of each query(...) call. */
function queries(text: string) {
  const found: string[] = [];
  for (const match of text.matchAll(/\bquery\(/g)) {
    let depth = 1;
    let at = match.index + match[0].length;
    const start = at;
    while (depth > 0 && at < text.length) {
      if (text[at] === '(') depth += 1;
      if (text[at] === ')') depth -= 1;
      at += 1;
    }
    found.push(text.slice(start, at - 1));
  }
  return found;
}

// The cloud project deploys no composite indexes (there is no
// firestore.indexes.json), and the emulator does not check them, so a query
// that needs one works in tests and fails in the cloud. That happened to the
// administrator's leave requests (an or() query, 2026-12-26). Each query
// keeps to one where or orderBy, which the automatic single-field indexes
// serve; combine results in code instead.
test('no Firestore query needs a composite index', () => {
  const offending = sources(join(__dirname, '../../src')).flatMap((file) =>
    queries(readFileSync(file, 'utf8'))
      .filter(
        (body) =>
          /\b(or|and)\(/.test(body) ||
          (body.match(/\b(where|orderBy)\(/g) ?? []).length > 1,
      )
      .map((body) => `${file}: ${body.replace(/\s+/g, ' ').slice(0, 120)}`),
  );
  expect(offending).toEqual([]);
});
