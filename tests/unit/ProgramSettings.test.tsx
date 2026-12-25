import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { ProgramSettings } from '../../src/features/admin/SchoolCalendarSettings';
import type { SchoolCalendar } from '../../src/features/admin/schoolCalendar';

const regular = { openingTime: '07:30', closingTime: '18:00' };

function programs(
  calendar: SchoolCalendar,
  term?: { startDate: string; endDate: string },
) {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ProgramSettings
        calendar={calendar}
        regularHours={{ ...regular, calendar }}
        today="2026-12-24"
        term={term}
        onSave={async () => undefined}
        onSaveRegular={async () => undefined}
        studentCounts={{ weekend: 0, holiday: 0 }}
      />
    </LocaleProvider>,
  );
}

test('the weekend program waits for a term and then runs over it', () => {
  const empty = { closures: {}, holidayPrograms: {} };
  const without = programs(empty);
  expect(without).toContain('请先在「新学期开园」中设置开园日和结束日');
  expect(without).toMatch(/disabled=""[^>]*>设置周末班/);
  const withTerm = programs(empty, {
    startDate: '2026-12-28',
    endDate: '2027-12-28',
  });
  expect(withTerm).not.toMatch(/disabled=""[^>]*>设置周末班/);
  expect(withTerm).toContain('整个周期');
});
