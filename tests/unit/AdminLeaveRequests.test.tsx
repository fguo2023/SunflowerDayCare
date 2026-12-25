import { doc, getFirestore } from 'firebase/firestore';
import { initializeApp } from 'firebase/app';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  AdminLeaveRequests,
  filterLeaveRequests,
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

test('waiting requests show at once; answered and expired ones wait for a filter', () => {
  const markup = render([
    request('r1', 'pending', { reason: '家庭旅行' }),
    request('r2', 'approved', { reply: '好的' }),
    request('r3', 'declined'),
  ]);
  expect(markup).toContain('待审批（1）');
  expect(markup).toContain('原因：家庭旅行');
  expect(markup).toContain('Parent A');
  expect(markup).toContain('回复（选填）');
  expect(markup.match(/>同意</g)).toHaveLength(1);
  expect(markup.match(/>不同意</g)).toHaveLength(1);
  // Answered requests are counted but not listed until a filter is chosen.
  expect(markup).toContain('已处理（2）');
  expect(markup).toContain('选择月份或学员后显示');
  expect(markup).not.toContain('回复：好的');
  expect(markup).not.toContain('data-status="approved"');
  expect(markup).not.toContain('data-status="declined"');
  // One filter bar for all three lists; no extra button to find expired ones.
  expect(markup.match(/class="leave-request-filters"/g)).toHaveLength(1);
  expect(markup).toContain('到期请假申请');
  expect(markup).not.toContain('查找到期申请');
});

test('loading, failure and empty states', () => {
  expect(render(undefined)).toContain('正在读取请假消息');
  expect(render('failed')).toContain('无法读取请假消息');
  const empty = render([]);
  expect(empty).toContain('暂无待审批的请假申请');
  expect(empty).toContain('暂无已处理的申请');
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

  const markup = render(requests);
  expect(markup).toContain('全部月份');
  expect(markup).toContain('<option value="2027-01">2027-01</option>');
  expect(markup).toContain('<option value="2026-12">2026-12</option>');
  expect(markup).toContain('全部学员');
  expect(markup).toContain('已处理（1）');
});

test('a pending request past its last day is marked overdue and can still be answered', () => {
  const markup = render([
    request('late', 'pending', {
      startDate: '2026-12-15',
      endDate: '2026-12-16',
    }),
    request('soon', 'pending'),
  ]);
  expect(markup.match(/已过期</g)).toHaveLength(1);
  // The explanation is said once, above the list.
  expect(markup.match(/请假日期已过/g)).toHaveLength(1);
  expect(markup).toContain('data-expired="true"');
  expect(markup.match(/>同意</g)).toHaveLength(2);
});
