import { doc, getFirestore } from 'firebase/firestore';
import { initializeApp } from 'firebase/app';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  AdminLeaveRequests,
  pendingLeaveRequestCount,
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
        studentName={(id) => (id === 'sample-a' ? 'Sample A' : id)}
        parentName={(uid) => (uid === 'parent-a' ? 'Parent A' : uid)}
      />
    </LocaleProvider>,
  );

test('pending requests offer approve and decline with a reply; answered ones show the reply', () => {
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
  expect(markup).toContain('回复：好的');
  expect(markup).toContain('data-status="approved"');
  expect(markup).toContain('data-status="declined"');
  expect(markup).toContain('查找到期申请');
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
