import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { ClockFormat } from './clockFormat';

export type Locale = 'en' | 'zh-CN';
export type LocalizedText = readonly [english: string, chinese: string];

const storageKey = 'sunflower-connect-language';
const clockStorageKey = 'sunflower-connect-clock-format';
const LocaleContext = createContext<{
  locale: Locale;
  selectLocale: (locale: Locale) => void;
  clockFormat: ClockFormat;
  selectClockFormat: (format: ClockFormat) => void;
} | null>(null);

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

export function LocaleProvider({
  children,
  initialLocale,
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocale] = useState(() => initialLocale ?? savedLocale());
  const [clockFormat, setClockFormat] = useState(savedClockFormat);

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

  return (
    <LocaleContext.Provider
      value={{ locale, selectLocale, clockFormat, selectClockFormat }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('LocaleProvider is missing.');
  const { locale, selectLocale, clockFormat, selectClockFormat } = context;
  return {
    locale,
    selectLocale,
    clockFormat,
    selectClockFormat,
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
