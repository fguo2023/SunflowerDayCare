import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  AdminNavigation,
  AdminToolBack,
} from '../../src/features/admin/AdminNavigation';
import { AdminTodoCard } from '../../src/features/admin/AdminTodos';

const render = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">{node}</LocaleProvider>,
  );

test('the guide and role links have a way back to the school pages', () => {
  const manual = render(
    <AdminToolBack tool="manual" schoolChosen onBack={() => undefined} />,
  );
  expect(manual).toContain('返回园所页面');
  expect(manual).toContain('正在查看使用手册');
  const access = render(
    <AdminToolBack tool="access" schoolChosen onBack={() => undefined} />,
  );
  expect(access).toContain('正在打印各端入口');
  const withoutSchool = render(
    <AdminToolBack
      tool="manual"
      schoolChosen={false}
      onBack={() => undefined}
    />,
  );
  expect(withoutSchool).toContain('返回</button>');
});

test('view buttons show how many items wait, and nothing when none do', () => {
  const html = render(
    <AdminNavigation
      active="attendance"
      onChange={() => undefined}
      items={[
        { id: 'attendance', label: '出勤' },
        { id: 'leaveRequests', label: '请假消息', badge: 3 },
        { id: 'pending', label: '待关联家长', badge: 0 },
      ]}
    />,
  );
  expect(html.match(/<svg[^>]+aria-hidden="true"/g)).toHaveLength(3);
  expect(html).toContain(
    '请假消息</span><span class="admin-view-badge" aria-label="，3 项待处理">3</span>',
  );
  expect(html).toContain('>待关联家长</span></button>');
  expect(html).not.toContain('<select');
});

test('the to-do line shows only the total, and nothing when nothing waits', () => {
  expect(render(<AdminTodoCard total={12} />)).toBe(
    '<p class="panel admin-todo" role="status">待办事项<span class="admin-todo-total">12</span></p>',
  );
  expect(render(<AdminTodoCard total={0} />)).toBe('');
});
