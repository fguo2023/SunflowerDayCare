import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  MessageNotificationToggle,
  NotificationBell,
  NotificationSlotProvider,
} from '../../src/app/MessageNotificationToggle';

function zh(node: ReactNode) {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">{node}</LocaleProvider>,
  );
}
const turnOn = async () => {};

test('the header bell shows nothing until a signed-in page offers it', () => {
  expect(
    zh(
      <NotificationSlotProvider>
        <NotificationBell />
      </NotificationSlotProvider>,
    ),
  ).toBe('');
});

test('the bell panel says what staff and parents are notified of', () => {
  const staff = zh(
    <MessageNotificationToggle
      audience="staff"
      status="off"
      onTurnOn={turnOn}
      onTurnOff={() => {}}
    />,
  );
  expect(staff).toContain('role="switch"');
  expect(staff).toContain('家长发来新的出勤留言或接领留言时');
  expect(staff).toContain('通知不显示姓名和内容');

  const parent = zh(
    <MessageNotificationToggle
      audience="parent"
      status="off"
      onTurnOn={turnOn}
      onTurnOff={() => {}}
    />,
  );
  expect(parent).toContain('园方回复您的留言或处理您的请假申请时');
  expect(parent).toContain('孩子被标记为已就绪');

  const blocked = zh(
    <MessageNotificationToggle
      audience="parent"
      status="blocked"
      onTurnOn={turnOn}
      onTurnOff={() => {}}
    />,
  );
  expect(blocked).toContain('通知已被浏览器阻止');
  expect(blocked).toContain('disabled');

  const unsupported = zh(
    <MessageNotificationToggle
      audience="staff"
      status="unsupported"
      onTurnOn={turnOn}
      onTurnOff={() => {}}
    />,
  );
  expect(unsupported).not.toContain('role="switch"');
  expect(unsupported).toContain('iPhone 请先把应用添加到主屏幕');
});

test('on an iPhone Home Screen app the panel says how to get the keyboard back', () => {
  const props = {
    audience: 'parent' as const,
    status: 'off' as const,
    onTurnOn: turnOn,
    onTurnOff: () => {},
  };
  expect(zh(<MessageNotificationToggle {...props} ios />)).toContain(
    '若键盘只能打英文，请从多任务界面关掉本应用再重新打开',
  );
  expect(
    zh(<MessageNotificationToggle {...props} ios={false} />),
  ).not.toContain('键盘');
});

test('iPhone Home Screen apps show no system notification while open', async () => {
  const { systemNotificationAllowed } =
    await import('../../src/app/messageNotifications');
  expect(systemNotificationAllowed(true, true)).toBe(false);
  expect(systemNotificationAllowed(true, false)).toBe(true);
  expect(systemNotificationAllowed(false, true)).toBe(true);
  const ios = zh(
    <MessageNotificationToggle
      audience="parent"
      status="on"
      onTurnOn={turnOn}
      onTurnOff={() => {}}
      ios
    />,
  );
  expect(ios).toContain('应用打开时不弹通知，新消息直接显示在页面上');
  expect(ios).not.toContain('发送测试通知');
});

test('once on, other devices can send a test notification', () => {
  const props = {
    audience: 'staff' as const,
    onTurnOn: turnOn,
    onTurnOff: () => {},
    ios: false,
  };
  expect(zh(<MessageNotificationToggle {...props} status="on" />)).toContain(
    '发送测试通知',
  );
  expect(
    zh(<MessageNotificationToggle {...props} status="off" />),
  ).not.toContain('发送测试通知');
});

test('plain http (the LAN test version) says notifications need https', () => {
  const lan = zh(
    <MessageNotificationToggle
      audience="parent"
      status="unsupported"
      onTurnOn={turnOn}
      onTurnOff={() => {}}
      insecure
    />,
  );
  expect(lan).toContain('局域网测试版无法弹出通知');
  expect(lan).not.toContain('iPhone 请先把应用添加到主屏幕');
});
