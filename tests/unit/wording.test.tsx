import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider, type Locale } from '../../src/app/locale';
import { WordingToggle } from '../../src/app/WordingToggle';
import { defaultWording, wordText, type Wording } from '../../src/app/wording';
import { AttendancePanel } from '../../src/features/attendance/AttendancePanel';
import { NoteTitle } from '../../src/features/board/BoardViews';
import type { Evaluation } from '../../src/features/board/boardData';

function render(node: ReactNode, wording: Wording, locale: Locale = 'zh-CN') {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale={locale} initialWording={wording}>
      {node}
    </LocaleProvider>,
  );
}

test('the packs give plain names, the sunflower names, and fall back to v1', () => {
  expect(defaultWording).toBe('v1');
  expect(wordText('attendance', 'zh-CN', 'plain')).toBe('出勤');
  expect(wordText('attendance', 'zh-CN', 'v1')).toBe('向日葵打卡');
  expect(wordText('attendance', 'zh-CN', 'v2')).toBe('阳光足迹');
  expect(wordText('attendance', 'zh-CN', 'v3')).toBe('花朵出勤');
  expect(wordText('announcements', 'zh-CN', 'plain')).toBe('园所公告');
  // v3 has no value of its own here, so it uses v1.
  expect(wordText('announcements', 'zh-CN', 'v3')).toBe('向阳播报');
  expect(wordText('noteFor', 'zh-CN', 'plain', '小满')).toBe('小满的老师留言');
  expect(wordText('noteFor', 'zh-CN', 'v1', '小满')).toBe(
    '给小满向日葵的悄悄话',
  );
  // Children are sunflowers, never seeds (owner, 2026-12-29).
  expect(wordText('adminTitle', 'zh-CN', 'v1')).toBe('花田总管');
  expect(wordText('adminRoleHint', 'zh-CN', 'v1')).toBe('首席园丁 · 管理员');
  expect(wordText('adminTitle', 'zh-CN', 'v2')).toBe('花海守望人');
  expect(wordText('adminRoleHint', 'zh-CN', 'v2')).toBe('花海馆长 · 管理员');
  expect(wordText('adminTitle', 'zh-CN', 'v3')).toBe('花田管理');
  expect(wordText('adminRoleHint', 'zh-CN', 'v3')).toBe('园丁长 · 管理员');
  expect(wordText('adminRoleHint', 'zh-CN', 'plain')).toBe('');
  expect(wordText('notes', 'zh-CN', 'v3')).toBe('园丁传信');
  expect(wordText('notes', 'zh-CN', 'v2')).toBe('园丁悄悄话');
  // English never changes with the pack.
  for (const wording of ['plain', 'v1', 'v2', 'v3'] as const)
    expect(wordText('attendance', 'en', wording)).toBe('Attendance');
});

test('filters follow the pack, while the Check in action keeps its name', () => {
  const panel = (
    <AttendancePanel
      roster={[{ id: 'a', name: 'Sample', classroom: '' }]}
      records={{}}
      today="2026-12-28"
      onClockIn={() => undefined}
      onClockOut={() => undefined}
      leaves={new Map()}
    />
  );
  const plain = render(panel, 'plain');
  const v2 = render(panel, 'v2');
  expect(plain).toContain('等待签到 <strong>1</strong>');
  expect(v2).not.toContain('等待签到 <strong>');
  for (const html of [plain, v2]) expect(html).toContain('>签到</button>');
});

const teacherNote = {
  id: 'n1',
  studentId: 'kid1',
  text: 'Sample',
  date: '2026-12-28',
  authorUid: 'T',
  authorRole: 'TEACHER',
  authorName: '秀秀',
} as unknown as Evaluation;

test('note titles: v1 and v2 speak of sunflowers, v3 is short, plain stays child · author', () => {
  const title = <NoteTitle evaluation={teacherNote} child="小满" fun />;
  const fun = '<strong>秀秀园丁</strong> → <strong>小满</strong>向日葵的悄悄话';
  expect(render(title, 'v1')).toBe(fun);
  expect(render(title, 'v2')).toBe(fun);
  expect(render(title, 'v3')).toBe(
    '<strong>秀秀园丁</strong> → <strong>小满</strong>',
  );
  expect(render(title, 'plain')).toBe('<strong>小满</strong> · 秀秀老师');
});

test('Chinese wording uses one icon per pack and no menu or tooltip', () => {
  const icons = new Set<string>();
  for (const pack of ['plain', 'v1', 'v2', 'v3'] as const) {
    const html = render(<WordingToggle />, pack);
    expect(html).toContain('aria-label="切换界面用语"');
    expect(html).not.toMatch(/title=|aria-expanded|<fieldset|<input|用语：/);
    const icon = html.match(/<span aria-hidden="true">([^<]+)<\/span>/)?.[1];
    expect(icon).toBeTruthy();
    if (icon) icons.add(icon);
  }
  expect(icons.size).toBe(4);
  expect(render(<WordingToggle />, 'v1', 'en')).toBe('');
});
