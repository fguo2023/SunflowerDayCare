import { useState } from 'react';

const storagePrefix = 'sunflower-connect-board-read';

function readMarks(storageKey: string): ReadonlySet<string> {
  try {
    const saved: unknown = JSON.parse(
      window.localStorage.getItem(storageKey) ?? '',
    );
    return Array.isArray(saved)
      ? new Set(saved.filter((key): key is string => typeof key === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeMarks(storageKey: string, keys: ReadonlySet<string>) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify([...keys]));
  } catch {
    // Private mode: read marks last for this page only.
  }
}

export type BoardReadMarks = {
  unread: (key: string) => boolean;
  unreadCount: number;
  markRead: (keys: readonly string[]) => void;
};

/**
 * Board read marks (owner, 2026-12-28): kept for this account in this
 * browser only, never on the server. A key is an id and the time it last
 * changed, so a changed announcement or report counts as new again; no
 * text is stored. Marks for items no longer shown are dropped.
 */
export function useBoardReadMarks(
  scope: string,
  accountId: string,
  currentKeys: readonly string[] | undefined,
): BoardReadMarks {
  const storageKey = JSON.stringify([storagePrefix, scope, accountId]);
  const [read, setRead] = useState(() => readMarks(storageKey));
  const current = currentKeys ?? [];
  const unread = (key: string) => !read.has(key);
  return {
    unread,
    unreadCount: current.filter(unread).length,
    markRead(keys) {
      if (!currentKeys) return;
      const shown = new Set(currentKeys);
      const next = new Set([...read].filter((key) => shown.has(key)));
      for (const key of keys) next.add(key);
      setRead(next);
      writeMarks(storageKey, next);
    },
  };
}

export const announcementKey = (announcement: {
  id: string;
  updatedAt: number;
}) => `a/${announcement.id}/${announcement.updatedAt}`;

/** By document id: a child may have two notes a day. */
export const evaluationKey = (evaluation: { id: string; updatedAt: number }) =>
  `e/${evaluation.id}/${evaluation.updatedAt}`;
