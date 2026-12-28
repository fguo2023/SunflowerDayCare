import { useEffect, useRef, useState } from 'react';

/**
 * Message notifications for staff (owner, 2026-12-28). While the app is open
 * or recently in the background, a new unread message shows a system
 * notification through a worker that caches nothing. The text never names a
 * child or quotes a message, as it may show on a lock screen. Nothing is sent
 * when the app is closed: that needs a push server, which this plan has not.
 */

const workerUrl = '/notify-sw.js';
const storagePrefix = 'sunflower-connect-message-notifications';

export type NotificationStatus = 'unsupported' | 'off' | 'on' | 'blocked';

export function notificationsSupported() {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator
  );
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

export type MessageKind = 'attendance' | 'pickup';

export function notificationText(kind: MessageKind, count: number) {
  return kind === 'pickup'
    ? `有 ${count} 条新的接领留言`
    : `有 ${count} 条新的出勤留言`;
}

async function show(kind: MessageKind, count: number, url: string) {
  const registration = await navigator.serviceWorker.ready;
  await registration.showNotification('Sunflower Connect', {
    body: notificationText(kind, count),
    tag: `sunflower-messages-${kind}`,
    icon: '/icons/sunflower-192.png',
    badge: '/icons/sunflower-64.png',
    data: { url },
  });
}

/**
 * Notifies once for each message that becomes unread after the page has
 * loaded. Messages already waiting at sign-in show in the page, not as a
 * notification. `keys` identify the unread messages (student and text).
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
    // `signature` stands for `keys`, which is a new array on every render.
  }, [on, kind, signature, url]);
}
