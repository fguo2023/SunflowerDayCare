import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { StudentPicker } from '../../src/features/admin/StudentPicker';

test('a program filter with no students is disabled', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <StudentPicker
        students={[
          { id: 'sample-a', name: 'Sample A' },
          { id: 'sample-b', name: 'Sample B' },
        ]}
        programs={new Map([['sample-a', { regular: true, weekend: false }]])}
        emptyLabel="none"
        onChange={() => undefined}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain(
    '<button type="button" aria-pressed="true">全部学员 <strong>2</strong></button>',
  );
  expect(markup).toContain(
    '<button type="button" aria-pressed="false">常规班 <strong>2</strong></button>',
  );
  expect(markup).toContain(
    '<button type="button" aria-pressed="false" disabled="">周末班 <strong>0</strong></button>',
  );
});
