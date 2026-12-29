import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { ClockFormat } from './clockFormat';
import {
  defaultWording,
  wordings,
  wordText,
  type WordKey,
  type Wording,
} from './wording';

export type Locale = 'en' | 'zh-CN';
export type LocalizedText = readonly [english: string, chinese: string];
type DisplayTheme = 'light' | 'dark';
export type { Wording } from './wording';

const storageKey = 'sunflower-connect-language';
const clockStorageKey = 'sunflower-connect-clock-format';
const displaySecondsStorageKey = 'sunflower-connect-display-clock-seconds';
const displayThemeStorageKey = 'sunflower-connect-display-theme';
const wordingStorageKey = 'sunflower-connect-wording';
const LocaleContext = createContext<{
  locale: Locale;
  selectLocale: (locale: Locale) => void;
  clockFormat: ClockFormat;
  selectClockFormat: (format: ClockFormat) => void;
  displayClockSeconds: boolean;
  selectDisplayClockSeconds: (show: boolean) => void;
  displayTheme: DisplayTheme;
  selectDisplayTheme: (theme: DisplayTheme) => void;
  wording: Wording;
  selectWording: (wording: Wording) => void;
} | null>(null);

/** The wording pack chosen beside Text size (owner, 2026-12-28). */
function savedWording(): Wording {
  try {
    const saved =
      typeof window !== 'undefined'
        ? window.localStorage.getItem(wordingStorageKey)
        : null;
    if (wordings.includes(saved as Wording)) return saved as Wording;
  } catch {
    // The switch still works when browser storage is unavailable.
  }
  return defaultWording;
}

function savedClockFormat(): ClockFormat {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage.getItem(clockStorageKey) === '24h'
    )
      return '24h';
  } catch {
    // The switch still works when browser storage is unavailable.
  }
  return '12h';
}

function savedLocale(): Locale {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage.getItem(storageKey) === 'zh-CN'
    )
      return 'zh-CN';
  } catch {
    // The switch still works when browser storage is unavailable.
  }
  return 'en';
}

function savedDisplayClockSeconds() {
  try {
    return (
      typeof window === 'undefined' ||
      window.localStorage.getItem(displaySecondsStorageKey) !== 'false'
    );
  } catch {
    return true;
  }
}

function savedDisplayTheme(): DisplayTheme {
  try {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(displayThemeStorageKey);
      if (saved === 'dark' || saved === 'light') return saved;
      if (window.matchMedia('(prefers-color-scheme: dark)').matches)
        return 'dark';
    }
  } catch {
    // The theme can still be changed for this session.
  }
  return 'light';
}

export function LocaleProvider({
  children,
  initialLocale,
  initialWording,
}: {
  children: ReactNode;
  initialLocale?: Locale;
  initialWording?: Wording;
}) {
  const [locale, setLocale] = useState(() => initialLocale ?? savedLocale());
  const [clockFormat, setClockFormat] = useState(savedClockFormat);
  const [displayClockSeconds, setDisplayClockSeconds] = useState(
    savedDisplayClockSeconds,
  );
  const [displayTheme, setDisplayTheme] = useState(savedDisplayTheme);
  const [wording, setWording] = useState(
    () => initialWording ?? savedWording(),
  );

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  function selectLocale(next: Locale) {
    setLocale(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      // The language remains selected for this session.
    }
  }

  function selectClockFormat(next: ClockFormat) {
    setClockFormat(next);
    try {
      window.localStorage.setItem(clockStorageKey, next);
    } catch {
      // The clock format remains selected for this session.
    }
  }

  function selectDisplayClockSeconds(show: boolean) {
    setDisplayClockSeconds(show);
    try {
      window.localStorage.setItem(displaySecondsStorageKey, String(show));
    } catch {
      // The selection remains active for this session.
    }
  }

  function selectDisplayTheme(theme: DisplayTheme) {
    setDisplayTheme(theme);
    try {
      window.localStorage.setItem(displayThemeStorageKey, theme);
    } catch {
      // The selection remains active for this session.
    }
  }

  function selectWording(next: Wording) {
    setWording(next);
    try {
      window.localStorage.setItem(wordingStorageKey, next);
    } catch {
      // The selection remains active for this session.
    }
  }

  return (
    <LocaleContext.Provider
      value={{
        locale,
        selectLocale,
        clockFormat,
        selectClockFormat,
        displayClockSeconds,
        selectDisplayClockSeconds,
        displayTheme,
        selectDisplayTheme,
        wording,
        selectWording,
      }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('LocaleProvider is missing.');
  const {
    locale,
    selectLocale,
    clockFormat,
    selectClockFormat,
    displayClockSeconds,
    selectDisplayClockSeconds,
    displayTheme,
    selectDisplayTheme,
    wording,
    selectWording,
  } = context;
  return {
    locale,
    selectLocale,
    clockFormat,
    selectClockFormat,
    displayClockSeconds,
    selectDisplayClockSeconds,
    displayTheme,
    selectDisplayTheme,
    wording,
    selectWording,
    /** Chinese with a sunflower wording pack on (owner, 2026-12-28). */
    fun: locale !== 'en' && wording !== 'plain',
    /** Section emoji show with v1 and v2; v3 and plain have none. */
    emoji: locale !== 'en' && (wording === 'v1' || wording === 'v2'),
    /** A name from the wording table (src/app/wording.ts). */
    w: (key: WordKey, value?: string) => wordText(key, locale, wording, value),
    t: (english: string, chinese: string) =>
      locale === 'en' ? english : chinese,
    localize: (text: LocalizedText) => text[locale === 'en' ? 0 : 1],
  };
}

export function ClockFormatToggle() {
  const { clockFormat, selectClockFormat, t } = useLocale();
  const next = clockFormat === '12h' ? '24h' : '12h';
  return (
    <button
      type="button"
      className="secondary-button language-toggle"
      aria-label={
        next === '24h'
          ? t('Switch to 24-hour time', '切换为24小时制')
          : t('Switch to 12-hour time', '切换为12小时制')
      }
      onClick={() => selectClockFormat(next)}
    >
      {next === '24h' ? '24h' : 'AM/PM'}
    </button>
  );
}

export function ClockSecondsToggle() {
  const { displayClockSeconds, selectDisplayClockSeconds, t } = useLocale();
  return (
    <button
      type="button"
      className="secondary-button language-toggle"
      onClick={() => selectDisplayClockSeconds(!displayClockSeconds)}
    >
      {displayClockSeconds
        ? t('Hide seconds', '隐藏秒钟')
        : t('Show seconds', '显示秒钟')}
    </button>
  );
}

export function DisplayThemeToggle() {
  const { displayTheme, selectDisplayTheme, t } = useLocale();
  const next = displayTheme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="secondary-button language-toggle"
      onClick={() => selectDisplayTheme(next)}
    >
      {next === 'dark'
        ? t('Dark theme', '深色主题')
        : t('Light theme', '浅色主题')}
    </button>
  );
}

export function LanguageToggle() {
  const { locale, selectLocale } = useLocale();
  const nextLocale = locale === 'en' ? 'zh-CN' : 'en';
  return (
    <button
      type="button"
      className="secondary-button language-toggle"
      lang={nextLocale}
      aria-label={nextLocale === 'en' ? 'Switch to English' : '切换至中文'}
      onClick={() => selectLocale(nextLocale)}
    >
      {nextLocale === 'en' ? 'English' : '中文'}
    </button>
  );
}
