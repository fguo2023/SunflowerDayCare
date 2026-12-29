import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { AdminManual, RoleGuide } from '../../src/features/admin/AdminManual';
import { OperationDemo } from '../../src/features/manual/OperationDemo';
import {
  operationDemos,
  type DemoNode,
} from '../../src/features/manual/operationDemos';

const allDemos = Object.values(operationDemos).flat();

function targets(screen: readonly DemoNode[]) {
  return screen.flatMap((node) => {
    switch (node.kind) {
      case 'select':
      case 'field':
        return node.id ? [node.id] : [];
      case 'tabs':
      case 'buttons':
      case 'checks':
        return node.items.flatMap((item) => (item.id ? [item.id] : []));
      case 'dialog':
        return node.buttons.flatMap((item) => (item.id ? [item.id] : []));
      case 'row':
        return node.button?.id ? [node.button.id] : [];
      case 'header':
      case 'notify-panel':
      case 'notice':
        return node.id ? [node.id] : [];
      case 'inbox-head':
        return node.button?.id ? [node.button.id] : [];
      case 'card':
        return [
          ...(node.buttons ?? []).flatMap((item) => (item.id ? [item.id] : [])),
          ...(node.reply?.id ? [node.reply.id] : []),
        ];
      default:
        return [];
    }
  });
}

test('every demo step taps a button that is on its screen, once', () => {
  expect(allDemos.length).toBeGreaterThanOrEqual(30);
  expect(new Set(allDemos.map(({ id }) => id)).size).toBe(allDemos.length);
  for (const demo of allDemos) {
    expect(demo.steps.length, demo.id).toBeGreaterThanOrEqual(2);
    for (const step of demo.steps) {
      const ids = targets(step.screen);
      expect(new Set(ids).size, demo.id).toBe(ids.length);
      if (step.tap) expect(ids, demo.id).toContain(step.tap);
      expect(step.caption[0].trim() && step.caption[1].trim()).toBeTruthy();
    }
  }
});

test('demos use made-up data only', () => {
  const text = JSON.stringify(allDemos);
  for (const email of text.match(/[\w.+-]+@[\w.-]+/g) ?? [])
    expect(email).toMatch(/@example\.test$/);
  expect(text).not.toMatch(/\d{3}-\d{3}-\d{4}/);
});

test('each guide lists its demos, folded until opened', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AdminManual />
    </LocaleProvider>,
  );
  expect(markup.match(/class="operation-demo-fold"/g)).toHaveLength(
    allDemos.length,
  );
  expect(markup).toContain('操作演示');
  expect(markup).toContain('<summary>为孩子签到</summary>');
  // Closed folds do not start a player.
  expect(markup).not.toContain('operation-demo-stage');

  const teacher = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <RoleGuide role="teacher" />
    </LocaleProvider>,
  );
  expect(teacher).toContain('<summary>使用说明</summary>');
  expect(teacher).toContain('交接孩子并签退');
  expect(teacher).not.toContain('审批请假申请');
});

test('a demo opens on its first step with the controls', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <OperationDemo demo={operationDemos['admin-attendance'][0]} />
    </LocaleProvider>,
  );
  expect(markup).toContain('第 1 / 3 步');
  expect(markup).toContain('在「出勤」找到刚到园的孩子，点「签到」。');
  expect(markup).toContain('data-demo-target="in"');
  expect(markup).toContain('上一步');
  expect(markup).toContain('下一步');
});

test('all three guides link to their own board instructions and operation demos', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AdminManual />
    </LocaleProvider>,
  );
  const links = Array.from(
    markup.matchAll(/href="#(manual-[^"]+)"/g),
    (match) => match[1],
  );
  expect(links.length).toBeGreaterThan(0);
  for (const anchor of links) {
    expect(markup.split('id="' + anchor + '"').length, anchor).toBe(2);
  }
  for (const key of Object.keys(operationDemos)) {
    expect(markup).toContain('id="manual-' + key + '"');
  }
  for (const role of ['teacher', 'parent'] as const) {
    const guide = renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <RoleGuide role={role} />
      </LocaleProvider>,
    );
    expect(guide).toContain('href="#manual-' + role + '-board"');
    expect(guide).not.toContain('id="manual-admin-');
    expect(guide).toContain('id="manual-' + role + '-board"');
    expect(guide).toContain(role === 'parent' ? '所有孩子' : '查看学生');
  }
});
