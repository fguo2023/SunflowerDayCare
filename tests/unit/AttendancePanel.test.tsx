import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { AttendancePanel } from '../../src/features/attendance/AttendancePanel';
import { createFamilyChild } from '../../src/features/pickup/PickupDemo';
import { TeacherAttendance } from '../../src/features/attendance/TeacherAttendance';
import {
  leavesForDay,
  upcomingLeaves,
  type StudentLeave,
} from '../../src/features/attendance/studentLeaves';
import {
  pendingWithinDays,
  TeacherLeaveToday,
  TeacherLeaveUpcoming,
} from '../../src/features/attendance/TeacherLeaveToday';

const leave = (
  studentId: string,
  startDate: string,
  endDate: string,
  reason: string,
  createdAt?: number,
): StudentLeave => ({
  id: `leave-${studentId}`,
  studentId,
  startDate,
  endDate,
  reason,
  createdBy: 'admin',
  ...(createdAt !== undefined && { createdAt }),
});

test('students on leave have their own filter and show dates, reason and recorded time', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendancePanel
        roster={[
          { id: 'sample-a', name: 'Sample A', classroom: '' },
          { id: 'sample-b', name: 'Sample B', classroom: '' },
          { id: 'sample-c', name: 'Sample C', classroom: '' },
        ]}
        records={{}}
        today="2026-12-24"
        onClockIn={() => undefined}
        onClockOut={() => undefined}
        leaves={
          new Map([
            [
              'sample-a',
              leave(
                'sample-a',
                '2026-12-23',
                '2026-12-26',
                '家庭旅行',
                Date.parse('2026-12-20T23:15:00Z'),
              ),
            ],
            ['sample-b', leave('sample-b', '2026-12-24', '2026-12-24', '')],
          ])
        }
      />
    </LocaleProvider>,
  );
  expect(markup).toContain(
    '<button type="button" data-status="onLeave" aria-pressed="false">请假 <strong>2</strong></button>',
  );
  expect(markup).toContain(
    '<button type="button" data-status="awaiting" aria-pressed="false">等入园 <strong>1</strong></button>',
  );
  expect(markup).toContain(
    '<button type="button" data-status="checkedIn" aria-pressed="false" disabled="">已入园 <strong>0</strong></button>',
  );
  expect(markup).toContain('请假 12月23日 – 12月26日');
  expect(markup).toContain('原因：家庭旅行');
  // Recorded at 3:15 PM in Los Angeles on Dec 20.
  expect(markup).toMatch(/登记于 12月20日 3:15\s?PM PST/);
  expect(markup).toContain('请假 12月24日');
  expect(markup).toContain('未填写原因');
  expect(markup.match(/data-status="onLeave"/g)).toHaveLength(3);
});

const today = '2026-12-24';
const roster = ['away', 'done', 'waiting', 'here', 'early'].map((id) => ({
  id,
  name: id,
  classroom: '',
}));
const attendance = {
  roster,
  records: {
    done: { clockInAt: 1, clockOut: { at: 2, method: 'manual' as const } },
    here: { clockInAt: 3 },
    early: { clockInAt: 4 },
  },
  leaves: new Map([
    ['away', leave('away', today, today, '')],
    ['early', leave('early', today, today, '')],
  ]),
  onClockIn: () => undefined,
  onClockOut: () => undefined,
};

test('archived attendance shows the final roster without individual or batch clock actions', () => {
  const props = { ...attendance, locked: true, onClockInAll: async () => {} };
  const output = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendancePanel {...props} today={today} />
      <TeacherAttendance
        {...props}
        arrivals={[]}
        upcoming={[]}
        absenceWindow={{ onLeave: new Set<string>() }}
      />
    </LocaleProvider>,
  );
  expect(output).toContain('done');
  expect(output).toContain('here');
  expect(output).not.toContain('签到剩余学员');
  expect(output).not.toContain('全部签到（');
  expect(output).not.toMatch(/aria-label="(签到|签退|补签到)/);
  expect(output).not.toContain('确认接领并签退');
  expect(output).not.toContain('再次签到');
});

test('admin lists checked-in and waiting students above leave, with repeat check-in last', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendancePanel {...attendance} today={today} />
    </LocaleProvider>,
  );
  expect(
    Array.from(markup.matchAll(/<h3>([^<]+)<\/h3>/g), (m) => m[1]),
  ).toEqual(['here', 'early', 'waiting', 'away', 'done']);
  expect(markup).toContain('Checked in <strong>2</strong>');
  expect(markup).toContain('On leave <strong>1</strong>');
});

test('teacher roster leaves out students on leave unless they were checked in, and never checks them in again', () => {
  const leaves = new Map([
    ...attendance.leaves,
    ['done', leave('done', today, today, '')],
  ]);
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <TeacherAttendance
        {...attendance}
        arrivals={[
          {
            child: createFamilyChild('away', {
              firstName: 'Away',
              lastName: '',
              classroom: '',
            }),
            arrivedAt: new Date(),
            status: 'arrived',
          },
        ]}
        upcoming={[]}
        absenceWindow={{ onLeave: new Set(leaves.keys()) }}
      />
    </LocaleProvider>,
  );
  // early (checked in) stays to be clocked out; done (picked up) stays
  // without a new check-in; away and the arrival are left out.
  expect(
    Array.from(
      markup.matchAll(/class="teacher-student" data-status="([^"]+)"/g),
      (m) => m[1],
    ).sort(),
  ).toEqual(['checkedIn', 'checkedIn', 'notArrived', 'pickedUp']);
  expect(markup).toContain('>early<');
  expect(markup).not.toMatch(/>away<|>Away</);
  expect(markup).not.toContain('Clock in again');
  expect(markup).toContain('On leave: no check-in until the leave is deleted');
});

test('admin offers no repeat check-in while a picked-up student is on leave', () => {
  const render = (onLeave: boolean) =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <AttendancePanel
          {...attendance}
          leaves={
            onLeave
              ? new Map([['done', leave('done', today, today, '')]])
              : new Map()
          }
          today={today}
        />
      </LocaleProvider>,
    );
  expect(render(false)).toContain('再次签到');
  expect(render(true)).not.toContain('再次签到 done');
  expect(render(true)).toContain('请假中：删除请假后才能再次签到。');
});

test('default teacher view offers the remaining check-ins, including make-ups but excluding leave and off-roster arrivals', () => {
  const child = (id: string) =>
    createFamilyChild(id, { firstName: id, lastName: '', classroom: '' });
  const render = (complete: boolean) =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <TeacherAttendance
          {...attendance}
          roster={[...roster, child('makeup')]}
          records={
            complete
              ? {
                  ...attendance.records,
                  waiting: { clockInAt: 1 },
                  makeup: { clockInAt: 2 },
                }
              : attendance.records
          }
          arrivals={['makeup', 'away', 'visitor'].map((id) => ({
            child: child(id),
            arrivedAt: new Date(0),
            status: 'arrived' as const,
          }))}
          upcoming={[]}
          absenceWindow={{ onLeave: new Set(attendance.leaves.keys()) }}
          onClockInAll={async () => undefined}
        />
      </LocaleProvider>,
    );
  const open = render(false);
  expect(open).toContain('签到剩余学员（2）');
  expect(open).toContain('待补签到 <strong>1</strong>');
  expect(open).not.toContain('全部签到（');
  expect(render(true)).not.toContain('签到剩余学员');
});

test('only the administrator can edit leave from attendance', () => {
  const props = {
    roster: [
      { id: 'away', name: 'Away', classroom: '' },
      { id: 'waiting', name: 'Waiting', classroom: '' },
    ],
    records: {},
    leaves: new Map([['away', leave('away', today, today, '生病')]]),
    onClockIn: () => undefined,
    onClockOut: () => undefined,
  };
  const admin = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendancePanel
        {...props}
        today={today}
        onReturnFromLeave={async () => undefined}
        onSaveLeaveReason={async () => undefined}
      />
    </LocaleProvider>,
  );
  // Leave is listed last, after the student waiting to check in.
  const waitingRow = admin.slice(
    admin.indexOf('<h3>Waiting'),
    admin.indexOf('<h3>Away'),
  );
  const awayRow = admin.slice(admin.indexOf('<h3>Away'));
  expect(awayRow).toContain('原因：生病');
  expect(awayRow).toContain('修改原因');
  expect(awayRow).toContain('提前返园');
  expect(awayRow).not.toContain('签到</button>');
  expect(waitingRow).toContain('签到');
  const teacher = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TeacherAttendance
        {...props}
        arrivals={[]}
        upcoming={[]}
        absenceWindow={{ onLeave: new Set(['away']) }}
      />
    </LocaleProvider>,
  );
  expect(teacher).toContain('Waiting');
  expect(teacher).not.toMatch(
    /Away|生病|修改原因|提前返园|data-status="onLeave"/,
  );
});

test('opening attendance for clock-out shows only students still checked in, including early returns', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendancePanel
        {...attendance}
        today={today}
        initialFilter="checkedIn"
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('data-status="checkedIn" aria-pressed="true"');
  expect(
    Array.from(markup.matchAll(/<h3>([^<]+)<\/h3>/g), (m) => m[1]),
  ).toEqual(['here', 'early']);
});

test('teacher leave lists current students once for the school day, with read-only details', () => {
  const day = '2026-12-31';
  const students = [
    'sample-a',
    'sample-b',
    'sample-c',
    'sample-d',
    'sample-e',
  ].map((id) => ({ id, name: id, active: id !== 'sample-e' }));
  const render = (records: StudentLeave[]) =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <TeacherLeaveToday
          day={day}
          students={students}
          leaves={leavesForDay(records, day)}
        />
      </LocaleProvider>,
    );
  const otherDays = [
    leave('sample-c', '2026-12-29', '2026-12-30', 'past'),
    leave('sample-d', '2027-01-01', '2027-01-06', 'future'),
    leave('sample-e', day, day, 'inactive'),
  ];
  const markup = render([
    ...otherDays,
    leave(
      'sample-a',
      '2026-12-30',
      day,
      'synthetic reason',
      Date.parse('2026-12-30T18:00:00Z'),
    ),
    leave('sample-b', day, '2027-01-03', ''),
    leave('sample-b', day, day, 'overlap'),
  ]);
  expect(markup).toContain('今日葵籽请假');
  expect(markup).toContain('teacher-leave-count">2</span>');
  expect(markup).not.toContain('未请假');
  expect(render(otherDays)).not.toContain('sample-');
  expect(markup).toContain('sample-a');
  expect(markup).toContain('sample-b');
  expect(markup.match(/<li /g)).toHaveLength(2);
  expect(markup).toContain('全部展开');
  expect(markup.match(/aria-expanded="false"/g)).toHaveLength(2);
  // One line each: the name and the leave days.
  expect(markup.match(/teacher-upcoming-dates/g)).toHaveLength(2);
  expect(markup).toContain('12月30日 – 12月31日');
  expect(markup).not.toMatch(
    /sample-[cde]|overlap|synthetic reason|未填写原因|登记于|<form|<textarea|<select|<input|<details|修改原因|提前返园/,
  );
  expect(
    leavesForDay(
      [
        leave('sample-b', day, '2027-01-03', ''),
        leave('sample-b', day, day, 'overlap'),
      ],
      day,
    ).get('sample-b')?.endDate,
  ).toBe('2027-01-03');
  expect(render(otherDays)).not.toContain('全部展开');
  expect(render(otherDays)).toContain('今天没有学员请假');
});

test('administrators see who checked a child in and out; others and old records do not', () => {
  const records = {
    'sample-a': {
      clockInAt: Date.parse('2026-12-24T16:00:00Z'),
      clockOut: {
        at: Date.parse('2026-12-25T00:30:00Z'),
        method: 'manual' as const,
        byName: 'Sample Teacher',
        byUid: 'teacher-uid',
      },
      clockInBy: { uid: 'admin-uid', name: 'Sample Admin' },
    },
    'sample-b': {
      clockInAt: Date.parse('2026-12-24T16:00:00Z'),
      clockInBy: { uid: 'teacher-uid', name: 'Sample Teacher' },
      clockOut: {
        at: Date.parse('2026-12-25T00:40:00Z'),
        method: 'manual' as const,
      },
    },
  };
  const render = (showClockOutStaff: boolean) =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <AttendancePanel
          roster={[
            { id: 'sample-a', name: 'Sample A', classroom: '' },
            { id: 'sample-b', name: 'Sample B', classroom: '' },
          ]}
          records={records}
          today="2026-12-24"
          onClockIn={() => undefined}
          onClockOut={() => undefined}
          showClockOutStaff={showClockOutStaff}
          adminUid="admin-uid"
        />
      </LocaleProvider>,
    );
  const admin = render(true);
  expect(admin.match(/签退人：/g)).toHaveLength(1);
  expect(admin).toContain('签退人：Sample Teacher');
  // The administrator's own check-in reads 管理员, not their name.
  expect(admin).toContain('签到人：管理员');
  expect(admin).not.toContain('Sample Admin');
  expect(admin).toContain('签到人：Sample Teacher');
  expect(render(false)).not.toContain('签退人');
  expect(render(false)).not.toContain('签到人');
});

test('the leave filter is hidden when no student on the list is on leave', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendancePanel
        roster={[{ id: 'sample-a', name: 'Sample A', classroom: '' }]}
        records={{}}
        today="2026-12-24"
        onClockIn={() => undefined}
        onClockOut={() => undefined}
        leaves={new Map()}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('等入园');
  expect(markup).not.toContain('data-status="onLeave"');
});

test('both rosters offer notes only after check-in, including after clock-out', () => {
  const action = ({ id }: { id: string }) => <span>{'note-' + id}</span>;
  const panels = [
    <AttendancePanel {...attendance} today={today} evaluationAction={action} />,
    <TeacherAttendance
      {...attendance}
      arrivals={[]}
      upcoming={[]}
      evaluationAction={action}
    />,
  ];
  for (const panel of panels) {
    const html = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">{panel}</LocaleProvider>,
    );
    expect(html).toContain('note-here');
    expect(html).toContain('note-done');
    // Not checked in, or on leave: no note (owner, 2026-12-28).
    expect(html).not.toContain('note-waiting');
    expect(html).not.toContain('note-away');
  }
});

test('the teacher list puts ready and note side by side under the name, as for administrators', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TeacherAttendance
        {...attendance}
        arrivals={[]}
        upcoming={[]}
        onToggleReady={async () => {}}
        evaluationAction={({ id }) => (
          <div className="roster-evaluation">
            <button type="button">{'note-' + id}</button>
          </div>
        )}
      />
    </LocaleProvider>,
  );
  const rows = markup.split('<li').slice(1);
  const here = rows.find((row) => row.includes('note-here'))!;
  // One group holding both buttons, after the name.
  const tools = here.slice(here.indexOf('teacher-student-tools'));
  expect(here.indexOf('teacher-student-tools')).toBeGreaterThan(
    here.indexOf('teacher-student-action'),
  );
  expect(tools).toContain('标记');
  expect(tools).toContain('note-here');
  expect(here).not.toContain('teacher-student-extra');
  // A child not checked in has neither.
  const waiting = rows.find((row) => row.includes('waiting'))!;
  expect(waiting).not.toContain('teacher-student-tools');
});

test('the administrator has ready, clock-out with confirmation and a note in the same action group', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendancePanel
        {...attendance}
        today={today}
        onToggleReady={async () => {}}
        evaluationAction={(child) => (
          <button type="button">{'note-' + child.id}</button>
        )}
      />
    </LocaleProvider>,
  );
  const group = markup.split('class="attendance-actions"')[1].split('</li>')[0];
  expect(group).toMatch(
    /pickup-ready[^]*?aria-haspopup="dialog"[^]*?note-here<\/button><\/div>/,
  );
});

test('teachers see leave starting in the next 7 days under today’s, earliest first', () => {
  const day = '2026-12-31';
  const records = [
    leave('sample-a', day, '2027-01-02', 'running'),
    leave('sample-b', '2027-01-07', '2027-01-09', 'last day in'),
    leave('sample-c', '2027-01-08', '2027-01-08', 'too late'),
    leave('sample-d', '2027-01-01', '2027-01-01', 'tomorrow'),
    leave('sample-e', '2027-01-03', '2027-01-03', 'inactive'),
  ];
  const upcoming = upcomingLeaves(records, day);
  expect(upcoming.map(({ studentId }) => studentId)).toEqual([
    'sample-d',
    'sample-e',
    'sample-b',
  ]);
  const students = [
    'sample-a',
    'sample-b',
    'sample-c',
    'sample-d',
    'sample-e',
  ].map((id) => ({ id, name: id, active: id !== 'sample-e' }));
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TeacherLeaveUpcoming
        pending={[]}
        day={day}
        students={students}
        leaves={upcoming}
        defaultOpen
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('未来 7 天请假');
  expect(markup.match(/<li /g)).toHaveLength(2);
  expect(markup.indexOf('sample-d')).toBeLessThan(markup.indexOf('sample-b'));
  // Reasons stay folded; inactive students and later leave are left out.
  expect(markup).not.toMatch(/sample-[ace]|tomorrow|last day in/);
  expect(
    renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <TeacherLeaveUpcoming
          pending={[]}
          day={day}
          students={students}
          leaves={[]}
          defaultOpen
        />
      </LocaleProvider>,
    ),
  ).toContain('未来 7 天没有学员请假。');
});

test('teachers also see pending requests in the 7-day window, marked and read only', () => {
  const day = '2026-12-31';
  const request = (
    id: string,
    studentId: string,
    startDate: string,
    endDate: string,
    status: 'pending' | 'approved' = 'pending',
  ) => ({
    id,
    studentId,
    startDate,
    endDate,
    reason: 'synthetic',
    parentUid: 'parent',
    status,
  });
  const requests = [
    request('r1', 'sample-a', '2026-12-30', day),
    request('r2', 'sample-b', '2027-01-07', '2027-01-08'),
    request('r3', 'sample-c', '2027-01-08', '2027-01-08'),
    request('r4', 'sample-d', '2026-12-29', '2026-12-30'),
    request('r5', 'sample-a', '2027-01-02', '2027-01-02', 'approved'),
  ];
  const shown = pendingWithinDays(requests, day);
  expect(shown.map(({ id }) => id)).toEqual(['r1', 'r2']);
  const students = ['sample-a', 'sample-b'].map((id) => ({
    id,
    name: id,
    active: true,
  }));
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TeacherLeaveUpcoming
        day={day}
        students={students}
        leaves={[
          leave('sample-b', '2027-01-03', '2027-01-03', 'private reason'),
        ]}
        pending={shown}
        defaultOpen
      />
    </LocaleProvider>,
  );
  expect(markup.match(/<li /g)).toHaveLength(3);
  expect(markup.match(/teacher-upcoming-pending/g)).toHaveLength(2);
  expect(markup).toContain('已登记 1 条 · 待审批 2 条');
  expect(markup).toContain('dateTime="2027-01-03"');
  expect(markup).toContain('dateTime="2026-12-31">今天');
  expect(markup).not.toContain('dateTime="2026-12-30"');
  expect(markup).not.toMatch(
    /synthetic|private reason|同意|拒绝|<form|<textarea/,
  );
});

test('leave with a common start date shares one heading and keeps both names', () => {
  const day = '2026-12-31';
  const students = ['sample-a', 'sample-b'].map((id) => ({
    id,
    name: id,
    active: true,
  }));
  const render = (pending: 'failed' | undefined | []) =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <TeacherLeaveUpcoming
          day={day}
          students={students}
          leaves={[
            leave('sample-a', '2027-01-02', '2027-01-03', ''),
            leave('sample-b', '2027-01-02', '2027-01-02', ''),
          ]}
          pending={pending}
          defaultOpen
        />
      </LocaleProvider>,
    );
  const markup = render([]);
  expect(markup.match(/<time /g)).toHaveLength(1);
  expect(markup).toContain('sample-a');
  expect(markup).toContain('sample-b');
  expect(render(undefined)).toContain('role="status"');
  const partial = render('failed');
  expect(partial).toContain('role="alert"');
  expect(partial).toContain('sample-b');
  expect(partial).not.toContain('teacher-week-summary');
});

test('the 7-day list starts folded, showing only how many there are', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TeacherLeaveUpcoming
        pending={[]}
        day="2026-12-31"
        students={[{ id: 'sample-a', name: 'sample-a', active: true }]}
        leaves={[leave('sample-a', '2027-01-02', '2027-01-04', 'synthetic')]}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('未来 7 天请假');
  expect(markup).toContain('展开（1）');
  expect(markup).toContain('aria-expanded="false"');
  expect(markup).not.toMatch(/<li |sample-a|synthetic/);
});
