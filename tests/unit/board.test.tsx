import { renderToStaticMarkup } from 'react-dom/server';
import { doc, getFirestore } from 'firebase/firestore';
import { initializeApp } from 'firebase/app';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import {
  matchesName,
  noteStudentName,
} from '../../src/features/board/AdminNoteFilters';
import { boardCutoff } from '../../src/features/board/boardRetention';
import { LocaleProvider } from '../../src/app/locale';
import {
  AnnouncementItems,
  AnnouncementManager,
  TeacherAnnouncements,
  BoardUnread,
  EvaluationPanel,
  EvaluationForm,
  filterEvaluations,
  NoteFilters,
  noteAuthors,
  NoteTitle,
  RosterEvaluation,
} from '../../src/features/board/BoardViews';
import {
  evaluationIds,
  notesOf,
  recentBoardDays,
  validAnnouncement,
  validEvaluation,
} from '../../src/features/board/boardData';

const school = doc(
  getFirestore(initializeApp({ projectId: 'demo-board-unit' }, 'board-unit')),
  'schools',
  'school-01',
);
const at = Date.parse('2026-12-28T18:00:00Z');

function zh(node: ReactNode) {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">{node}</LocaleProvider>,
  );
}

test('announcements last 14 school dates, notes last 7, including today across leap days and new year', () => {
  expect(boardCutoff('2026-01-01', 'announcements')).toBe('2025-12-19');
  expect(boardCutoff('2026-12-28', 'announcements')).toBe('2026-12-15');
  expect(boardCutoff('2026-01-01', 'evaluations')).toBe('2025-12-26');
  expect(boardCutoff('2028-03-06', 'evaluations')).toBe('2028-02-29');
  expect(boardCutoff('2026-03-09', 'announcements')).toBe('2026-02-24');
  const days = recentBoardDays('2026-12-28');
  expect(days[0]).toBe('2026-12-28');
  expect(days.at(-1)).toBe('2026-12-22');
  expect(days).toHaveLength(7);
});

test('announcements hold up to 600 characters, reports up to 200', () => {
  expect(validAnnouncement('好'.repeat(600))).toBe(true);
  expect(validAnnouncement('好'.repeat(601))).toBe(false);
  expect(validAnnouncement('  ')).toBe(false);
  expect(validEvaluation('好'.repeat(200))).toBe(true);
  expect(validEvaluation('好'.repeat(201))).toBe(false);
});

test('announcements show only today by default, with folded previews, edits and the new tag', () => {
  const html = zh(
    <AnnouncementItems
      today="2026-12-28"
      announcements={[
        {
          id: 'b',
          text: '明天是睡衣日',
          day: '2026-12-28',
          createdAt: at,
          updatedAt: at + 1,
        },
        {
          id: 'c',
          text: '今天有绘画课',
          day: '2026-12-28',
          createdAt: at - 1,
          updatedAt: at - 1,
        },
        {
          id: 'a',
          text: '周五放学早',
          day: '2026-12-26',
          createdAt: at - 2 * 86_400_000,
          updatedAt: at - 2 * 86_400_000,
        },
      ]}
      isNew={({ id }) => id === 'b'}
    />,
  );
  expect(html).toContain('明天是睡衣日');
  expect(html).toContain('今天有绘画课');
  expect(html.indexOf('明天是睡衣日')).toBeLessThan(
    html.indexOf('今天有绘画课'),
  );
  expect(html).not.toContain('周五放学早');
  expect(html).toContain('公告日期');
  expect(html).toContain('value="today" selected=""');
  expect(html).toContain('全部往日公告');
  expect(html).toContain('value="2026-12-15"');
  expect(html).not.toContain('value="2026-12-14"');
  expect(html).toContain('今天');
  expect(html).toContain('已修改');
  expect(html.match(/board-new/g)).toHaveLength(1);
  expect(html.match(/<details class="board-entry"/g)).toHaveLength(2);
  expect(
    zh(<AnnouncementItems today="2026-12-28" announcements={[]} />),
  ).toContain('今天暂无公告');
});

test('the family announcement filter covers today and six previous school dates', () => {
  const html = zh(
    <AnnouncementItems
      category="readerAnnouncements"
      today="2026-12-28"
      announcements={[]}
    />,
  );
  expect(html).toContain('value="today" selected=""');
  expect(html).toContain('value="past"');
  expect(html).toContain('value="2026-12-22"');
  expect(html).not.toContain('value="2026-12-21"');
  expect(html.match(/<option/g)).toHaveLength(8);
});

test('teachers and administrators see the empty today view even when yesterday is unread', () => {
  const today = '2026-12-28';
  const announcements = [
    {
      id: 'old',
      text: '往日测试内容',
      day: '2026-12-27',
      createdAt: at - 86400000,
      updatedAt: at - 86400000,
    },
  ];
  const props = { school, today, announcements, failed: false };
  const teacher = zh(
    <TeacherAnnouncements
      {...props}
      marks={{ unread: () => true, unreadCount: 1, markRead: () => {} }}
    />,
  );
  const admin = zh(<AnnouncementManager {...props} actorUid="ADMIN" />);
  for (const html of [teacher, admin]) {
    expect(html).toContain('今天暂无公告');
    expect(html).toContain('公告日期');
    expect(html).toContain('value="2026-12-27"');
    expect(html).not.toContain('往日测试内容');
    expect(html).not.toContain('board-entry');
  }
  expect(teacher).toContain('value="2026-12-22"');
  expect(teacher).not.toContain('value="2026-12-21"');
  expect(admin).toContain('value="2026-12-15"');
  expect(teacher).toContain('全部往日公告（1 条未读）');
  expect(teacher).toMatch(
    /往日公告[^<]*<span class="board-unread"[^>]*>1 条未读<\/span>/,
  );
  expect(admin).not.toContain('条未读');
  expect(teacher).toContain('共 0 条公告');
  expect(admin).not.toContain('确认删除');
});

test('the red count reads N unread and hides at zero', () => {
  expect(zh(<BoardUnread count={2} />)).toContain('2 条未读');
  expect(zh(<BoardUnread count={0} />)).toBe('');
});

test('the administrator opens the composer on demand and can change and delete', () => {
  const html = zh(
    <AnnouncementManager
      school={school}
      today="2026-12-28"
      actorUid="ADMIN"
      failed={false}
      announcements={[
        {
          id: 'a',
          text: '明天是睡衣日',
          day: '2026-12-28',
          createdAt: at,
          updatedAt: at,
        },
      ]}
    />,
  );
  expect(html).toContain('<h2 id="_R_0_">向阳播报</h2>');
  expect(html).toContain('添加向阳播报');
  expect(html).not.toContain('最近 14 天</h3>');
  expect(html).not.toContain('<textarea');
  expect(html).toContain('修改');
  expect(html).toContain('删除');
});

const note = (
  studentId: string,
  authorRole: 'ADMIN' | 'TEACHER',
  authorUid: string,
  authorName: string,
  second = false,
) => ({
  id: evaluationIds('2026-12-28', studentId)[second ? 1 : 0],
  studentId,
  day: '2026-12-28',
  text: '午睡很好\n下午搭积木',
  createdAt: at,
  updatedAt: at,
  authorUid,
  authorRole,
  authorName,
});

test('the teacher starts with only the two note actions and no student names or note content', () => {
  const html = zh(
    <EvaluationPanel
      school={school}
      today="2026-12-28"
      actorUid="TEACHER"
      isAdmin={false}
      failed={false}
      students={[
        { id: 'kid1', name: '小满' },
        { id: 'kid2', name: '阿宝' },
        { id: 'kid3', name: '豆豆' },
      ]}
      writable={new Set(['kid1', 'kid2'])}
      evaluations={
        new Map(
          [
            note('kid1', 'ADMIN', 'ADMIN', 'Sample Admin'),
            note('kid3', 'TEACHER', 'TEACHER', 'Sample Teacher'),
          ].map((entry) => [entry.id, entry]),
        )
      }
    />,
  );
  // Teachers see the playful name, with a decorative emoji.
  expect(html).toContain(
    '<span class="fun-emoji" aria-hidden="true">💌</span>园丁传信',
  );
  expect(html).toContain('写传信');
  expect(html).toContain('查看传信');
  expect(html).toContain('aria-expanded="false"');
  expect(html.match(/<button/g)).toHaveLength(2);
  for (const hidden of [
    '<select',
    '<input',
    '小满',
    '午睡很好',
    '已写',
    '修改',
    '删除',
    'board-entry',
  ])
    expect(html).not.toContain(hidden);
});

test('parents see who wrote the note: the teacher by name, or Administrator', async () => {
  const { EvaluationAuthor } =
    await import('../../src/features/board/BoardViews');
  expect(
    zh(<EvaluationAuthor evaluation={note('k', 'TEACHER', 'T', '王芳')} />),
  ).toBe('王芳老师');
  expect(
    zh(<EvaluationAuthor evaluation={note('k', 'ADMIN', 'A', 'Sample')} />),
  ).toBe('管理员');
});
test('a child has at most two notes a day, listed oldest first', () => {
  expect(evaluationIds('2026-12-28', 'kid1')).toEqual([
    '2026-12-28_kid1',
    '2026-12-28_kid1_2',
  ]);
  const first = note('kid1', 'TEACHER', 'T', 'Sample');
  const second = {
    ...note('kid1', 'ADMIN', 'A', 'Sample', true),
    createdAt: at + 60_000,
  };
  const other = note('kid2', 'TEACHER', 'T', 'Sample');
  const map = new Map([second, other, first].map((e) => [e.id, e]));
  expect(notesOf(map, 'kid1')).toEqual([first, second]);
  const student = { id: 'kid1', name: '小满' };
  const access = { school, today: first.day, actorUid: 'T', isAdmin: false };
  const one = zh(
    <RosterEvaluation {...access} student={student} notes={[first]} />,
  );
  // One compact button with today's count; teachers call it 传信.
  expect(one).toContain('写传信');
  expect(one).toContain('roster-note-count">1/2');
  expect(one).toContain(
    'aria-label="给小满写园丁传信，今天已写 1 条，最多 2 条"',
  );
  const full = zh(
    <RosterEvaluation {...access} student={student} notes={[first, second]} />,
  );
  expect(full).toMatch(/<button[^>]*roster-note-button[^>]*disabled/);
  expect(full).toContain('传信已满</span></button>');
  const adminFull = zh(
    <RosterEvaluation
      {...access}
      isAdmin
      student={student}
      notes={[first, second]}
    />,
  );
  expect(adminFull).toMatch(/<button[^>]*roster-note-button[^>]*disabled/);
  expect(adminFull).toContain(
    '写传信</span><span class="roster-note-count">传信已满</span></button>',
  );
  expect(adminFull).not.toContain('evaluation-count');
  const none = zh(
    <RosterEvaluation {...access} student={student} notes={[]} />,
  );
  expect(none).not.toContain('roster-note-count');
  expect(none).toContain('写传信');
});

test('teachers and families read a note as gardener to seed', () => {
  const teacher = note('kid1', 'TEACHER', 'T', '秀秀');
  const admin = note('kid1', 'ADMIN', 'A', 'Sample');
  expect(zh(<NoteTitle evaluation={teacher} child="小满" fun />)).toBe(
    '<strong>秀秀园丁</strong> → <strong>小满</strong>向日葵的悄悄话',
  );
  expect(zh(<NoteTitle evaluation={teacher} child="小满" fun own />)).toContain(
    '<strong>秀秀园丁（我）</strong>',
  );
  expect(zh(<NoteTitle evaluation={admin} child="小满" fun />)).toContain(
    '<strong>管理员</strong> → <strong>小满</strong>向日葵',
  );
  // English, and the fun={false} fallback, keep “child · author”.
  expect(zh(<NoteTitle evaluation={teacher} child="小满" fun={false} />)).toBe(
    '<strong>小满</strong> · 秀秀老师',
  );
  expect(
    renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <NoteTitle evaluation={teacher} child="Mia" fun />
      </LocaleProvider>,
    ),
  ).toBe('<strong>Mia</strong> · Teacher 秀秀');
});

test('notes are text only, and administrators can edit teacher notes', () => {
  const student = { id: 'kid1', name: '小满' };
  const original = note(student.id, 'TEACHER', 'T', 'Sample');
  const access = {
    school,
    today: original.day,
    actorUid: 'ADMIN',
    isAdmin: true,
  };
  const form = zh(
    <EvaluationForm
      {...access}
      student={student}
      original={original}
      onClose={() => {}}
      onSaved={() => {}}
    />,
  );
  expect(form).not.toContain('星');
  expect(form).toContain('给小满向日葵的悄悄话');
  expect(form).toContain('<textarea');
  const panel = zh(
    <EvaluationPanel
      {...access}
      failed={false}
      students={[student]}
      writable={new Set([student.id])}
      evaluations={new Map([[original.id, original]])}
    />,
  );
  // Folded like the teacher's: the list and filters open under View notes.
  expect(panel).toContain('<h2 id="_R_0_">园丁传信</h2>');
  expect(panel).toContain('写传信');
  expect(panel).toContain('查看传信');
  expect(panel).toContain('aria-expanded="false"');
  for (const hidden of ['<select', '午睡很好', '修改', '删除'])
    expect(panel).not.toContain(hidden);
  expect(panel).not.toContain('★');
});

test('note searches match spaced names, partial names and full-width input', () => {
  const label = noteStudentName({ name: '小 禾', englishName: 'Sample One' });
  expect(matchesName(label, 'sampleone')).toBe(true);
  expect(matchesName(label, '小禾')).toBe(true);
  expect(
    noteStudentName({ name: 'Sample One', englishName: 'Sample One' }),
  ).toBe('Sample One');
  expect(matchesName('小 禾', ' 小禾 ')).toBe(true);
  expect(matchesName('Sample One', 'ＳＡＭｐｌｅｏｎｅ')).toBe(true);
  expect(matchesName('王芳老师', '王 芳')).toBe(true);
  expect(matchesName('王芳老师', '李')).toBe(false);
});

test('administrators filter notes by teacher as well as by student and date', () => {
  const byTeacher = note('kid1', 'TEACHER', 'T1', '王芳');
  const byOther = note('kid2', 'TEACHER', 'T2', '李明');
  const byAdmin = note('kid1', 'ADMIN', 'A', 'Sample', true);
  const items = [byTeacher, byOther, byAdmin];
  const authors = noteAuthors(items);
  expect(authors.map((item) => item.authorUid)).toEqual(['A', 'T2', 'T1']);
  const filtered = (authorUid: string, studentId = '') =>
    filterEvaluations(items, byTeacher.day, {
      day: 'today',
      studentId,
      authorUid,
    });
  expect(filtered('T1')).toEqual([byTeacher]);
  expect(filtered('A', 'kid1')).toEqual([byAdmin]);
  expect(filtered('T2', 'kid1')).toEqual([]);
  expect(filtered('')).toEqual(items);
  const html = zh(
    <NoteFilters
      today={byTeacher.day}
      students={[{ id: 'kid1', name: '小满' }]}
      authors={authors}
      filter={{ day: 'today', studentId: '', authorUid: 'T1' }}
      onChange={() => {}}
    />,
  );
  for (const label of ['全部历史日期', '查看学生', '王芳老师'])
    expect(html).toContain(label);
  expect(html.match(/aria-expanded="false"/g)).toHaveLength(2);
  for (const hidden of [
    '<input',
    '小满',
    '李明老师',
    '搜索学生姓名',
    '搜索老师姓名',
  ])
    expect(html).not.toContain(hidden);
  const folded = zh(
    <NoteFilters
      today={byTeacher.day}
      students={[]}
      authors={authors}
      filter={{ day: 'today', studentId: '' }}
      onChange={() => {}}
    />,
  );
  expect(folded).toContain('查看老师');
  expect(folded).toContain('查看学生');
  expect(folded).not.toContain('type="search"');
  const forStaff = zh(
    <NoteFilters
      today={byTeacher.day}
      students={[]}
      filter={{ day: 'today', studentId: '' }}
      onChange={() => {}}
    />,
  );
  expect(forStaff).toContain('查看学生');
  expect(forStaff).not.toContain('查看老师');
  expect(forStaff).not.toContain('type="search"');
  const family = zh(
    <NoteFilters
      forFamily
      today={byTeacher.day}
      students={[]}
      filter={{ day: 'today', studentId: '' }}
      onChange={() => {}}
    />,
  );
  expect(family).toContain('所有孩子');
  expect(family).not.toContain('查看老师');
});

test('today is the default and past days can be filtered by day and child together', () => {
  const a = note('kid1', 'ADMIN', 'ADMIN', 'Sample');
  const b = { ...a, day: '2026-12-27' };
  const c = { ...b, studentId: 'kid2' };
  const d = { ...a, day: '2026-12-26' };
  const first = { ...a, day: '2026-12-22' };
  const restricted = { ...a, day: '2026-12-21' };
  const history = [first, restricted];
  const past = { day: 'past', studentId: '' };
  expect(filterEvaluations(history, a.day, past)).toEqual([first]);
  expect(
    filterEvaluations(history, a.day, { ...past, day: restricted.day }),
  ).toEqual([]);
  const items = [a, b, c, d, { ...a, day: '2026-10-28' }];
  const filtered = (day: string, studentId = '') =>
    filterEvaluations(items, a.day, { day, studentId });
  expect(filtered('today')).toEqual([a]);
  expect(filtered('past', 'kid1')).toEqual([b, d]);
  expect(filtered(b.day)).toEqual([b, c]);
  expect(filtered(b.day, 'kid2')).toEqual([c]);
});
