import { useState } from 'react';
import { useLocale } from './locale';

/**
 * Text size for the parent, teacher and admin pages, chosen by each reader
 * (owner, 2026-12-25). Kept on this device only; it holds no private data.
 */
export type FontSize = 'small' | 'normal' | 'large' | 'larger';
export const fontSizes: readonly FontSize[] = [
  'small',
  'normal',
  'large',
  'larger',
];
const storageKey = 'sunflower-connect-font-size';

function storedFontSize(key: string): FontSize {
  try {
    const value = window.localStorage.getItem(key);
    return fontSizes.includes(value as FontSize)
      ? (value as FontSize)
      : 'normal';
  } catch {
    return 'normal';
  }
}

export function useFontSize(key = storageKey) {
  const [fontSize, setFontSize] = useState<FontSize>(() =>
    typeof window === 'undefined' ? 'normal' : storedFontSize(key),
  );
  function selectFontSize(next: FontSize) {
    setFontSize(next);
    try {
      window.localStorage.setItem(key, next);
    } catch {
      // Private browsing: the choice lasts for this visit only.
    }
  }
  return [fontSize, selectFontSize] as const;
}

const labels: Record<FontSize, readonly [string, string]> = {
  small: ['Small', '小'],
  normal: ['Standard', '标准'],
  large: ['Large', '大'],
  larger: ['Extra large', '特大'],
};

/**
 * One button that steps through standard, large, extra large and small text,
 * then back to standard. With steadyWidth (the classroom display, owner
 * 2026-12-29) the button keeps the width of its longest label, so it does
 * not change size as the text size changes.
 */
export function FontSizeToggle({
  fontSize,
  onChange,
  steadyWidth = false,
}: {
  fontSize: FontSize;
  onChange: (next: FontSize) => void;
  steadyWidth?: boolean;
}) {
  const { t } = useLocale();
  const next = fontSizes[(fontSizes.indexOf(fontSize) + 1) % fontSizes.length];
  const label = (size: FontSize) =>
    t(`Text: ${labels[size][0]}`, `字号：${labels[size][1]}`);
  return (
    <button
      type="button"
      className="secondary-button language-toggle font-size-toggle"
      data-steady-width={steadyWidth || undefined}
      aria-label={t(
        `Text size: ${labels[fontSize][0]}. Switch to ${labels[next][0]}`,
        `字号：${labels[fontSize][1]}，切换为${labels[next][1]}`,
      )}
      onClick={() => onChange(next)}
    >
      {steadyWidth ? (
        <>
          <span>{label(fontSize)}</span>
          {fontSizes.map((size) => (
            <span key={size} className="font-size-toggle-sizer" aria-hidden>
              {label(size)}
            </span>
          ))}
        </>
      ) : (
        label(fontSize)
      )}
    </button>
  );
}
