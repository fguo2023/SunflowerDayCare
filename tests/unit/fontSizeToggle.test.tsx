import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { FontSizeToggle } from '../../src/app/fontSize';
import { LocaleProvider } from '../../src/app/locale';

const render = (fontSize: 'small' | 'normal' | 'large' | 'larger') =>
  renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <FontSizeToggle fontSize={fontSize} onChange={() => undefined} />
    </LocaleProvider>,
  );

test('the text size button names the current size and the next one', () => {
  expect(render('normal')).toContain('字号：标准');
  expect(render('normal')).toContain('切换为大');
  expect(render('large')).toContain('切换为特大');
  expect(render('larger')).toContain('切换为小');
  expect(render('small')).toContain('字号：小');
  expect(render('small')).toContain('切换为标准');
});

test('on the display the text size button keeps the width of its longest label', () => {
  const html = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <FontSizeToggle fontSize="large" onChange={() => undefined} steadyWidth />
    </LocaleProvider>,
  );
  expect(html).toContain('data-steady-width="true"');
  expect(html).toContain('<span>字号：大</span>');
  // Every label is laid out, hidden, so the button never changes size.
  for (const label of ['字号：小', '字号：标准', '字号：大', '字号：特大'])
    expect(html).toContain(
      `<span class="font-size-toggle-sizer" aria-hidden="true">${label}</span>`,
    );
  expect(render('large')).not.toContain('font-size-toggle-sizer');
});
