import { renderToStaticMarkup } from 'react-dom/server';
import { Timestamp } from 'firebase/firestore';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { AttendancePanel } from '../../src/features/attendance/AttendancePanel';
import { TeacherAttendance } from '../../src/features/attendance/TeacherAttendance';
import { ExpectedDropoffs } from '../../src/features/attendance/ExpectedDropoffs';
import {
  SendPickupSection,
  sendPickupAutoOpen,
} from '../../src/features/attendance/SendPickupSection';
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
    <ExpectedDropoffs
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
  expect(markup).toContain('临时报到');
  expect(markup).toContain('Sample extra');
  expect(markup).toContain(dropoff.message);
  // Same time: roster order. The listed child is untagged; leave and
  // checked-in do not show.
  expect(markup.match(/Sample \w+/g)).toEqual([
    'Sample listed',
    'Sample extra',
  ]);
  expect(markup.match(/临时报到/g)).toHaveLength(1);
  expect(markup).not.toContain('<button');
});

test('花朵送接 lists expected drop-offs not yet checked in, soonest first', () => {
  const monday = { day: '2026-12-28', onLeave: new Set(['leave']) };
  const roster = ['late', 'early', 'leave', 'checked', 'silent'].map((id) => ({
    id,
    name: 'Sample ' + id,
  }));
  const markup = zh(
    <ExpectedDropoffs
      roster={roster}
      records={{ checked: { clockInAt: at } }}
      absenceWindow={monday}
      dropoffs={
        new Map<string, DropoffEstimate>([
          ['late', { ...dropoff, expectedAt: at + 600_000 }],
          ['early', dropoff],
          ['leave', dropoff],
          ['checked', dropoff],
        ])
      }
    />,
  );
  expect(markup).toContain('今日待入园');
  expect(markup.match(/Sample \w+/g)).toEqual(['Sample early', 'Sample late']);
  expect(markup).not.toContain('<button');
  const none = zh(
    <ExpectedDropoffs
      roster={roster}
      records={{}}
      absenceWindow={monday}
      dropoffs={new Map()}
    />,
  );
  expect(none).toContain('暂无未签到孩子的到园时间');
});

test('花朵送接 opens 追光入园 until everyone is checked in, never hiding a pickup', () => {
  const quiet = {
    pendingDropoffs: 0,
    unreadDropoffs: 0,
    arrivedPickups: 0,
    unreadPickups: 0,
  };
  // Morning: children on the way.
  expect(sendPickupAutoOpen({ ...quiet, pendingDropoffs: 3 })).toMatchObject({
    dropoff: true,
    pickup: false,
  });
  expect(sendPickupAutoOpen({ ...quiet, unreadDropoffs: 1 }).dropoff).toBe(
    true,
  );
  // Everyone checked in: room for pickup.
  expect(sendPickupAutoOpen(quiet)).toMatchObject({
    dropoff: false,
    pickup: true,
  });
  // An arrival or a pickup message opens pickup even in the morning.
  for (const busy of [{ arrivedPickups: 1 }, { unreadPickups: 1 }])
    expect(
      sendPickupAutoOpen({ ...quiet, pendingDropoffs: 2, ...busy }),
    ).toMatchObject({ dropoff: true, pickup: true });
  // A tap holds only while the situation stays the same.
  expect(sendPickupAutoOpen(quiet).key).not.toBe(
    sendPickupAutoOpen({ ...quiet, pendingDropoffs: 1 }).key,
  );
  const folded = zh(
    <SendPickupSection
      id="part"
      emoji="☀️"
      title="追光入园"
      summary="3 人预计到园"
      unread={1}
      open={false}
      onToggle={() => {}}
    >
      <p>inside</p>
    </SendPickupSection>,
  );
  expect(folded).toContain('aria-expanded="false"');
  expect(folded).toContain('3 人预计到园');
  expect(folded).toContain('1 条留言待读');
  expect(folded).toMatch(/<div id="part-body"[^>]*hidden/);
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
    // A staff reply names the message by its time (owner, 2026-12-28).
    messageAt: at,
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
  // Once, above the drop-off and pickup tabs (owner, 2026-12-31).
  expect(ready.match(/class="pickup-ready-notice"/g)).toHaveLength(1);
  expect(ready.indexOf('pickup-ready-notice')).toBeLessThan(
    ready.indexOf('parent-trip-tabs'),
  );
  expect(ready.indexOf('pickup-ready-notice')).toBeLessThan(
    ready.indexOf('parent-pickup-cards'),
  );
  expect(ready).not.toContain('dropoff-time-panel');
  expect(ready).not.toContain('到园后可登记到达');
  expect(ready).not.toContain('尚未设置预计到园时间');
  expect(ready).toContain('pickup-time-panel');

  const morning = parent({
    status: undefined,
    inSchool: false,
    awaitingCheckIn: true,
  });
  expect(morning).toContain('您还有几分钟到园？');
  expect(morning).not.toContain('选填，显示屏会显示');
  expect(morning).not.toContain('pickup-time-panel');
  expect(morning).not.toContain('已准备好');
  expect(morning).not.toContain('撤回预计时间');
  // A message can be sent before, or without, a time.
  expect(morning).toContain('发叮嘱');
  expect(morning).toContain('0/20');

  const sent = parent({
    status: undefined,
    inSchool: false,
    awaitingCheckIn: true,
    dropoff: { ...dropoff, receipt: { submittedAt: at } },
  });
  // A sent estimate folds to a summary with Change time and Withdraw.
  expect(sent).toContain('data-folded="true"');
  expect(sent).toContain('已发送：预计 ');
  expect(sent).toContain('入园叮嘱已发送');
  expect(sent).not.toContain(dropoff.message);
  expect(sent).toContain('>修改时间</button>');
  // A sent message stays folded behind Update message (owner, 2026-12-29).
  expect(sent).toContain('>更新留言</button>');
  expect(sent).not.toContain('dropoff-message-form');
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

test('an active pickup stays visible without a check-in and still shows drop-off status', () => {
  const card = parent({
    status: 'arrived',
    awaitingCheckIn: true,
    inSchool: false,
    dropoff: { expectedAt: at, arrived: true },
  });
  expect(card).toContain('>送园</button>');
  expect(card).toContain('>接园</button>');
  // Only "checked in" is shown (owner, 2026-12-30).
  expect(card).not.toContain('等待老师签到');
  expect(card).not.toContain('parent-checkin-badge');
  // No "already at school but not checked in" note (owner, 2026-12-30).
  expect(card).not.toContain('补签到');
  expect(card).toContain('取消到达登记');
  expect(card).not.toContain('取消送园到达');
  expect(card).not.toContain('dropoff-time-panel');
  const checked = parent({
    status: 'arrived',
    awaitingCheckIn: false,
    inSchool: true,
  });
  expect(checked).toMatch(
    /<h2[^>]*>[^<]+<\/h2><span class="parent-checkin-badge" role="status">已签到<\/span>/,
  );
  expect(checked).not.toContain('补签到');
  expect(checked).toContain('取消到达登记');
});

test('a drop-off arrival can be withdrawn and appears first until staff check in', () => {
  const card = parent({
    status: undefined,
    awaitingCheckIn: true,
    dropoff: { expectedAt: at, arrived: true },
    actionStatus: 'saved',
  });
  expect(card).toContain('取消送园到达');
  expect(card).toContain('送园已到达：');
  expect(card).not.toContain('撤回预计时间');
  expect(card).not.toContain('接领更新');
  const roster = ['early', 'arrived', 'checked'].map((id) => ({
    id,
    name: 'Sample ' + id,
  }));
  const notice = { ...dropoff, arrived: true as const };
  const staff = zh(
    <ExpectedDropoffs
      roster={roster}
      records={{ checked: { clockInAt: at } }}
      absenceWindow={{ day: '2026-12-28' }}
      dropoffs={
        new Map<string, DropoffEstimate>([
          ['early', { ...dropoff, expectedAt: at - 60000 }],
          ['arrived', notice],
          ['checked', notice],
        ])
      }
    />,
  );
  expect(staff.match(/Sample \w+/g)).toEqual([
    'Sample arrived',
    'Sample early',
  ]);
  expect(staff).toContain('已到园，待签到');
  expect(staff).toContain(dropoff.message);
  const checked = parent({
    status: undefined,
    inSchool: true,
    awaitingCheckIn: false,
    dropoff: notice,
  });
  expect(checked).not.toContain('取消送园到达');
  expect(checked).toContain('pickup-time-panel');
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
  expect(messageOnly).toContain('入园叮嘱已发送');
  // The playful section name (owner, 2026-12-28).
  expect(messageOnly).toContain(
    '<span class="fun-emoji" aria-hidden="true">☀️</span>追光入园',
  );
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

test('drop-off offers a custom time after the seven presets, as pickup does', () => {
  const panel = zh(
    <DropoffTimePanel
      childName="Sample"
      onSaveMessage={toggle}
      onSend={toggle}
      onCancel={toggle}
    />,
  );
  const options = panel.slice(panel.indexOf('pickup-minute-options'));
  const labels = [...options.matchAll(/<button[^>]*>([^<]*)<\/button>/g)]
    .slice(0, 8)
    .map(([, label]) => label);
  // Eight buttons fill two rows of four, so no button spans a row.
  expect(labels).toEqual([
    '5 分钟',
    '10 分钟',
    '15 分钟',
    '20 分钟',
    '30 分钟',
    '45 分钟',
    '60 分钟',
    '自定义',
  ]);
  expect(panel).toContain('aria-label="自定义分钟数"');
});

test('after sending a time, a message can be sent without Change', () => {
  const timedOnly = zh(
    <DropoffTimePanel
      childName="Sample"
      estimate={{ expectedAt: at }}
      onSaveMessage={toggle}
      onSend={toggle}
      onCancel={toggle}
    />,
  );
  expect(timedOnly).toContain('data-folded="true"');
  expect(timedOnly).toContain('已发送：预计 ');
  expect(timedOnly).toContain('dropoff-message-form');
  expect(timedOnly).toContain('0/20');
  expect(timedOnly).toContain('>修改时间</button>');
  expect(timedOnly).toContain('撤回预计时间');
  // With only a message sent, the minute buttons are already shown, so
  // there is no Change button.
  const messageOnly = zh(
    <DropoffTimePanel
      childName="Sample"
      estimate={{ receipt: { submittedAt: at } }}
      onSaveMessage={toggle}
      onSend={toggle}
      onCancel={toggle}
    />,
  );
  // The sent message is folded behind Update message.
  expect(messageOnly).not.toContain('dropoff-message-form');
  expect(messageOnly).toContain('>更新留言</button>');
  expect(messageOnly).toContain('pickup-minute-options');
  expect(messageOnly).not.toContain('修改时间');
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
  expect(open).toContain('出勤留言仅本园老师和管理员可见。');
  expect(open).toContain('其他家长和园内显示屏都看不到留言');
  // A minute tap opens a confirmation first (owner, 2026-12-28).
  expect(open).toContain('aria-label="10 分钟：发送预计到园时间"');
  expect(open).toMatch(/aria-haspopup="dialog"[^>]*>10 分钟</);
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
  expect(optional).toContain('发叮嘱');
});

function SampleInbox() {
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
  return <DropoffMessageInbox {...inbox} />;
}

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
  expect(markup).toContain('待读叮嘱 <strong>1</strong>');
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
  expect(markup.match(/tv-dropoff"/g)).toHaveLength(1);
  // Morning colours mark the child coming in; others stay plain.
  expect(markup).toMatch(/data-dropoff="expected"[^>]*>Sample C\./);
  expect(markup).toMatch(/data-status="notArrived">Sample O\./);
  const atDoor = zh(
    <AttendanceDisplay
      roster={[{ id: 'coming', displayName: 'Sample C.' }]}
      records={{}}
      arrivals={[]}
      upcoming={[]}
      dropoffs={new Map([['coming', { ...dropoff, arrived: true as const }]])}
    />,
  );
  expect(atDoor).toContain('data-dropoff="arrived"');
  expect(atDoor).toContain('已到园 · ');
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

test('a child not on a closure day list cannot be dropped off or picked up', () => {
  const card = parent({
    status: undefined,
    awaitingCheckIn: true,
    notListedOnClosure: '新年前夜',
  });
  expect(card).toContain(
    `今天园所闭园（新年前夜），${familyChild.name}不在今天的名单上，不能登记送园和接园。`,
  );
  expect(card).not.toContain('dropoff-time-panel');
  expect(card).not.toContain('pickup-time-panel');
  expect(card).not.toContain('primary-button');
  // Once checked in (an administrator may do so), pickup works as usual.
  const checked = parent({
    status: undefined,
    awaitingCheckIn: false,
    inSchool: true,
    notListedOnClosure: '新年前夜',
  });
  expect(checked).not.toContain('不在今天的名单上');
});
