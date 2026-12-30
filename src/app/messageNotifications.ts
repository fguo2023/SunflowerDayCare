import { useEffect, useRef, useState } from 'react';

/**
 * Message notifications (owner, 2026-12-28): staff hear of new messages,
 * parents of replies to their messages, decided leave requests and a child
 * marked ready for pickup (owner, 2026-12-28). While the app is open
 * or recently in the background, a new unread message shows a system
 * notification through a worker that caches nothing. The text never names a
 * child or quotes a message, as it may show on a lock screen. Nothing is sent
 * when the app is closed: that needs a push server, which this plan has not.
 */

const workerUrl = '/notify-sw.js';
const storagePrefix = 'sunflower-connect-message-notifications';

export type NotificationStatus = 'unsupported' | 'off' | 'on' | 'blocked';

/** Notifications need https; the LAN test server is plain http. */
export function insecureConnection() {
  return typeof window !== 'undefined' && window.isSecureContext === false;
}

export function notificationsSupported() {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator
  );
}

/**
 * An iPhone or iPad Home Screen app. After the notification permission
 * dialog there, iOS may keep the keyboard on English until the app is
 * closed and opened again (reported 2026-12-28); the page cannot reset the
 * system keyboard, so the bell panel says how to recover.
 */
export function iosHomeScreenApp() {
  if (typeof window === 'undefined') return false;
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true;
  return ios && standalone;
}

/**
 * Whether a system notification may show now. On an iPhone Home Screen app a
 * notification banner while the app is open can leave the keyboard unable
 * to type Chinese (reported 2026-12-28), so there it shows only while the
 * app is in the background; the open page already shows the message.
 */
export function systemNotificationAllowed(
  ios = iosHomeScreenApp(),
  visible = typeof document !== 'undefined' &&
    document.visibilityState === 'visible',
) {
  return !(ios && visible);
}

function storageKey(accountId: string) {
  return JSON.stringify([storagePrefix, accountId]);
}

function readChoice(accountId: string) {
  try {
    return window.localStorage.getItem(storageKey(accountId)) === 'on';
  } catch {
    return false;
  }
}

function writeChoice(accountId: string, on: boolean) {
  try {
    if (on) window.localStorage.setItem(storageKey(accountId), 'on');
    else window.localStorage.removeItem(storageKey(accountId));
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

function currentStatus(accountId: string): NotificationStatus {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && readChoice(accountId)
    ? 'on'
    : 'off';
}

/** The account's on/off choice for this browser, with the permission prompt. */
export function useNotificationChoice(accountId: string) {
  const [status, setStatus] = useState(() => currentStatus(accountId));
  useEffect(() => {
    setStatus(currentStatus(accountId));
    // Register again on each visit; the browser reuses the same worker.
    if (currentStatus(accountId) === 'on')
      navigator.serviceWorker.register(workerUrl).catch(() => undefined);
  }, [accountId]);

  async function turnOn() {
    if (!notificationsSupported()) return;
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setStatus(permission === 'denied' ? 'blocked' : 'off');
      return;
    }
    await navigator.serviceWorker.register(workerUrl);
    writeChoice(accountId, true);
    setStatus('on');
    // Shows at once that notifications reach this device.
    await showTestNotification().catch(() => undefined);
  }
  function turnOff() {
    writeChoice(accountId, false);
    setStatus(currentStatus(accountId));
  }
  return { status, turnOn, turnOff };
}

/** Keys that are unread now and were not unread last time. */
export function newMessageKeys(
  previous: ReadonlySet<string>,
  current: ReadonlySet<string>,
) {
  return [...current].filter((key) => !previous.has(key));
}

export type MessageKind = 'attendance' | 'pickup' | 'reply' | 'leave' | 'ready';

export function notificationText(kind: MessageKind, count: number) {
  switch (kind) {
    case 'pickup':
      return `有 ${count} 条新的接领留言`;
    case 'reply':
      return count === 1
        ? '园方回复了您的留言'
        : `园方回复了您的 ${count} 条留言`;
    case 'ready':
      return count === 1
        ? '孩子已准备好，可以来接了'
        : `${count} 个孩子已准备好，可以来接了`;
    case 'leave':
      return count === 1
        ? '您的请假申请有回复了'
        : `您的 ${count} 条请假申请有回复了`;
    default:
      return `有 ${count} 条新的出勤留言`;
  }
}

async function notify(tag: string, body: string, url: string) {
  const registration = await navigator.serviceWorker.ready;
  // renotify: a later notification with the same tag alerts again instead
  // of quietly replacing the first one (Android, 2026-12-28).
  const options: NotificationOptions & { renotify?: boolean } = {
    body,
    tag,
    renotify: true,
    icon: '/icons/sunflower-192.png',
    badge: '/icons/sunflower-64.png',
    data: { url },
  };
  await registration.showNotification('Sunflower Connect', options);
}

async function show(kind: MessageKind, count: number, url: string) {
  if (!systemNotificationAllowed()) return;
  await notify(
    `sunflower-messages-${kind}`,
    notificationText(kind, count),
    url,
  );
}

export const testNotificationText = '通知已开启，有新消息时会这样提醒您。';

/**
 * A test notification, so the reader sees that notifications reach this
 * device. Not on an iPhone Home Screen app while open (see above).
 */
export async function showTestNotification() {
  if (!systemNotificationAllowed()) return false;
  await notify(
    'sunflower-messages-test',
    testNotificationText,
    window.location.pathname,
  );
  return true;
}

/** Read, deleted or cleared at clock-out: the shown notification goes too. */
async function close(kind: MessageKind) {
  const registration = await navigator.serviceWorker.ready;
  const shown = await registration.getNotifications({
    tag: `sunflower-messages-${kind}`,
  });
  for (const notification of shown) notification.close();
}

/**
 * Notifies once for each message that becomes unread after the page has
 * loaded. Messages already waiting at sign-in show in the page, not as a
 * notification. `keys` identify the unread messages (student and text), or
 * for parents the replies and decisions.
 */
export function useMessageNotifications(
  on: boolean,
  kind: MessageKind,
  keys: readonly string[] | undefined,
  url: string,
) {
  const seen = useRef<Set<string>>(undefined);
  const signature = keys?.join('\n');
  useEffect(() => {
    if (keys === undefined) return;
    const current = new Set(keys);
    const previous = seen.current;
    seen.current = current;
    if (!on || previous === undefined) return;
    const fresh = newMessageKeys(previous, current);
    if (fresh.length > 0) show(kind, fresh.length, url).catch(() => undefined);
    else if (current.size === 0 && previous.size > 0)
      close(kind).catch(() => undefined);
    // `signature` stands for `keys`, which is a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signature stands for keys, a new array on every render.
  }, [on, kind, signature, url]);
}
