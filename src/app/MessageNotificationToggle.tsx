import { useId, useState } from 'react';
import { useLocale } from './locale';
import type { NotificationStatus } from './messageNotifications';

/** Staff turn message notifications on or off for this browser. */
export function MessageNotificationToggle({
  status,
  onTurnOn,
  onTurnOff,
}: {
  status: NotificationStatus;
  onTurnOn: () => Promise<void>;
  onTurnOff: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (status === 'unsupported')
    return (
      <p className="message-notify message-notify-note">
        {t(
          'This browser cannot show message notifications. On iPhone, add the app to the Home Screen first.',
          '此浏览器不支持留言通知。iPhone 请先把应用添加到主屏幕。',
        )}
      </p>
    );
  return (
    <div className="message-notify">
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={status === 'on'}
        disabled={busy || status === 'blocked'}
        onChange={async (event) => {
          setFailed(false);
          if (!event.target.checked) return onTurnOff();
          setBusy(true);
          try {
            await onTurnOn();
          } catch {
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
      />
      <label htmlFor={id}>
        <strong>{t('Message notifications', '留言通知')}</strong>
        <span>
          {status === 'blocked'
            ? t(
                'Notifications are blocked. Allow them for this site in the browser settings.',
                '通知已被浏览器阻止，请在浏览器设置中允许本网站通知。',
              )
            : t(
                'A notification when a new message arrives, without names or text. Only while the app is open or in the background.',
                '有新留言时弹出通知，不显示姓名和内容。只在应用打开或在后台时有效，完全关闭后不会通知。',
              )}
        </span>
      </label>
      {failed && (
        <p role="alert">
          {t(
            'Notifications could not be turned on. Try again.',
            '未能开启通知，请重试。',
          )}
        </p>
      )}
    </div>
  );
}
