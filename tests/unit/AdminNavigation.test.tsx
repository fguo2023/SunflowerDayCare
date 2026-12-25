import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  AdminSchoolSelector,
  AdminToolBack,
} from '../../src/features/admin/AdminNavigation';

const schools = [{ id: 'school-a', name: 'Sample School' }];
const render = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">{node}</LocaleProvider>,
  );

test('the school list offers Add school only when asked (one school for now)', () => {
  // One school for now: Add school is off unless allowAdd is set.
  expect(
    render(
      <AdminSchoolSelector
        schools={schools}
        selected="school-a"
        onChange={() => undefined}
      />,
    ),
  ).not.toContain('添加园所');
  const normal = render(
    <AdminSchoolSelector
      schools={schools}
      selected="school-a"
      onChange={() => undefined}
      allowAdd
    />,
  );
  expect(normal).toContain('添加园所');

  const inTool = render(
    <AdminSchoolSelector
      schools={schools}
      selected="school-a"
      onChange={() => undefined}
      allowAdd={false}
    />,
  );
  expect(inTool).not.toContain('添加园所');
  expect(inTool).toContain('Sample School');

  // With no school chosen, a disabled prompt stands in for Add school.
  const noneChosen = render(
    <AdminSchoolSelector
      schools={schools}
      selected=""
      onChange={() => undefined}
      allowAdd={false}
    />,
  );
  expect(noneChosen).not.toContain('添加园所');
  expect(noneChosen).toMatch(
    /<option value="" disabled=""[^>]*>请选择园所<\/option>/,
  );
});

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
