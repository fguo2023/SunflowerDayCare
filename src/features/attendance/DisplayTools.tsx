import { fontSizeLabel, nextFontSize, type FontSize } from '../../app/fontSize';
import { useLocale } from '../../app/locale';
import {
  ChimeIcon,
  LanguageIcon,
  SettingsIcon,
  TextSizeIcon,
  VoiceIcon,
  useToolHint,
  wordingHints,
  wordingIcons,
} from '../../app/ToolIcons';
import { wordings } from '../../app/wording';
import type { ArrivalChimeStatus } from '../pickup/arrivalChime';
import type { ArrivalSpeechStatus } from '../pickup/arrivalSpeech';

/**
 * The display's header controls as icons (owner, 2026-12-29): sound, voice,
 * text size, wording, screen settings and language take little room. Each
 * keeps its full name for screen readers and on hover; a tap shows a short
 * hint naming what changed.
 */
export function DisplayTools({
  chime,
  speech,
  size,
  onSize,
  settingsOpen,
  onSettings,
}: {
  chime?: { status: ArrivalChimeStatus; onToggle: () => void };
  speech?: { status: ArrivalSpeechStatus; onToggle: () => void };
  size: FontSize;
  onSize: (next: FontSize) => void;
  settingsOpen: boolean;
  onSettings: (open: boolean) => void;
}) {
  const { t, locale, wording, selectWording, selectLocale } = useLocale();
  const { show, element: hint } = useToolHint(locale);

  const chimeOn = chime?.status === 'on';
  const chimeName =
    chime?.status === 'unsupported'
      ? t('Sound unavailable', '不支持提示音')
      : chimeOn
        ? t('Turn off sound', '关闭提示音')
        : t('Turn on sound', '开启提示音');
  const speechOn = speech?.status === 'on';
  const speechName = speechOn
    ? t('Turn off voice', '关闭语音')
    : t('Turn on voice', '开启语音');
  const nextSize = nextFontSize(size);
  const sizeName = t(
    `Text size: ${fontSizeLabel(size, 'en')}. Switch to ${fontSizeLabel(nextSize, 'en')}`,
    `字号：${fontSizeLabel(size, 'zh-CN')}，切换为${fontSizeLabel(nextSize, 'zh-CN')}`,
  );
  const nextWording =
    wordings[(wordings.indexOf(wording) + 1) % wordings.length];
  const settingsName = settingsOpen
    ? t('Close settings', '收起设置')
    : t('Screen settings', '屏幕设置');
  const nextLocale = locale === 'en' ? 'zh-CN' : 'en';
  const languageName = nextLocale === 'en' ? 'Switch to English' : '切换至中文';

  return (
    <div className="tv-header-tools">
      {chime && (
        <button
          type="button"
          className="secondary-button tv-icon-button tv-sound-toggle"
          data-active={chimeOn}
          data-display-sound="chime"
          disabled={chime.status === 'unsupported'}
          aria-label={chimeName}
          title={chimeName}
          onClick={() => {
            chime.onToggle();
            show(
              chimeOn
                ? t('Sound off', '提示音已关闭')
                : t('Sound on', '提示音已开启'),
            );
          }}
        >
          {/* The name says the next action, so aria-pressed is not used. */}
          <ChimeIcon on={chimeOn} />
        </button>
      )}
      {speech && (
        <button
          type="button"
          className="secondary-button tv-icon-button tv-sound-toggle"
          data-active={speechOn}
          data-display-sound="voice"
          aria-label={speechName}
          title={speechName}
          onClick={() => {
            speech.onToggle();
            show(
              speechOn
                ? t('Voice off', '语音已关闭')
                : t('Voice on', '语音已开启'),
            );
          }}
        >
          <VoiceIcon on={speechOn} />
        </button>
      )}
      <button
        type="button"
        className="secondary-button tv-icon-button font-size-toggle"
        aria-label={sizeName}
        title={sizeName}
        onClick={() => {
          onSize(nextSize);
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
          className="secondary-button tv-icon-button wording-toggle"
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
      <button
        type="button"
        className="secondary-button tv-icon-button tv-screen-toggle"
        aria-expanded={settingsOpen}
        aria-controls="tv-screen-settings"
        aria-label={settingsName}
        title={settingsName}
        onClick={() => {
          onSettings(!settingsOpen);
          show(
            settingsOpen
              ? t('Settings closed', '已收起设置')
              : t('Screen settings', '屏幕设置'),
          );
        }}
      >
        <SettingsIcon />
      </button>
      <button
        type="button"
        className="secondary-button tv-icon-button tv-language-toggle"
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
      {hint}
    </div>
  );
}
