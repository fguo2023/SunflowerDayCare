import { useLocale } from './locale';
import { wordings, type Wording } from './wording';

const icons: Record<Wording, string> = {
  plain: '💬',
  v1: '🌻',
  v2: '🌼',
  v3: '🌱',
};

/** A single press cycles the Chinese wording, just like the text size control. */
export function WordingToggle() {
  const { locale, wording, selectWording } = useLocale();
  if (locale === 'en') return null;
  const next = wordings[(wordings.indexOf(wording) + 1) % wordings.length];
  return (
    <button
      type="button"
      className="secondary-button language-toggle theme-toggle wording-toggle"
      aria-label="切换界面用语"
      onClick={() => selectWording(next)}
    >
      <span aria-hidden="true">{icons[wording]}</span>
    </button>
  );
}
