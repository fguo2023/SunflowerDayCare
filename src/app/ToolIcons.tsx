import { useEffect, useState, type ReactNode } from 'react';
import type { Wording } from './wording';

/**
 * Line icons and the short tap hint for icon-only controls (owner,
 * 2026-12-29): the classroom display header, and the teacher and admin
 * page headers. Each button keeps its full name for screen readers and on
 * hover; the hint says what changed.
 */

/**
 * Drawn on whole pixels of a 24 × 24 grid with 2px strokes and shown at
 * 24px (or 48px on large displays), so lines land on pixel edges and stay
 * sharp (owner, 2026-12-29).
 */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

const slash = <path d="M3 3l18 18" />;

/** A music note: the arrival tune. */
export function ChimeIcon({ on }: { on: boolean }) {
  return (
    <Icon>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
      {!on && slash}
    </Icon>
  );
}

/** A speaker with sound waves: names read aloud. */
export function VoiceIcon({ on }: { on: boolean }) {
  return (
    <Icon>
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      {on ? (
        <>
          <path d="M16 9a4 4 0 0 1 0 6" />
          <path d="M19 6a8 8 0 0 1 0 12" />
        </>
      ) : (
        slash
      )}
    </Icon>
  );
}

/**
 * A large and a small A: text size. The current size is in the button's
 * name and the tap hint, so the icon stays simple.
 */
export function TextSizeIcon() {
  return (
    <Icon>
      <path d="M2 20 8 4l6 16M4 15h8" />
      <path d="M14 20l4-10 4 10M16 17h4" />
    </Icon>
  );
}

/** Three sliders: screen fit, clock and theme. */
export function SettingsIcon() {
  return (
    <Icon>
      <path d="M4 6h8M16 6h4M4 12h2M10 12h10M4 18h10M18 18h2" />
      <circle cx="14" cy="6" r="2" />
      <circle cx="8" cy="12" r="2" />
      <circle cx="16" cy="18" r="2" />
    </Icon>
  );
}

/** A globe: the other language. */
export function LanguageIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18" />
    </Icon>
  );
}

/** A clock face: 12- or 24-hour time. */
export function ClockIcon() {
  return (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Icon>
  );
}

export const wordingIcons: Record<Wording, string> = {
  plain: '💬',
  v1: '🌻',
  v2: '🌼',
  v3: '🌱',
};

/** The short hint after the wording changes. */
export const wordingHints: Record<Wording, string> = {
  plain: '用语：标准',
  v1: '用语：轻巧版',
  v2: '用语：绘本版',
  v3: '用语：极简版',
};

const hintMs = 2200;

/**
 * A short note under a row of icon buttons, shown for about two seconds.
 * The element is a status region, so screen readers hear it as well.
 */
export function useToolHint(locale: string) {
  const [hint, setHint] = useState<{
    text: string;
    lang: string;
    id: number;
  }>();
  useEffect(() => {
    if (!hint) return;
    const timer = window.setTimeout(() => setHint(undefined), hintMs);
    return () => window.clearTimeout(timer);
  }, [hint]);
  const show = (text: string, lang: string = locale) =>
    setHint((last) => ({ text, lang, id: (last?.id ?? 0) + 1 }));
  const element = (
    <p className="tool-hint" role="status" lang={hint?.lang}>
      {hint && <span key={hint.id}>{hint.text}</span>}
    </p>
  );
  return { show, element };
}
