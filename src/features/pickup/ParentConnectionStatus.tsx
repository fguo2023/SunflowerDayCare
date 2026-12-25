import { useEffect, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';

/** A delayed response is not a rejected password or a missing membership.
 * Keep waiting for the server, with a way back if the connection stalls. */
export function ParentConnectionStatus({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 10000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <>
      <p role="status">{children}</p>
      {slow && (
        <div className="panel family-panel">
          <p role="alert">
            {t(
              'Still waiting for the school. Check that your phone and the school computer are on the same Wi-Fi, then reload.',
              '仍在等待园所连接。请确认手机和园所电脑连接同一 Wi-Fi，然后重新加载。',
            )}
          </p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => window.location.reload()}
          >
            {t('Reload page', '重新加载')}
          </button>
        </div>
      )}
    </>
  );
}
