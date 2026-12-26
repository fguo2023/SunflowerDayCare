import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { AttendancePanel } from '../../src/features/attendance/AttendancePanel';
import { TeacherAttendance } from '../../src/features/attendance/TeacherAttendance';
import type { StudentLeave } from '../../src/features/attendance/studentLeaves';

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
    '<button type="button" data-status="awaiting" aria-pressed="false">等待签到 <strong>1</strong></button>',
  );
  expect(markup).toContain(
    '<button type="button" data-status="checkedIn" aria-pressed="false" disabled="">已签到 <strong>0</strong></button>',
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

test('teacher keeps pickup priority and lists normal check-ins before leave', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <TeacherAttendance
        {...attendance}
        arrivals={[]}
        upcoming={[]}
        absenceWindow={{ onLeave: new Set(attendance.leaves.keys()) }}
      />
    </LocaleProvider>,
  );
  expect(
    Array.from(
      markup.matchAll(/class="teacher-student" data-status="([^"]+)"/g),
      (m) => m[1],
    ),
  ).toEqual(['checkedIn', 'checkedIn', 'pickedUp', 'notArrived', 'onLeave']);
});

test('staff can end leave early or edit its reason before check-in', () => {
  const props = {
    roster: [
      { id: 'away', name: 'Away', classroom: '' },
      { id: 'waiting', name: 'Waiting', classroom: '' },
    ],
    records: {},
    leaves: new Map([['away', leave('away', today, today, '生病')]]),
    onReturnFromLeave: async () => undefined,
    onClockIn: () => undefined,
    onClockOut: () => undefined,
  };
  const admin = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendancePanel
        {...props}
        today={today}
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
        onSaveLeaveReason={async () => undefined}
      />
    </LocaleProvider>,
  );
  const card = teacher.slice(
    teacher.indexOf('class="teacher-student" data-status="onLeave"'),
  );
  expect(card).toContain('teacher-student-leave');
  expect(card).toContain('修改原因');
  expect(card).toContain('提前返园');
  expect(card).not.toContain('为 Away 签到');
  expect(card.slice(0, card.indexOf('</li>'))).not.toContain('签到');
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
