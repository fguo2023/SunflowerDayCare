import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { AttendanceDisplay } from '../../src/features/attendance/AttendanceDisplay';
import {
  mergeDisplayAttendance,
  toggleInSet,
} from '../../src/features/attendance/displaySync';
import { createArrivalChimeTracker } from '../../src/features/pickup/arrivalChime';

const arrived = (requestId: string) => ({ requestId, status: 'arrived' });

test('the first snapshot is a silent baseline and each new arrival chimes once', () => {
  const tracker = createArrivalChimeTracker();
  expect(tracker.update([arrived('old-1'), arrived('old-2')])).toEqual([]);
  expect(tracker.update([arrived('old-1'), arrived('old-2')])).toEqual([]);
  expect(tracker.update([arrived('old-1'), arrived('new-1')])).toEqual([
    'new-1',
  ]);
  expect(tracker.update([arrived('old-1'), arrived('new-1')])).toEqual([]);
});

test('arrivals are not replayed after the feed goes offline or resubscribes', () => {
  const tracker = createArrivalChimeTracker();
  expect(tracker.update([])).toEqual([]);
  tracker.pause();
  // Everything in the first server snapshot after reconnecting is a baseline,
  // including a request that arrived while the display was offline.
  expect(
    tracker.update([arrived('during-outage'), arrived('during-outage-2')]),
  ).toEqual([]);
  expect(tracker.update([arrived('during-outage')])).toEqual([]);
  expect(tracker.update([arrived('after-reconnect')])).toEqual([
    'after-reconnect',
  ]);
  tracker.pause();
  expect(tracker.update([arrived('after-reconnect')])).toEqual([]);
});

test('only arrived requests chime and a cancelled request is not chimed again', () => {
  const tracker = createArrivalChimeTracker();
  tracker.update([]);
  expect(
    tracker.update([{ requestId: 'collected', status: 'reported' }]),
  ).toEqual([]);
  expect(tracker.update([arrived('first')])).toEqual(['first']);
  expect(tracker.update([])).toEqual([]);
  expect(tracker.update([arrived('first')])).toEqual([]);
  expect(tracker.update([arrived('replacement')])).toEqual(['replacement']);
});

test('a student whose confirmation drops keeps the last confirmed attendance', () => {
  const previous = {
    records: {
      kept: { clockInAt: 1, firstClockInAt: 1 },
      leaving: { clockInAt: 1, firstClockInAt: 1 },
    },
    confirmed: new Set(['kept', 'leaving', 'absent']),
  };
  const merged = mergeDisplayAttendance(previous, {
    records: {
      arriving: { clockInAt: 1, firstClockInAt: 1 },
    },
    // "kept" lost its live confirmation; "leaving" is now confirmed absent.
    confirmed: new Set(['leaving', 'absent', 'arriving']),
  });
  expect(merged.records).toEqual({
    kept: { clockInAt: 1, firstClockInAt: 1 },
    arriving: { clockInAt: 1, firstClockInAt: 1 },
  });
  expect([...merged.confirmed].sort()).toEqual([
    'absent',
    'arriving',
    'kept',
    'leaving',
  ]);
});

test('toggleInSet keeps the same set when nothing changes', () => {
  const empty: ReadonlySet<string> = new Set();
  expect(toggleInSet(empty, 'roster', false)).toBe(empty);
  const added = toggleInSet(empty, 'roster', true);
  expect([...added]).toEqual(['roster']);
  expect(toggleInSet(added, 'roster', true)).toBe(added);
  expect([...toggleInSet(added, 'roster', false)]).toEqual([]);
});

function renderDisplay(
  locale: 'en' | 'zh-CN',
  props: Partial<Parameters<typeof AttendanceDisplay>[0]> = {},
) {
  return renderToStaticMarkup(
    <LocaleProvider initialLocale={locale}>
      <AttendanceDisplay
        roster={[{ id: 'avery', displayName: 'Avery L.' }]}
        records={{ avery: { clockInAt: 1000, firstClockInAt: 1000 } }}
        arrivals={[]}
        upcoming={[]}
        {...props}
      />
    </LocaleProvider>,
  );
}

test('the display warns that data may be out of date and when it last synced', () => {
  const lostAt = Date.parse('2026-12-17T20:05:00Z');
  const english = renderDisplay('en', {
    staleSince: lostAt,
    syncStatus: 'loading',
  });
  expect(english).toContain('data-stale="true"');
  expect(english).toContain('Connection lost — may be out of date.');
  expect(english).toContain(
    `dateTime="${new Date(lostAt).toISOString()}">12:05 PM PT`,
  );
  expect(english).toContain('arrival sounds pause');
  expect(english).not.toContain('Syncing attendance and pickup updates');
  expect(english).toContain('Avery L.');

  const chinese = renderDisplay('zh-CN', { staleSince: lostAt });
  expect(chinese).toContain('连接中断，信息可能已过时。');
  expect(chinese).toContain('期间暂停到园提示音');

  const live = renderDisplay('en');
  expect(live).not.toContain('data-stale');
  expect(live).not.toContain('Connection lost');
});

test('the display sound button is off until staff turn it on', () => {
  const onToggle = () => undefined;
  const off = renderDisplay('en', { chime: { status: 'off', onToggle } });
  expect(off).toMatch(/aria-pressed="false"[^>]*>Turn on sound<\/button>/);
  const on = renderDisplay('zh-CN', { chime: { status: 'on', onToggle } });
  expect(on).toMatch(/aria-pressed="true"[^>]*>提示音已开<\/button>/);
  const blocked = renderDisplay('en', {
    chime: { status: 'blocked', onToggle },
  });
  expect(blocked).toContain('The browser did not allow sound.');
  const unsupported = renderDisplay('en', {
    chime: { status: 'unsupported', onToggle },
  });
  expect(unsupported).toMatch(/disabled=""[^>]*>Sound unavailable<\/button>/);
  expect(renderDisplay('en')).not.toContain('tv-sound-toggle');
  expect(
    renderDisplay('en', { embedded: true, chime: { status: 'off', onToggle } }),
  ).not.toContain('tv-sound-toggle');
});
