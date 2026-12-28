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
