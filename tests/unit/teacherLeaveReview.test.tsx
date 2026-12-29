import { renderToStaticMarkup } from 'react-dom/server';
import { initializeApp } from 'firebase/app';
import { doc, getFirestore } from 'firebase/firestore';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { TeacherLeaveReview } from '../../src/features/attendance/AdminLeaveRequests';

const school = doc(
  getFirestore(
    initializeApp({ projectId: 'demo-teacher-leave-unit' }, 'teacher-leave'),
  ),
  'schools',
  'school-unit',
);

test('teachers get the administrator’s Waiting and Leave records sections, read only', () => {
  const request = (id: string, studentId: string, startDate: string) => ({
    id,
    studentId,
    startDate,
    endDate: startDate,
    reason: 'synthetic reason',
    parentUid: 'parent-uid',
    status: 'pending' as const,
  });
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TeacherLeaveReview
        school={school}
        today="2026-12-31"
        pending={[
          request('r2', 'sample-b', '2027-01-05'),
          request('r1', 'sample-a', '2027-01-02'),
        ]}
        students={[
          { id: 'sample-a', name: 'sample-a' },
          { id: 'sample-b', name: 'sample-b' },
        ]}
        studentName={(id) => id}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('请假消息');
  expect(markup).toContain('待审批');
  expect(markup).toContain('请假记录');
  expect(markup).toContain('仅供查看');
  // Earliest first, one fold per request.
  expect(markup.indexOf('sample-a')).toBeLessThan(markup.indexOf('sample-b'));
  expect(markup.match(/<details class="leave-request-fold"/g)).toHaveLength(2);
  // No decision or edit controls, and not the parent's account id.
  expect(markup).not.toMatch(/<button[^>]*>[^<]*(同意|删除|修改|返园)/);
  expect(markup).not.toMatch(/<textarea|parent-uid/);
});
