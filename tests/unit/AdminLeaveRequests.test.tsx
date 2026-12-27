import { doc, getFirestore } from 'firebase/firestore';
import { initializeApp } from 'firebase/app';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  AdminLeaveRequests,
  combineLeaveRecords,
  filterLeaveRequests,
  groupLeaveRequests,
  leaveRequestDays,
  pendingLeaveRequestCount,
  requestMonths,
} from '../../src/features/attendance/AdminLeaveRequests';
import type { LeaveRequest } from '../../src/features/attendance/leaveRequests';

const school = doc(
  getFirestore(initializeApp({ projectId: 'demo-unit' }, 'admin-leave-test')),
  'schools',
  'school-01',
);

const request = (
  id: string,
  status: LeaveRequest['status'],
  extra: Partial<LeaveRequest> = {},
): LeaveRequest => ({
  id,
  studentId: 'sample-a',
  startDate: '2026-12-28',
  endDate: '2026-12-29',
  reason: '',
  parentUid: 'parent-a',
  status,
  ...extra,
});

const render = (requests: LeaveRequest[] | 'failed' | undefined) =>
  renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AdminLeaveRequests
        school={school}
        adminUid="admin"
        today="2026-12-24"
        requests={requests}
        students={[{ id: 'sample-a', name: 'Sample A' }]}
        studentName={(id) => (id === 'sample-a' ? 'Sample A' : id)}
        parentName={(uid) => (uid === 'parent-a' ? 'Parent A' : uid)}
      />
    </LocaleProvider>,
  );

test('waiting requests show at once with the two review sections closed', () => {
  const markup = render([
    request('r1', 'pending', { reason: '家庭旅行' }),
    request('r2', 'approved', { reply: '好的' }),
    request('r3', 'declined'),
  ]);
  expect(markup).toContain(
    '待审批</span><span class="leave-review-count">1</span>',
  );
  expect(markup).toContain('原因：家庭旅行');
  expect(markup).toContain('Sample A · 请假 2 天');
  expect(markup).not.toMatch(/周[一二三四五六日]|星期/);
  expect(markup).toContain('Parent A');
  expect(markup).toContain('回复（选填）');
  expect(markup.match(/>同意</g)).toHaveLength(1);
  expect(markup.match(/>不同意</g)).toHaveLength(1);
  expect(markup).toContain(
    '请假记录</span><span class="leave-review-count">2</span>',
  );
  expect(markup).toContain('查看到期申请');
  expect(
    markup.match(/class="leave-review-toggle" aria-expanded="false"/g),
  ).toHaveLength(2);
  expect(markup).not.toContain('回复：好的');
  expect(markup).not.toContain('data-status="approved"');
  expect(markup).not.toContain('data-status="declined"');
  expect(markup).not.toContain('class="leave-request-filters"');
  expect(markup).not.toContain('全部月份');
  expect(markup).not.toContain('全部学员');
});

test('loading, failure and empty states', () => {
  expect(render(undefined)).toContain('正在读取请假消息');
  expect(render('failed')).toContain('无法读取请假消息');
  const empty = render([]);
  expect(empty).toContain('暂无待审批的请假申请');
  expect(empty).not.toContain('暂无已处理的申请');
  expect(empty).not.toContain('暂无到期申请');
  expect(empty.match(/class="leave-review-count">0</g)).toHaveLength(3);
});

test('the navigation count is only pending requests', () => {
  expect(pendingLeaveRequestCount(undefined)).toBe(0);
  expect(pendingLeaveRequestCount('failed')).toBe(0);
  expect(
    pendingLeaveRequestCount([
      request('a', 'pending'),
      request('b', 'pending'),
      request('c', 'approved'),
    ]),
  ).toBe(2);
});

test('month and student filters narrow the list; a request across months shows in both', () => {
  expect(
    requestMonths({ startDate: '2026-12-30', endDate: '2027-01-02' }),
  ).toEqual(['2026-12', '2027-01']);
  const requests = [
    request('dec', 'pending'),
    request('jan', 'approved', {
      startDate: '2027-01-05',
      endDate: '2027-01-05',
    }),
    request('span', 'pending', {
      studentId: 'sample-b',
      startDate: '2026-12-31',
      endDate: '2027-01-01',
    }),
  ];
  const ids = (month: string, student: string) =>
    filterLeaveRequests(requests, month, student).map(({ id }) => id);
  expect(ids('', '')).toEqual(['dec', 'jan', 'span']);
  expect(ids('2027-01', '')).toEqual(['jan', 'span']);
  expect(ids('2026-12', 'sample-a')).toEqual(['dec']);
  expect(ids('', 'sample-b')).toEqual(['span']);

  expect(render(requests).match(/>同意</g)).toHaveLength(2);
});

test('manual and approved leave share a single row per registration and use corrected months', () => {
  const approved = request('parent', 'approved', { leaveId: 'registered' });
  const recorded = {
    id: 'registered',
    studentId: approved.studentId,
    startDate: '2027-01-31',
    endDate: '2027-02-02',
    reason: 'Updated',
    createdBy: 'admin',
  };
  const manual = { ...recorded, id: 'manual', studentId: 'sample-b' };
  const rows = combineLeaveRecords([approved], [recorded, manual]);
  expect(rows).toHaveLength(2);
  expect(filterLeaveRequests(rows, '2026-12', '')).toHaveLength(0);
  expect(filterLeaveRequests(rows, '2027-01', '')).toHaveLength(2);
  expect(filterLeaveRequests(rows, '2027-02', 'sample-a')).toMatchObject([
    { request: approved, recorded, status: 'approved' },
  ]);
  expect(filterLeaveRequests(rows, '', 'sample-b')).toMatchObject([
    { recorded: manual, status: 'staff' },
  ]);
  expect(leaveRequestDays(rows[0])).toBe(3);
});

test('only pending requests past their inclusive end date move into overdue review', () => {
  const pending = request('past', 'pending', {
    startDate: '2026-11-30',
    endDate: '2026-12-23',
  });
  const lastDay = request('today', 'pending', {
    startDate: '2026-12-22',
    endDate: '2026-12-24',
  });
  const future = request('future', 'pending');
  const approved = { ...pending, id: 'approved', status: 'approved' as const };
  const declined = { ...pending, id: 'declined', status: 'declined' as const };
  const requests = [pending, lastDay, future, approved, declined];
  expect(groupLeaveRequests(requests, '2026-12-24')).toEqual({
    waiting: [lastDay, future],
    overdue: [pending],
    answered: [approved, declined],
  });
  expect(groupLeaveRequests(requests, '2026-12-25').overdue).toEqual([
    pending,
    lastDay,
  ]);
  expect(
    groupLeaveRequests(
      filterLeaveRequests(requests, '2026-11', 'sample-a'),
      '2026-12-24',
    ).overdue,
  ).toEqual([pending]);
  expect(pendingLeaveRequestCount(requests)).toBe(3);
});

test('overdue requests are counted separately and can be found without choosing filters', () => {
  const markup = render([
    request('late', 'pending', {
      startDate: '2026-12-15',
      endDate: '2026-12-16',
    }),
    request('soon', 'pending'),
  ]);
  expect(markup).toContain(
    '待审批</span><span class="leave-review-count">1</span>',
  );
  expect(markup).toContain(
    '查看到期申请</span><span class="leave-review-count">1</span>',
  );
  expect(markup).not.toContain('查找到期申请');
  expect(markup).not.toContain('data-expired="true"');
  expect(markup.match(/>同意</g)).toHaveLength(1);
  expect(markup).not.toContain('永久删除');
});

test('all waiting students and months appear before opening any filters', () => {
  const markup = render([
    request('dec', 'pending', { reason: '本月待审' }),
    request('jan', 'pending', {
      studentId: 'sample-b',
      startDate: '2027-01-04',
      endDate: '2027-01-05',
      reason: '下月待审',
    }),
    request('late', 'pending', {
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      reason: '已到期',
    }),
    request('done', 'approved', { reason: '已审批' }),
  ]);
  expect(markup).toContain('本月待审');
  expect(markup).toContain('下月待审');
  expect(markup).not.toContain('已到期');
  expect(markup).not.toContain('已审批');
  expect(markup.match(/>同意</g)).toHaveLength(2);
  expect(markup).toContain(
    'class="leave-review-filter-button" aria-expanded="false"',
  );
  expect(markup).not.toContain('<select');
});

test('a request line counts its calendar days, first and last included', () => {
  expect(
    leaveRequestDays({ startDate: '2026-12-28', endDate: '2026-12-28' }),
  ).toBe(1);
  expect(
    leaveRequestDays({ startDate: '2026-12-29', endDate: '2027-01-02' }),
  ).toBe(5);
});
