import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { HeaderIconTools } from '../../src/app/HeaderIconTools';
import { LocaleProvider } from '../../src/app/locale';

const render = (fontSize: 'small' | 'normal' | 'large' | 'larger') =>
  renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <HeaderIconTools
        fontSize={fontSize}
        onFontSize={() => undefined}
        theme="light"
        onTheme={() => undefined}
      />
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
