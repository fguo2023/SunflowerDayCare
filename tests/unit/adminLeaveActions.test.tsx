import { initializeApp } from 'firebase/app';
import { doc, getFirestore } from 'firebase/firestore';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { AttendancePanel } from '../../src/features/attendance/AttendancePanel';
import { AdminLeaveActions } from '../../src/features/attendance/StudentLeavePanel';
import type { StudentLeave } from '../../src/features/attendance/studentLeaves';

const school = doc(
  getFirestore(
    initializeApp({ projectId: 'demo-unit' }, 'admin-leave-actions'),
  ),
  'schools',
  'school-01',
);
const today = '2026-12-25';
const leave: StudentLeave = {
  id: 'leave-away',
  studentId: 'away',
  startDate: today,
  endDate: today,
  reason: '生病',
  createdBy: 'admin',
};

test('the administrator can correct the reason or delete a leave', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AdminLeaveActions
        school={school}
        actorUid="admin"
        leave={leave}
        studentName="Away"
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('修改原因');
  expect(markup).toContain('删除 Away 2026-12-25 的请假');
  // Where the reason has its own Edit button, only Delete is added.
  const deleteOnly = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AdminLeaveActions
        school={school}
        actorUid="admin"
        leave={leave}
        studentName="Away"
        editReason={false}
      />
    </LocaleProvider>,
  );
  expect(deleteOnly).not.toContain('修改原因');
  expect(deleteOnly).toContain('删除 Away 2026-12-25 的请假');
});

test('the admin attendance roster offers Delete leave on the leave row only', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendancePanel
        roster={[
          { id: 'away', name: 'Away', classroom: '' },
          { id: 'waiting', name: 'Waiting', classroom: '' },
        ]}
        records={{}}
        leaves={new Map([['away', leave]])}
        today={today}
        onClockIn={() => undefined}
        onClockOut={() => undefined}
        onSaveLeaveReason={async () => undefined}
        leaveActions={(entry, name) => (
          <AdminLeaveActions
            school={school}
            actorUid="admin"
            leave={entry}
            studentName={name}
            editReason={false}
          />
        )}
      />
    </LocaleProvider>,
  );
  const waitingRow = markup.slice(
    markup.indexOf('<h3>Waiting'),
    markup.indexOf('<h3>Away'),
  );
  const awayRow = markup.slice(markup.indexOf('<h3>Away'));
  // Edit reason and Delete share one row of small buttons.
  const actions = awayRow.slice(awayRow.indexOf('class="leave-actions"'));
  expect(actions).toContain('修改原因');
  expect(actions).toContain('删除 Away 2026-12-25 的请假');
  expect(actions.match(/class="leave-action-button/g)?.length).toBe(2);
  expect(waitingRow).not.toContain('的请假');
});
