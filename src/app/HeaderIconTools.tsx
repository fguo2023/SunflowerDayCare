import { AppThemeToggle, type AppTheme } from './appTheme';
import { fontSizeLabel, nextFontSize, type FontSize } from './fontSize';
import { useLocale } from './locale';
import { NotificationBell } from './MessageNotificationToggle';
import {
  ClockIcon,
  LanguageIcon,
  TextSizeIcon,
  useToolHint,
  wordingHints,
  wordingIcons,
} from './ToolIcons';
import { wordings } from './wording';

/**
 * The teacher and admin page header as icons (owner, 2026-12-29): clock
 * format, language, text size, wording, the notification bell and the
 * theme, all the same square size. A tap shows a short hint naming what
 * changed. The parent page keeps its labelled buttons.
 */
export function HeaderIconTools({
  fontSize,
  onFontSize,
  theme,
  onTheme,
}: {
  fontSize: FontSize;
  onFontSize: (next: FontSize) => void;
  theme: AppTheme;
  onTheme: (next: AppTheme) => void;
}) {
  const {
    t,
    locale,
    clockFormat,
    selectClockFormat,
    selectLocale,
    wording,
    selectWording,
  } = useLocale();
  const { show, element: hint } = useToolHint(locale);

  const nextClock = clockFormat === '12h' ? '24h' : '12h';
  const clockName =
    nextClock === '24h'
      ? t('Switch to 24-hour time', '切换为24小时制')
      : t('Switch to 12-hour time', '切换为12小时制');
  const nextLocale = locale === 'en' ? 'zh-CN' : 'en';
  const languageName = nextLocale === 'en' ? 'Switch to English' : '切换至中文';
  const nextSize = nextFontSize(fontSize);
  const sizeName = t(
    `Text size: ${fontSizeLabel(fontSize, 'en')}. Switch to ${fontSizeLabel(nextSize, 'en')}`,
    `字号：${fontSizeLabel(fontSize, 'zh-CN')}，切换为${fontSizeLabel(nextSize, 'zh-CN')}`,
  );
  const nextWording =
    wordings[(wordings.indexOf(wording) + 1) % wordings.length];

  return (
    <div className="header-tools" data-icons="">
      <button
        type="button"
        className="secondary-button header-icon-button"
        aria-label={clockName}
        title={clockName}
        onClick={() => {
          selectClockFormat(nextClock);
          show(
            nextClock === '24h'
              ? t('24-hour time', '24 小时制')
              : t('12-hour time', '12 小时制'),
          );
        }}
      >
        <ClockIcon />
      </button>
      <button
        type="button"
        className="secondary-button header-icon-button"
        lang={nextLocale}
        aria-label={languageName}
        title={languageName}
        onClick={() => {
          selectLocale(nextLocale);
          show(nextLocale === 'en' ? 'English' : '中文', nextLocale);
        }}
      >
        <LanguageIcon />
      </button>
      <button
        type="button"
        className="secondary-button header-icon-button font-size-toggle"
        aria-label={sizeName}
        title={sizeName}
        onClick={() => {
          onFontSize(nextSize);
          show(
            t(
              `Text: ${fontSizeLabel(nextSize, 'en')}`,
              `字号：${fontSizeLabel(nextSize, 'zh-CN')}`,
            ),
          );
        }}
      >
        <TextSizeIcon />
      </button>
      {locale === 'zh-CN' && (
        <button
          type="button"
          className="secondary-button header-icon-button wording-toggle"
          aria-label="切换界面用语"
          title="切换界面用语"
          onClick={() => {
            selectWording(nextWording);
            show(wordingHints[nextWording]);
          }}
        >
          <span aria-hidden="true">{wordingIcons[wording]}</span>
        </button>
      )}
      {/* Shown once a signed-in page offers it (owner, 2026-12-28). */}
      <NotificationBell />
      <AppThemeToggle
        theme={theme}
        onChange={(next) => {
          onTheme(next);
          show(
            next === 'dark'
              ? t('Dark theme', '深色主题')
              : t('Light theme', '浅色主题'),
          );
        }}
      />
      {hint}
    </div>
  );
}
