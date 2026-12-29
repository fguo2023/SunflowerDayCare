import { initializeApp } from 'firebase/app';
import { doc, getFirestore } from 'firebase/firestore';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import type { LeaveRequest } from '../../src/features/attendance/leaveRequests';
import {
  leaveDates,
  ParentLeaveRequestItem,
} from '../../src/features/pickup/ParentLeaveRequests';
import { ParentBoard } from '../../src/features/board/BoardViews';

const school = doc(
  getFirestore(initializeApp({ projectId: 'demo-unit' }, 'parent-leave-item')),
  'schools',
  'school-01',
);
const base: LeaveRequest = {
  id: 'request-1',
  studentId: 'sample-a',
  startDate: '2027-01-11',
  endDate: '2027-01-12',
  reason: '示例：家里有事',
  parentUid: 'parent',
  status: 'pending',
};
const render = (request: LeaveRequest, withdrawn = false) =>
  renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ParentLeaveRequestItem
        school={school}
        request={request}
        childName="Sample A"
        withdrawn={withdrawn}
      />
    </LocaleProvider>,
  );

test('compact dates omit the weekday in both languages for leave requests and withdrawal', () => {
  const range = { startDate: '2026-12-24', endDate: '2026-12-26' };
  expect(leaveDates('zh-CN', range)).toBe('12月24日 – 12月26日');
  expect(leaveDates('en', range)).toBe('Dec 24 – Dec 26');
  expect(leaveDates('zh-CN', { ...range, endDate: range.startDate })).toBe(
    '12月24日',
  );
});

test('a pending request can have its reason edited or be withdrawn', () => {
  const markup = render(base);
  expect(markup).toContain('等待园所审批');
  expect(markup).toContain('原因：示例：家里有事');
  expect(markup).toContain('修改原因');
  expect(markup).toContain('撤回');
});

test('answered requests show the reply and offer no changes', () => {
  const markup = render({ ...base, status: 'approved', reply: '好的' });
  expect(markup).toContain('已同意');
  expect(markup).toContain('园所回复：好的');
  expect(markup).not.toContain('修改原因');
  expect(markup).not.toContain('撤回');
});

test('a request withdrawn in this visit is marked and cannot be changed', () => {
  const markup = render(base, true);
  expect(markup).toContain('已撤回');
  expect(markup).toContain('刷新页面后不再显示');
  expect(markup).not.toContain('修改原因');
  expect(markup).toContain('data-status="withdrawn"');
});

test('the family headings start folded and keep the note filters and leave form in separate panels', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ParentBoard
        school={school}
        uid="parent"
        notifyOn={false}
        today="2026-12-28"
        familyChildren={[{ id: 'sample-a', name: 'Sample A' }]}
      />
    </LocaleProvider>,
  );
  // The section control folds the strip and all three content panels.
  expect(markup.match(/aria-controls="[^"]*-panel-\d"/g)).toHaveLength(3);
  expect(markup).toContain('parent-board-fold');
  expect(markup).toContain('data-folded="false"');
  expect(markup.match(/class="board-info-toggle"/g)).toHaveLength(3);
  expect(markup).not.toContain('family-help-bubble');
  expect(markup).not.toContain('role="tab"');
  expect(markup).toMatch(/aria-expanded="true"[^>]*-sections/);
  expect(
    markup.match(/aria-expanded="false"[^>]*aria-controls="[^"]*-panel-/g),
  ).toHaveLength(3);
  expect(markup).toMatch(/aria-expanded="false"[^>]*aria-label="向阳播报"/);
  expect(markup).toContain('园丁传信');
  expect(markup).toContain('葵籽请假');
  const panels = markup.split('role="region"').slice(1);
  expect(panels).toHaveLength(3);
  for (const panel of panels) expect(panel.split('>')[0]).toContain('hidden');
  // The announcement window sits behind an info icon, folded.
  expect(panels[0]).toContain('aria-label="公告可查看多久"');
  expect(panels[0]).not.toContain('可查看含今天在内的最近 7 天公告');
  expect(panels[1]).toContain('所有孩子');
  expect(panels[1]).not.toContain('全部学生');
  expect(panels[2]).toContain('发送申请');
  expect(panels[2]).toContain('我的请假申请');
});
