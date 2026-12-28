import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocale } from './locale';
import {
  insecureConnection,
  iosHomeScreenApp,
  showTestNotification,
  useNotificationChoice,
  type NotificationStatus,
} from './messageNotifications';

/**
 * The notification bell sits in the header beside the text size
 * (owner, 2026-12-28). A signed-in staff or parent page offers it; the
 * header shows it only then. Tapping it opens a short explanation and the
 * on/off switch below.
 */
export type NotificationAudience = 'staff' | 'parent';
type Account = { id: string; audience: NotificationAudience };
type Slot = {
  account: Account | null;
  setAccount: (account: Account | null) => void;
  choice: ReturnType<typeof useNotificationChoice>;
};

const SlotContext = createContext<Slot | null>(null);

export function NotificationSlotProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [account, setAccount] = useState<Account | null>(null);
  const choice = useNotificationChoice(account?.id ?? '');
  return (
    <SlotContext.Provider value={{ account, setAccount, choice }}>
      {children}
    </SlotContext.Provider>
  );
}

/** Offers the header bell for this account; true while notifications are on. */
export function useNotificationBell(
  accountId: string,
  audience: NotificationAudience,
) {
  const slot = useContext(SlotContext);
  const setAccount = slot?.setAccount;
  useEffect(() => {
    if (!setAccount) return;
    setAccount({ id: accountId, audience });
    return () => setAccount(null);
  }, [setAccount, accountId, audience]);
  return slot?.account?.id === accountId && slot.choice.status === 'on';
}

function BellIcon({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" />
      <path d="M10.3 20a2 2 0 0 0 3.4 0" />
      {!on && <path d="M3 3l18 18" />}
    </svg>
  );
}

/** The header bell and its panel. Nothing shows until a page offers it. */
export function NotificationBell() {
  const slot = useContext(SlotContext);
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  if (!slot?.account) return null;
  const { status, turnOn, turnOff } = slot.choice;
  const on = status === 'on';
  const label = on
    ? t('Notifications: on', '留言通知：已开启')
    : t('Notifications: off', '留言通知：已关闭');
  return (
    <div className="notify-bell" ref={wrapper}>
      <button
        ref={button}
        type="button"
        className="secondary-button language-toggle notify-bell-button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={panelId}
        data-on={on}
        onClick={() => setOpen(!open)}
      >
        <BellIcon on={on} />
      </button>
      {open && (
        <div
          id={panelId}
          className="notify-popover"
          role="group"
          aria-label={t('Notifications', '留言通知')}
        >
          <MessageNotificationToggle
            audience={slot.account.audience}
            status={status}
            onTurnOn={turnOn}
            onTurnOff={turnOff}
          />
        </div>
      )}
    </div>
  );
}

/** The switch and what it does, for staff or for parents. */
export function MessageNotificationToggle({
  audience,
  status,
  onTurnOn,
  onTurnOff,
  ios = iosHomeScreenApp(),
  insecure = insecureConnection(),
  onTest = showTestNotification,
}: {
  audience: NotificationAudience;
  status: NotificationStatus;
  onTurnOn: () => Promise<void>;
  onTurnOff: () => void;
  /** An iPhone Home Screen app, where iOS has a keyboard problem. */
  ios?: boolean;
  /** Plain http (the LAN test server), where browsers allow no notifications. */
  insecure?: boolean;
  /** Sends a test notification; false when none may show now. */
  onTest?: () => Promise<boolean>;
}) {
  const { t } = useLocale();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [test, setTest] = useState<'sent' | 'failed' | null>(null);
  const purpose =
    audience === 'staff'
      ? t(
          'When a parent sends a new attendance or pickup message, this device shows a notification.',
          '开启后，家长发来新的出勤留言或接领留言时，本机会弹出通知。',
        )
      : t(
          'When your child is marked ready for pickup, the school replies to your message or decides a leave request, this device shows a notification.',
          '开启后，孩子被标记为已就绪、园方回复您的留言或处理您的请假申请时，本机会弹出通知。',
        );
  const limits = t(
    'Notifications show no names or text, and work only while the app is open or in the background.',
    '通知不显示姓名和内容；只在应用打开或在后台时有效，完全关闭后不会通知。',
  );
  if (status === 'unsupported')
    return (
      <div className="message-notify">
        <p className="message-notify-note">{purpose}</p>
        <p className="message-notify-note">
          {insecure
            ? t(
                'Notifications need a secure (https) connection; the LAN test version cannot show them.',
                '通知需要安全连接（https），局域网测试版无法弹出通知。',
              )
            : t(
                'This browser cannot show notifications. On iPhone, add the app to the Home Screen first.',
                '此浏览器不支持通知。iPhone 请先把应用添加到主屏幕。',
              )}
        </p>
      </div>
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
        <strong>{t('Notifications', '留言通知')}</strong>
        <span>{purpose}</span>
        <span>
          {status === 'blocked'
            ? t(
                'Notifications are blocked. Allow them for this site in the browser settings.',
                '通知已被浏览器阻止，请在浏览器设置中允许本网站通知。',
              )
            : limits}
        </span>
      </label>
      {ios ? (
        <p className="message-notify-note">
          {t(
            'iPhone: to keep the Chinese keyboard working, notifications show only while the app is in the background; while it is open, new messages show on the page. If the keyboard types only English, close the app from the app switcher and open it again (an iOS problem).',
            'iPhone 提示：为避免中文键盘失灵，应用打开时不弹通知，新消息直接显示在页面上；切到后台时才弹通知。若键盘只能打英文，请从多任务界面关掉本应用再重新打开（iOS 系统问题）。',
          )}
        </p>
      ) : (
        status === 'on' && (
          <div className="message-notify-test">
            <button
              type="button"
              className="secondary-button"
              onClick={async () => {
                setTest(null);
                try {
                  setTest((await onTest()) ? 'sent' : null);
                } catch {
                  setTest('failed');
                }
              }}
            >
              {t('Send a test notification', '发送测试通知')}
            </button>
            {test && (
              <p
                className="message-notify-note"
                role={test === 'failed' ? 'alert' : 'status'}
              >
                {test === 'sent'
                  ? t(
                      'Sent. If nothing appeared, allow notifications for this app (or Chrome) in the phone’s Settings, and check that Do Not Disturb is off.',
                      '已发送。如果没有看到，请在手机「设置」里允许本应用（或 Chrome）的通知，并确认没有开勿扰模式。',
                    )
                  : t(
                      'The test notification could not be sent. Turn notifications off and on again.',
                      '测试通知未能发出，请关闭后重新开启通知。',
                    )}
              </p>
            )}
          </div>
        )
      )}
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
