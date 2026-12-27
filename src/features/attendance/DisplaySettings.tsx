import { useEffect, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';

const fits = ['auto', 'wide', 'safe'] as const;
type DisplayFit = (typeof fits)[number];
const fitKey = 'sunflower-connect-display-fit';

export function useDisplayFit() {
  const [fit, setFit] = useState<DisplayFit>(() => {
    try {
      const stored = window.localStorage.getItem(fitKey);
      return fits.find((value) => value === stored) ?? 'auto';
    } catch {
      return 'auto';
    }
  });

  function changeFit(next: DisplayFit) {
    setFit(next);
    try {
      window.localStorage.setItem(fitKey, next);
    } catch {
      // Storage is optional on TVs and in private browsing.
    }
  }
  return [fit, changeFit] as const;
}

function screenInfo() {
  if (typeof window === 'undefined') return null;
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    ratio: window.devicePixelRatio || 1,
    full: !!document.fullscreenElement,
  };
}

export function DisplaySettings({
  open,
  fit,
  onChange,
  children,
}: {
  open: boolean;
  fit: DisplayFit;
  onChange: (fit: DisplayFit) => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const [screen, setScreen] = useState(screenInfo);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const update = () => setScreen(screenInfo());
    update();
    window.addEventListener('resize', update);
    document.addEventListener('fullscreenchange', update);
    return () => {
      window.removeEventListener('resize', update);
      document.removeEventListener('fullscreenchange', update);
    };
  }, [open]);

  async function toggleFullscreen() {
    setFailed(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFailed(true);
    }
  }

  const labels = {
    auto: t('Auto fit', '自动适配'),
    wide: t('Fill width', '铺满宽度'),
    safe: t('Safe margins', '防裁边'),
  };
  return (
    <div id="tv-screen-settings" className="tv-settings" hidden={!open}>
      <div
        className="tv-fit-options"
        role="group"
        aria-label={t('Screen fit', '画面适配')}
      >
        {fits.map((value) => (
          <button
            key={value}
            className="secondary-button"
            type="button"
            aria-pressed={fit === value}
            onClick={() => onChange(value)}
          >
            {labels[value]}
          </button>
        ))}
      </div>
      {open && screen && document.fullscreenEnabled && (
        <button
          type="button"
          className="secondary-button"
          onClick={() => void toggleFullscreen()}
        >
          {screen.full
            ? t('Exit full screen', '退出全屏')
            : t('Full screen', '全屏显示')}
        </button>
      )}
      {children}
      {open && screen && (
        <p className="tv-screen-info">
          {t('Browser viewport', '浏览器可用画面')} {screen.width} ×{' '}
          {screen.height} CSS px
          {' · '}
          {t('Pixel ratio', '像素比')} {screen.ratio.toFixed(2)}
        </p>
      )}
      {open && screen && (!document.fullscreenEnabled || failed) && (
        <p role="status">
          {t(
            'Use the browser menu for full screen.',
            '请在浏览器菜单中选择全屏。',
          )}
        </p>
      )}
    </div>
  );
}
