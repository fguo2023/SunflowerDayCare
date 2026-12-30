import { useEffect, useState } from 'react';
import { useLocale } from './locale';

/**
 * Light or dark colours for the parent, teacher and admin pages, chosen per
 * device (owner, 2026-12-25). The display keeps its own theme setting.
 * Stored on this device only; it holds no private data.
 */
export type AppTheme = 'light' | 'dark';
const storageKey = 'sunflower-connect-app-theme';
const lightThemeColor = '#fff4d6';
const darkThemeColor = '#1e1812';

function storedAppTheme(): AppTheme {
  try {
    return window.localStorage.getItem(storageKey) === 'dark'
      ? 'dark'
      : 'light';
  } catch {
    return 'light';
  }
}

export function useAppTheme(active: boolean) {
  const [theme, setTheme] = useState<AppTheme>(() =>
    typeof window === 'undefined' ? 'light' : storedAppTheme(),
  );
  const dark = active && theme === 'dark';

  // The whole page (and modal dialogs) take the colours from the root.
  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.dataset.appTheme = 'dark';
    else delete root.dataset.appTheme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? darkThemeColor : lightThemeColor);
  }, [dark]);

  function selectTheme(next: AppTheme) {
    setTheme(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      // Private browsing: the choice lasts for this visit only.
    }
  }
  return [theme, selectTheme] as const;
}

/** An icon button: a moon switches to dark, a sun back to light. */
export function AppThemeToggle({
  theme,
  onChange,
}: {
  theme: AppTheme;
  onChange: (next: AppTheme) => void;
}) {
  const { t } = useLocale();
  const dark = theme === 'dark';
  const label = dark
    ? t('Switch to light theme', '切换为浅色主题')
    : t('Switch to dark theme', '切换为深色主题');
  return (
    <button
      type="button"
      className="secondary-button language-toggle theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => onChange(dark ? 'light' : 'dark')}
    >
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        aria-hidden="true"
        focusable="false"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {dark ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
          </>
        ) : (
          <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z" />
        )}
      </svg>
    </button>
  );
}
