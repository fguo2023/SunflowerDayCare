import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

export type Locale = 'en' | 'zh-CN';
export type LocalizedText = readonly [english: string, chinese: string];

const storageKey = 'sunflower-connect-language';
const LocaleContext = createContext<{
  locale: Locale;
  selectLocale: (locale: Locale) => void;
} | null>(null);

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

  return (
    <LocaleContext.Provider value={{ locale, selectLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('LocaleProvider is missing.');
  const { locale, selectLocale } = context;
  return {
    locale,
    selectLocale,
    t: (english: string, chinese: string) =>
      locale === 'en' ? english : chinese,
    localize: (text: LocalizedText) => text[locale === 'en' ? 0 : 1],
  };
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
