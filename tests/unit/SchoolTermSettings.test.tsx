import type { DocumentReference } from 'firebase/firestore';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  SchoolTermDataPanel,
  SchoolTermSettings,
} from '../../src/features/admin/SchoolTermSettings';
import type { SchoolTermState } from '../../src/features/admin/schoolTerm';

function termCard(
  state: SchoolTermState,
  today = '2026-12-24',
  expanded = false,
) {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <SchoolTermSettings
        onOpenData={() => undefined}
        school={{} as DocumentReference}
        uid="admin"
        today={today}
        state={state}
      />
      <SchoolTermDataPanel
        expanded={expanded}
        onToggle={() => undefined}
        school={{} as DocumentReference}
        uid="admin"
        today={today}
        state={state}
        schoolName="合成测试园"
        students={[]}
      />
    </LocaleProvider>,
  );
}

test('export, clearing and earlier terms are three steps; clearing asks first', () => {
  const markup = termCard({ termStart: '2027-01-08', startDay: '2025-12-24' });
  expect(markup).toContain('导出出勤 PDF');
  expect(markup).toContain('清除今天以前的历史数据');
  const steps = [...markup.matchAll(/data-step="(\w+)"/g)].map(
    ([, step]) => step,
  );
  expect(steps).toEqual(['export', 'clear', 'archive']);

  // The question shows only after the clear button; no typed name is needed.
  expect(markup).not.toContain('是否已经导出数据并保存');
  expect(markup).not.toContain('输入园所名称');
  // The clear button is not held back until a PDF is exported.
  expect(markup).not.toMatch(/disabled=""[^>]*>清除今天以前的历史数据/);
});

test('the report starts with the actions collapsed and help closed', () => {
  const markup = termCard({ termStart: '2027-01-08', startDay: '2025-12-24' });
  const settings = markup.slice(0, markup.indexOf('</section>'));
  expect(settings).toContain('>导出与清除周期数据</button>');
  expect(settings).not.toContain('delete-school-button');
  expect(markup).toMatch(
    /aria-expanded="false"[^>]*aria-controls="[^"]+-data-heading-help"/,
  );
  expect(markup).toMatch(/class="settings-help pickup-status"[^>]*hidden=""/);
  expect(markup).toMatch(
    /class="school-term-toggle"[^>]*aria-expanded="false"/,
  );
  expect(markup).toMatch(/class="school-term-end"[^>]*hidden=""/);
  expect(markup).toContain('以前周期');
  expect(markup).toContain('2026年12月24日以前');
});

test('a direct request opens the actions but keeps the help closed', () => {
  const markup = termCard(
    { termStart: '2027-01-08', startDay: '2025-12-24' },
    '2026-12-24',
    true,
  );
  expect(markup).toMatch(/class="school-term-toggle"[^>]*aria-expanded="true"/);
  expect(markup).not.toMatch(/class="school-term-end"[^>]*hidden=""/);
  expect(markup).toMatch(/class="settings-help pickup-status"[^>]*hidden=""/);
  expect(markup).toContain('data-step="archive"');
});

test('export and clearing are a card of their own, after the term card', () => {
  const markup = termCard({ termStart: '2027-01-08', startDay: '2025-12-24' });
  const term = markup.indexOf('新学期开园');
  const data = markup.indexOf('id="school-term-data"');
  expect(term).toBeGreaterThanOrEqual(0);
  expect(data).toBeGreaterThan(term);
  expect(markup.indexOf('导出出勤 PDF')).toBeGreaterThan(data);
  expect(markup).toContain('id="school-term-data"');
});

test('without an opening day there is no export or clearing', () => {
  const markup = termCard({ startDay: '2025-12-24' });
  expect(markup).not.toContain('清除今天以前的历史数据');
  expect(markup).not.toContain('导出出勤 PDF');
  // An earlier term's archive file can still be opened.
  expect(markup).toContain('data-step="archive"');
  expect(markup).toContain('accept=".json,application/json"');
});

test('15 days before the end: the term, the days left and the new term button', () => {
  const markup = termCard(
    { startDay: '2025-12-24', termStart: '2026-08-01', termEnd: '2026-12-30' },
    '2026-12-24',
  );
  expect(markup).toContain('2026年8月1日至2026年12月30日');
  expect(markup).toContain('本周期还剩 6 天');
  expect(markup).toContain('>设置新的开园日与结束日</button>');
  expect(markup).toContain('清除今天以前的历史数据');
  expect(markup).not.toContain('下一周期');
  // Earlier in the term the button changes the current term.
  const earlier = termCard(
    { startDay: '2025-12-24', termStart: '2026-08-01', termEnd: '2027-08-01' },
    '2026-12-24',
  );
  expect(earlier).toContain('>更改当前周期</button>');
  expect(earlier).not.toContain('本周期还剩');
});
