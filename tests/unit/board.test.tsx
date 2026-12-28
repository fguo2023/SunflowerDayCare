import { renderToStaticMarkup } from 'react-dom/server';
import { doc, getFirestore } from 'firebase/firestore';
import { initializeApp } from 'firebase/app';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  AnnouncementItems,
  AnnouncementManager,
  BoardUnread,
  EvaluationPanel,
} from '../../src/features/board/BoardViews';
import {
  boardCutoff,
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

test('the board keeps today and the four days before', () => {
  expect(recentBoardDays('2026-12-28')).toEqual([
    '2026-12-28',
    '2026-12-27',
    '2026-12-26',
    '2026-12-25',
    '2026-12-24',
  ]);
  expect(boardCutoff('2026-03-02')).toBe('2026-02-26');
});

test('announcements hold up to 600 characters, reports up to 200', () => {
  expect(validAnnouncement('好'.repeat(600))).toBe(true);
  expect(validAnnouncement('好'.repeat(601))).toBe(false);
  expect(validAnnouncement('  ')).toBe(false);
  expect(validEvaluation('好'.repeat(200))).toBe(true);
  expect(validEvaluation('好'.repeat(201))).toBe(false);
});

test('announcements show newest first with today, edits and the new tag', () => {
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
  expect(html.indexOf('明天是睡衣日')).toBeLessThan(html.indexOf('周五放学早'));
  expect(html).toContain('今天');
  expect(html).toContain('已修改');
  expect(html.match(/board-new/g)).toHaveLength(1);
  expect(
    zh(<AnnouncementItems today="2026-12-28" announcements={[]} />),
  ).toContain('最近 5 天没有公告');
});

test('the red count reads N unread and hides at zero', () => {
  expect(zh(<BoardUnread count={2} />)).toContain('2 条未读');
  expect(zh(<BoardUnread count={0} />)).toBe('');
});

test('the administrator’s board has a 600-character field and change and delete', () => {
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
  expect(html).toContain('maxLength="600"');
  expect(html).toContain('0/600');
  expect(html).toContain('发布');
  expect(html).toContain('修改');
  expect(html).toContain('删除');
  expect(html).toContain('不发送通知');
});

test('reports list the children checked in, written or not', () => {
  const html = zh(
    <EvaluationPanel
      school={school}
      today="2026-12-28"
      actorUid="TEACHER"
      failed={false}
      students={[
        { id: 'kid1', name: '小满' },
        { id: 'kid2', name: '阿宝' },
      ]}
      evaluations={
        new Map([
          [
            'kid1',
            {
              studentId: 'kid1',
              day: '2026-12-28',
              text: '午睡很好',
              updatedAt: at,
            },
          ],
        ])
      }
    />,
  );
  expect(html).toContain('已写 1 / 2 位');
  expect(html).toContain('午睡很好');
  expect(html).toContain('未评价');
  expect(html).toContain('写评价');
  expect(html).toContain('只有该孩子的关联家长能看到');
  expect(
    zh(
      <EvaluationPanel
        school={school}
        today="2026-12-28"
        actorUid="TEACHER"
        failed={false}
        students={[]}
        evaluations={new Map()}
      />,
    ),
  ).toContain('今天还没有已签到的孩子');
});
