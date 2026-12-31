import { initializeApp } from 'firebase/app';
import { doc, getFirestore } from 'firebase/firestore';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { schoolTimeOn } from '../../src/features/pickup/schoolPickupTime';
import { AttendanceMakeupPanel } from '../../src/features/attendance/AttendanceMakeupPanel';

const school = doc(
  getFirestore(initializeApp({ projectId: 'demo-unit' }, 'makeup-panel')),
  'schools',
  'school-01',
);
const students = [
  { id: 'came', name: 'Came' },
  { id: 'missing', name: 'Missing' },
  { id: 'weekend', name: 'Weekend' },
  { id: 'left', name: 'Left', active: false },
];
const render = (day: string, records: Record<string, { clockInAt: number }>) =>
  renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendanceMakeupPanel
        school={school}
        actorUid="admin"
        day={day}
        today="2026-12-25"
        records={records}
        students={students}
        expectedOn={(id) => id !== 'weekend'}
        onSaved={() => undefined}
      />
    </LocaleProvider>,
  );

test('only expected current students without a check-in can be made up', () => {
  const markup = render('2026-12-22', { came: { clockInAt: 1 } });
  expect(markup).toContain('补记出勤（1 名未签到）');
  expect(markup).toContain('>Missing</option>');
  expect(markup).not.toContain('>Came</option>');
  expect(markup).not.toContain('>Weekend</option>');
  expect(markup).not.toContain('>Left</option>');
  expect(markup).toContain('补记后不能修改');
});

test('today cannot be made up even after an archive', () => {
  expect(render('2026-12-25', {})).toBe('');
  expect(render('2026-12-25', { came: { clockInAt: 1 } })).toBe('');
});

test('school times convert in winter and summer', () => {
  expect(new Date(schoolTimeOn('2026-12-22', '08:30')!).toISOString()).toBe(
    '2026-12-22T16:30:00.000Z',
  );
  expect(new Date(schoolTimeOn('2026-07-01', '08:30')!).toISOString()).toBe(
    '2026-07-01T15:30:00.000Z',
  );
});
