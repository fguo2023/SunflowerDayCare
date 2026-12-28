import { useState } from 'react';
import type { DropoffEstimate } from '../pickup/dropoffEstimates';

const storagePrefix = 'sunflower-connect-seen-dropoff-messages';

/** A short fingerprint, so the message text itself is never stored. */
function fingerprint(studentId: string, estimate: DropoffEstimate) {
  let hash = 5381;
  const content = JSON.stringify([
    studentId,
    estimate.expectedAt,
    estimate.message,
  ]);
  for (const character of content)
    hash = ((hash * 33) ^ character.codePointAt(0)!) >>> 0;
  return hash.toString(36);
}

function readSeen(storageKey: string, day: string): ReadonlySet<string> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? '');
    return saved?.day === day && Array.isArray(saved.keys)
      ? new Set(saved.keys.filter((key: unknown) => typeof key === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeSeen(storageKey: string, day: string, keys: ReadonlySet<string>) {
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ day, keys: [...keys] }),
    );
  } catch {
    // Private mode: seen marks last for this page only.
  }
}

type Entry = [string, DropoffEstimate];

export type DropoffInbox = {
  names: ReadonlyMap<string, string>;
  unread: Entry[];
  markSeen: (entries: Entry[]) => void;
};

/**
 * The reminder and list share the same read marks for this account and day.
 * Pickup messages (owner, 2026-12-28) keep their own marks.
 */
export function useDropoffMessages(
  schoolPath: string,
  actorUid: string,
  day: string,
  dropoffs: ReadonlyMap<string, DropoffEstimate> | undefined,
  students: readonly { id: string; name: string }[],
  kind: 'dropoff' | 'pickup' = 'dropoff',
): DropoffInbox {
  const storageKey = JSON.stringify(
    kind === 'dropoff'
      ? [storagePrefix, schoolPath, actorUid]
      : [storagePrefix, schoolPath, actorUid, kind],
  );
  const [seen, setSeen] = useState(() => readSeen(storageKey, day));
  const names = new Map(students.map(({ id, name }) => [id, name]));
  const unread = [...(dropoffs ?? [])].filter(
    ([id, estimate]) =>
      estimate.message && names.has(id) && !seen.has(fingerprint(id, estimate)),
  );
  function markSeen(entries: typeof unread) {
    // Only today's current messages are kept.
    const current = new Set(
      [...(dropoffs ?? [])].map(([id, estimate]) => fingerprint(id, estimate)),
    );
    const next = new Set([...seen].filter((key) => current.has(key)));
    for (const [id, estimate] of entries) next.add(fingerprint(id, estimate));
    setSeen(next);
    writeSeen(storageKey, day, next);
  }
  return { names, unread, markSeen };
}
