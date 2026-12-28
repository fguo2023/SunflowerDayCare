import { renderToStaticMarkup } from 'react-dom/server';
import { Timestamp } from 'firebase/firestore';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { AttendancePanel } from '../../src/features/attendance/AttendancePanel';
import { TeacherAttendance } from '../../src/features/attendance/TeacherAttendance';
import { AttendanceDisplay } from '../../src/features/attendance/AttendanceDisplay';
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
const dropoff: DropoffEstimate = {
  expectedAt: at,
  message: '可能会迟到5分钟',
  relationship: { relationship: 'mother', relationshipNote: '' },
};
const toggle = async () => {};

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

test('drop-off messages fit a single line of ten Unicode characters', () => {
  expect(validDropoffMessage('交通堵塞')).toBe(true);
  expect(validDropoffMessage('🚗'.repeat(10))).toBe(true);
  expect(validDropoffMessage('🚗'.repeat(11))).toBe(false);
  expect(validDropoffMessage('迟到\n五分钟')).toBe(false);
  expect(validDropoffMessage('堵车\u202e')).toBe(false);
  const data = { minutes: 5, submittedAt: Timestamp.fromMillis(at) };
  expect(parseDropoffEstimate({ ...data, message: '交通堵塞' })?.message).toBe(
    '交通堵塞',
  );
  expect(
    parseDropoffEstimate({ ...data, message: 'x'.repeat(11) })?.message,
  ).toBeUndefined();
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
  expect(morning).not.toContain('发送留言');

  const sent = parent({
    status: undefined,
    inSchool: false,
    awaitingCheckIn: true,
    dropoff,
  });
  expect(sent).toContain('已发送预计到园时间：');
  expect(sent).toContain('可能会迟到5分钟');
  expect(sent).toContain('更新留言');
  expect(sent).toContain('老师、管理员、园内显示屏和孩子的其他关联家长可见');
  const optional = parent({
    status: undefined,
    awaitingCheckIn: true,
    inSchool: false,
    dropoff: { ...dropoff, message: undefined },
  });
  expect(optional).toContain('0/10');
  expect(optional).toContain('发送留言');
  expect(sent).toContain('撤回预计时间');

  // On a leave day there is no drop-off picker.
  const leave = parent({
    status: undefined,
    inSchool: false,
    awaitingCheckIn: true,
    onLeave: true,
  });
  expect(leave).not.toContain('dropoff-time-panel');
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
  expect(markup).toContain('可能会迟到5分钟');
  expect(markup).toContain('妈妈预计 ');
  expect(markup.match(/tv-dropoff/g)).toHaveLength(1);
});
