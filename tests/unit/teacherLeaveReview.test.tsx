import { renderToStaticMarkup } from 'react-dom/server';
import { initializeApp } from 'firebase/app';
import { doc, getFirestore } from 'firebase/firestore';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { TeacherLeaveRecords } from '../../src/features/attendance/AdminLeaveRequests';

const school = doc(
  getFirestore(
    initializeApp({ projectId: 'demo-teacher-leave-unit' }, 'teacher-leave'),
  ),
  'schools',
  'school-unit',
);

test('teachers get only the folded Leave records section, without a separate Waiting block', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TeacherLeaveRecords
        school={school}
        today="2026-12-31"
        students={[{ id: 'sample-a', name: 'sample-a' }]}
        studentName={(id: string) => id}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('请假记录');
  // Folded until opened; pending requests live in the 7-day list instead.
  expect(markup).toContain('aria-expanded="false"');
  expect(markup).not.toMatch(/待审批|请假消息|筛选/);
  expect(markup).not.toMatch(/<button[^>]*>[^<]*(同意|删除|修改|返园)/);
});
