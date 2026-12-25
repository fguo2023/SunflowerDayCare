import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { AdminToolBack } from '../../src/features/admin/AdminNavigation';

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
