import { useEffect, useState } from 'react';
import { useLocale } from './locale';

const checkInterval = 15 * 60_000;

export function newBuildId(current: string, marker: unknown) {
  if (!marker || typeof marker !== 'object' || !('buildId' in marker)) return;
  const id = marker.buildId;
  return typeof id === 'string' &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) &&
    id !== current
    ? id
    : undefined;
}

// Keep the current page and its listeners running until the user opts in.
// Never offer a reload on top of a confirmation or an unconfirmed pickup.
function occupied() {
  return !!document.querySelector(
    'dialog[open], [role="dialog"], [aria-busy="true"], form:focus-within',
  );
}

export function UpdateNotice() {
  const { t } = useLocale();
  const [available, setAvailable] = useState<string>();
  const [later, setLater] = useState<string>();
  const [wait, setWait] = useState(false);

  useEffect(() => {
    let previousCheck = 0;
    let request: AbortController | undefined;
    let stopped = false;

    async function check() {
      if (
        document.hidden ||
        !navigator.onLine ||
        request ||
        Date.now() - previousCheck < 60_000
      )
        return;
      previousCheck = Date.now();
      request = new AbortController();
      const timeout = window.setTimeout(() => request?.abort(), 10_000);
      try {
        const response = await fetch('/version.json', {
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: request.signal,
        });
        if (
          !response.ok ||
          !response.headers.get('content-type')?.includes('application/json')
        )
          return;
        const id = newBuildId(
          import.meta.env.VITE_BUILD_ID,
          await response.json(),
        );
        if (!stopped && !document.hidden && !occupied()) {
          setAvailable(id);
          setWait(false);
        }
      } catch {
        // Offline, captive portal or a host without a marker: keep working.
      } finally {
        window.clearTimeout(timeout);
        request = undefined;
      }
    }
    const timer = window.setInterval(check, checkInterval);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    void check();
    return () => {
      stopped = true;
      request?.abort();
      window.clearInterval(timer);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  if (!available || available === later) return null;
  return (
    <aside className="update-notice">
      <p role="status">
        {wait
          ? t(
              'Finish the current action and try again when online.',
              '请联网并完成当前操作后再试。',
            )
          : t(
              'An update is available. Save your work before refreshing.',
              '有新版本，请保存当前操作后刷新。',
            )}
      </p>
      <button
        type="button"
        className="secondary-button"
        onClick={() => setLater(available)}
      >
        {t('Later', '稍后')}
      </button>
      <button
        type="button"
        className="primary-button"
        onClick={() => {
          if (!navigator.onLine || occupied()) setWait(true);
          else window.location.reload();
        }}
      >
        {t('Refresh', '刷新更新')}
      </button>
    </aside>
  );
}
