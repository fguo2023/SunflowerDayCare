import { renderToStaticMarkup } from 'react-dom/server';
import { Timestamp } from 'firebase/firestore';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { AttendancePanel } from '../../src/features/attendance/AttendancePanel';
import { TeacherAttendance } from '../../src/features/attendance/TeacherAttendance';
import { UnscheduledDropoffs } from '../../src/features/attendance/UnscheduledDropoffs';
import { AttendanceDisplay } from '../../src/features/attendance/AttendanceDisplay';
import {
  DropoffMessageInbox,
  DropoffReminder,
} from '../../src/features/attendance/DropoffMessageInbox';
import { useDropoffMessages } from '../../src/features/attendance/useDropoffMessages';
import { AdminNavigation } from '../../src/features/admin/AdminNavigation';
import { DropoffTimePanel } from '../../src/features/pickup/DropoffTimePanel';
import {
  familyChild,
  ParentView,
  type ParentPickupChild,
} from '../../src/features/pickup/PickupDemo';
import {
  parseDropoffEstimate,
  validDropoffMessage,
  type DropoffEstimate,
} from '../../src/features/pickup/dropoffEstimates';

const at = Date.parse('2026-12-28T16:15:00Z');
const dropoff = {
  expectedAt: at,
  message: '可能会迟到5分钟',
  relationship: { relationship: 'mother', relationshipNote: '' },
} satisfies DropoffEstimate;
const toggle = async () => {};

const weekend = {
  day: '2026-12-27',
  hours: {
    openingTime: '09:00',
    closingTime: '17:00',
    programName: 'Sample weekend',
    programKind: 'weekend' as const,
  },
  enrolled: new Set(['listed']),
  programs: new Map(),
  onLeave: new Set(['leave']),
};

test('staff see off-list drop-offs without adding anyone to check-in actions', () => {
  const roster = ['listed', 'extra', 'leave', 'checked', 'silent'].map(
    (id) => ({ id, name: 'Sample ' + id }),
  );
  const markup = zh(
    <UnscheduledDropoffs
      roster={roster}
      records={{ checked: { clockInAt: at } }}
      absenceWindow={weekend}
      dropoffs={
        new Map(
          ['extra', 'listed', 'leave', 'checked'].map((id) => [id, dropoff]),
        )
      }
    />,
  );
  expect(markup).toContain('未列入今日名单');
  expect(markup).toContain('Sample extra');
  expect(markup).toContain(dropoff.message);
  expect(markup.match(/Sample /g)).toHaveLength(1);
  expect(markup).not.toContain('<button');
});

test('the board shows drop-offs even when nobody is scheduled, without counting an absence', () => {
  const markup = zh(
    <AttendanceDisplay
      roster={[
        { id: 'extra', displayName: 'Sample E.' },
        { id: 'leave', displayName: 'Sample L.' },
      ]}
      records={{}}
      arrivals={[]}
      upcoming={[]}
      absenceWindow={weekend}
      dropoffs={
        new Map([
          ['extra', dropoff],
          ['leave', dropoff],
        ])
      }
    />,
  );
  expect(markup).toContain('Sample E.');
  expect(markup).not.toContain(dropoff.message);
  expect(markup).not.toContain('Sample L.');
  expect(markup).toContain('data-status="unlisted"');
  expect(markup).not.toContain(
    'class="tv-absent-student" data-status="notArrived"',
  );
});

function zh(node: React.ReactNode) {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">{node}</LocaleProvider>,
  );
}

test('a stored drop-off estimate reads as an arrival time with the relationship', () => {
  const estimate = parseDropoffEstimate({
    minutes: 15,
    submittedAt: Timestamp.fromMillis(at),
    relationship: 'father',
    relationshipNote: '',
  });
  expect(estimate).toEqual({
    expectedAt: at + 15 * 60_000,
    relationship: { relationship: 'father', relationshipNote: '' },
  });
  expect(parseDropoffEstimate({ minutes: 15 })).toBeNull();
  expect(parseDropoffEstimate(undefined)).toBeNull();
});

test('drop-off messages fit a single line of twenty Unicode characters, with or without a time', () => {
  expect(validDropoffMessage('交通堵塞')).toBe(true);
  expect(validDropoffMessage('🚗'.repeat(20))).toBe(true);
  expect(validDropoffMessage('🚗'.repeat(21))).toBe(false);
  expect(validDropoffMessage('迟到\n五分钟')).toBe(false);
  expect(validDropoffMessage('堵车\u202e')).toBe(false);
  const data = { minutes: 5, submittedAt: Timestamp.fromMillis(at) };
  expect(parseDropoffEstimate({ ...data, message: '交通堵塞' })?.message).toBe(
    '交通堵塞',
  );
  expect(
    parseDropoffEstimate({ ...data, message: 'x'.repeat(21) })?.message,
  ).toBeUndefined();
  // A message alone is enough; nothing at all is not a record.
  expect(
    parseDropoffEstimate({
      submittedAt: Timestamp.fromMillis(at),
      message: '今天晚点到',
    }),
  ).toEqual({
    relationship: { relationship: 'guardian', relationshipNote: '' },
    message: '今天晚点到',
  });
  expect(
    parseDropoffEstimate({ submittedAt: Timestamp.fromMillis(at) }),
  ).toBeNull();
});

test('the administrator list shows ready on checked-in rows and estimates before check-in', () => {
  const markup = zh(
    <AttendancePanel
      roster={[
        { id: 'in', name: 'Sample In', classroom: '' },
        { id: 'ready', name: 'Sample Ready', classroom: '' },
        { id: 'coming', name: 'Sample Coming', classroom: '' },
      ]}
      records={{ in: { clockInAt: 1 }, ready: { clockInAt: 2 } }}
      today="2026-12-28"
      onClockIn={() => undefined}
      onClockOut={() => undefined}
      ready={new Map([['ready', at]])}
      onToggleReady={toggle}
      dropoffs={new Map([['coming', dropoff]])}
    />,
  );
  expect(markup).toContain('aria-label="标记Sample In已就绪"');
  expect(markup).toContain('aria-label="取消Sample Ready已就绪"');
  expect(markup).toContain('已通知家长可以来接');
  expect(markup).toContain('妈妈预计 ');
  expect(markup).toContain(' 到园');
  expect(markup).toContain('可能会迟到5分钟');
  // No ready button for a child not yet checked in.
  expect(markup).not.toContain('标记Sample Coming已就绪');
});

test('teacher cards offer ready only once a child is checked in', () => {
  const child = (id: string) => ({ id, name: `Sample ${id}` });
  const markup = zh(
    <TeacherAttendance
      roster={[child('in'), child('coming')]}
      records={{ in: { clockInAt: 1 } }}
      arrivals={[]}
      upcoming={[]}
      onClockIn={() => undefined}
      onClockOut={() => undefined}
      absenceWindow={{
        onLeave: new Set(),
        enrolled: new Set(),
        programs: new Map(),
      }}
      ready={new Map()}
      onToggleReady={toggle}
      dropoffs={new Map([['coming', dropoff]])}
    />,
  );
  expect(markup).toContain('标记Sample in已就绪');
  expect(markup).not.toContain('标记Sample coming已就绪');
  expect(markup).toContain('妈妈预计 ');
  expect(markup).toContain('可能会迟到5分钟');
});

function parent(pickup: Omit<ParentPickupChild, 'child' | 'pickupTime'>) {
  return zh(
    <ParentView
      familyChildren={[familyChild]}
      pickupChildren={[{ child: familyChild, pickupTime: null, ...pickup }]}
      pickupLocation={{ address: '' }}
      onSaveProfile={() => {}}
      onArrive={() => {}}
      onCancel={() => {}}
      onSavePickupTime={() => {}}
      onSendDropoff={toggle}
      onSaveDropoffMessage={toggle}
      onCancelDropoff={toggle}
    />,
  );
}

test('the parent sees ready for pickup, and a drop-off picker before check-in', () => {
  const ready = parent({ status: undefined, inSchool: true, readyAt: at });
  expect(ready).toContain(`${familyChild.name}已准备好，可以来接了（`);
  expect(ready).not.toContain('dropoff-time-panel');
  expect(ready).toContain('pickup-time-panel');

  const morning = parent({
    status: undefined,
    inSchool: false,
    awaitingCheckIn: true,
  });
  expect(morning).toContain(`送园：您还有几分钟送${familyChild.name}到园？`);
  expect(morning).not.toContain('pickup-time-panel');
  expect(morning).not.toContain('已准备好');
  expect(morning).not.toContain('撤回预计时间');
  // A message can be sent before, or without, a time.
  expect(morning).toContain('发送留言');
  expect(morning).toContain('0/20');

  const sent = parent({
    status: undefined,
    inSchool: false,
    awaitingCheckIn: true,
    dropoff: { ...dropoff, receipt: { submittedAt: at } },
  });
  // A sent estimate folds to a summary with Change and Withdraw.
  expect(sent).toContain('data-folded="true"');
  expect(sent).toContain('已发送：预计 ');
  expect(sent).toContain('送园留言已发送');
  expect(sent).not.toContain(dropoff.message);
  expect(sent).toContain('>修改</button>');
  // The sender's receipt carries their own copy (owner, 2026-12-28).
  const ownCopy = parent({
    status: undefined,
    inSchool: false,
    awaitingCheckIn: true,
    dropoff: {
      expectedAt: at,
      receipt: { submittedAt: at, message: dropoff.message },
    },
  });
  expect(ownCopy).toContain('您的留言：');
  expect(ownCopy).toContain(dropoff.message);
  expect(sent).toContain('撤回预计时间');
  expect(sent).not.toContain('更新留言');
  expect(sent).not.toContain('pickup-minute-options');

  // On a leave day there is no drop-off picker.
  const leave = parent({
    status: undefined,
    inSchool: false,
    awaitingCheckIn: true,
    onLeave: true,
  });
  expect(leave).not.toContain('dropoff-time-panel');
});

test('after a message alone, the minute buttons stay to add a time', () => {
  const messageOnly = zh(
    <DropoffTimePanel
      childName="Sample"
      estimate={{ receipt: { submittedAt: at } }}
      onSaveMessage={toggle}
      onSend={toggle}
      onCancel={toggle}
    />,
  );
  expect(messageOnly).toContain('data-folded="true"');
  expect(messageOnly).toContain('送园留言已发送');
  expect(messageOnly).toContain('还有几分钟送Sample到园？');
  expect(messageOnly).toContain('pickup-minute-options');
  expect(messageOnly).toContain('>15 分钟</button>');
  expect(messageOnly).not.toContain('撤回预计时间');
  // Once a time is sent, the summary shows it instead of the buttons.
  const timed = zh(
    <DropoffTimePanel
      childName="Sample"
      estimate={{ ...dropoff, receipt: { submittedAt: at } }}
      onSaveMessage={toggle}
      onSend={toggle}
      onCancel={toggle}
    />,
  );
  expect(timed).toContain('已发送：预计 ');
  expect(timed).not.toContain('pickup-minute-options');
});

test('Change opens the drop-off panel with the message form', () => {
  const open = zh(
    <DropoffTimePanel
      childName="Sample"
      estimate={{ ...dropoff, receipt: { submittedAt: at } }}
      onSaveMessage={toggle}
      onSend={toggle}
      onCancel={toggle}
      initiallyOpen
    />,
  );
  expect(open).toContain('已发送预计到园时间：');
  expect(open).toContain('更新留言');
  expect(open).toContain('>收起</button>');
  expect(open).toContain('送园留言仅本园老师和管理员可见。');
  expect(open).toContain('其他家长和园内显示屏都看不到留言');
  expect(open).not.toContain(dropoff.message);
  const optional = zh(
    <DropoffTimePanel
      childName="Sample"
      estimate={{ expectedAt: at }}
      onSaveMessage={toggle}
      onSend={toggle}
      onCancel={toggle}
      initiallyOpen
    />,
  );
  expect(optional).toContain('0/20');
  expect(optional).toContain('发送留言');
});

function SampleInbox({ compact = false }: { compact?: boolean }) {
  const inbox = useDropoffMessages(
    'schools/sample',
    'staff',
    '2026-12-28',
    new Map<string, DropoffEstimate>([
      ['coming', dropoff],
      ['quiet', { ...dropoff, message: undefined }],
    ]),
    [
      { id: 'coming', name: 'Sample Coming' },
      { id: 'quiet', name: 'Sample Quiet' },
    ],
  );
  return <DropoffMessageInbox {...inbox} compact={compact} />;
}

test('teacher messages expand separately from the read button', () => {
  const markup = zh(<SampleInbox compact />);
  expect(markup).toContain('dropoff-compact');
  expect(markup).toMatch(
    /<summary><strong>Sample Coming<\/strong>.*<bdi>.*<\/bdi><\/summary>/,
  );
  expect(markup).toMatch(/<\/details><button type="button"/);
  expect(markup).not.toContain('dropoff-message"');
});

test('the attendance reminder names the unread count and disappears at zero', () => {
  const markup = zh(
    <AdminNavigation
      active="pickup"
      onChange={() => {}}
      items={[
        {
          id: 'attendance',
          label: '出勤',
          detail: <DropoffReminder count={3} />,
        },
        { id: 'pickup', label: '接领' },
      ]}
    />,
  );
  expect(markup).toMatch(
    /出勤<span class="dropoff-unread"[^>]*>3 条留言待读<\/span>/,
  );
  expect(zh(<DropoffReminder count={0} />)).toBe('');
});

test('staff see unread drop-off messages with names', () => {
  const markup = zh(<SampleInbox />);
  expect(markup).toContain('待读送园留言 <strong>1</strong>');
  expect(markup).toContain('Sample Coming');
  expect(markup).toContain('可能会迟到5分钟');
  expect(markup).toContain('Sample Coming的留言标为已读');
  // An estimate without a message is not a message to read.
  expect(markup).not.toContain('Sample Quiet');
});

test('the display shows a drop-off estimate next to a child not yet checked in', () => {
  const markup = zh(
    <AttendanceDisplay
      roster={[
        { id: 'coming', displayName: 'Sample C.' },
        { id: 'other', displayName: 'Sample O.' },
      ]}
      records={{}}
      arrivals={[]}
      upcoming={[]}
      dropoffs={new Map([['coming', dropoff]])}
    />,
  );
  expect(markup).toContain('tv-dropoff');
  expect(markup).not.toContain('可能会迟到5分钟');
  expect(markup).toContain('妈妈预计 ');
  expect(markup.match(/tv-dropoff/g)).toHaveLength(1);
});

test('the display ignores message-only records even if a stale caller supplies one', () => {
  const messageOnly = { ...dropoff };
  Reflect.deleteProperty(messageOnly, 'expectedAt');
  const markup = zh(
    <AttendanceDisplay
      roster={[{ id: 'coming', displayName: 'Sample C.' }]}
      records={{}}
      arrivals={[]}
      upcoming={[]}
      dropoffs={new Map([['coming', messageOnly]])}
    />,
  );
  expect(markup).not.toContain(dropoff.message);
  expect(markup).not.toContain('tv-dropoff');
});
