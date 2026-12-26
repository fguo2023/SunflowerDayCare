import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { ClockInAllAction } from '../../src/features/attendance/ClockInAllAction';

const render = (students: { id: string; name: string }[]) =>
  renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ClockInAllAction students={students} onConfirm={async () => {}} />
    </LocaleProvider>,
  );

test('clock in all counts the students still waiting', () => {
  const markup = render([
    { id: 'sample-a', name: 'Sample A' },
    { id: 'sample-b', name: 'Sample B' },
  ]);
  expect(markup).toContain('全部签到（2）');
});

test('clock in all is hidden when nobody is waiting', () => {
  expect(render([])).toBe('');
});
