import type { ReactNode } from 'react';
import { useLocale } from './locale';

/** Playful section names (owner, 2026-12-28): the school is a sunflower and
 * the children its seeds. The emoji is decoration only, so screen readers
 * read just the name. Headings only; buttons keep their line icons. */
export function FunTitle({
  emoji,
  children,
}: {
  emoji: string;
  children: ReactNode;
}) {
  // Plain wording and v3 have no emoji (owner, 2026-12-28).
  const { emoji: showEmoji } = useLocale();
  if (!showEmoji) return <>{children}</>;
  return (
    <>
      <span className="fun-emoji" aria-hidden="true">
        {emoji}
      </span>
      {children}
    </>
  );
}
