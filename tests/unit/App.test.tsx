import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import App from '../../src/app/App';
import { LocaleProvider, type Locale } from '../../src/app/locale';
import { isLoopbackHost, readPreviewOrigin } from '../../src/app/previewAccess';
import { AttendanceDisplay } from '../../src/features/attendance/AttendanceDisplay';
import {
  createDemoPickupPlans,
  createDemoPickups,
  createFamilyChild,
  PickupBoard,
} from '../../src/features/pickup/PickupDemo';

function renderRoute(
  path: string,
  locale: Locale = 'en',
  allowManagementPreviews = true,
) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <LocaleProvider initialLocale={locale}>
        <App
          allowManagementPreviews={allowManagementPreviews}
          previewOrigin="http://192.0.2.10:4173"
        />
      </LocaleProvider>
    </MemoryRouter>,
  );
}

test.each([
  ['/preview', 'Screen previews', '页面预览'],
  ['/login', 'Sign in', '登录'],
  ['/parent', 'School pickup', '接孩子'],
  ['/teacher', 'Teacher', '教师端'],
  ['/display', 'Attendance', '考勤'],
  ['/messages', 'Messaging is unavailable', '消息功能暂未开放'],
  ['/profile', 'Profile', '个人资料'],
  ['/admin', 'Admin', '管理端'],
  ['/not-found', 'Page not found', '找不到页面'],
])('renders both language versions of %s', (path, english, chinese) => {
  const englishMarkup = renderRoute(path);
  const chineseMarkup = renderRoute(path, 'zh-CN');
  expect(englishMarkup).toMatch(new RegExp(`<h1[^>]*>${english}</h1>`));
  expect(englishMarkup).toContain('lang="zh-CN" aria-label="切换至中文"');
  expect(chineseMarkup).toMatch(new RegExp(`<h1[^>]*>${chinese}</h1>`));
  expect(chineseMarkup).toContain('lang="en" aria-label="Switch to English"');
});

test('localizes countdown controls, the TV roster and school settings', () => {
  expect(renderRoute('/parent', 'zh-CN')).toContain('5 分钟');
  expect(renderRoute('/display', 'zh-CN')).toContain('未到园');
  expect(renderRoute('/teacher', 'zh-CN')).toContain('进入考勤');
  expect(renderRoute('/admin', 'zh-CN')).toContain('保存地址');
});

test('links to every design screen from the preview index', () => {
  const preview = renderRoute('/preview');
  for (const route of [
    '/login',
    '/parent',
    '/teacher',
    '/display',
    '/profile',
    '/admin',
  ]) {
    expect(preview).toContain(`href="${route}"`);
  }
});

test('role views have no navigation to other roles or management previews', () => {
  for (const route of ['/parent', '/teacher', '/display']) {
    const markup = renderRoute(route, 'en', false);
    for (const path of [
      '/parent',
      '/teacher',
      '/display',
      '/admin',
      '/preview',
      '/profile',
      '/login',
    ]) {
      expect(markup).not.toContain(`href="${path}"`);
    }
    expect(markup).not.toContain('Directory category');
    expect(markup).not.toContain('data:image/svg+xml');
  }
});

test('the shared preview host does not open the management routes directly', () => {
  for (const route of ['/admin', '/preview', '/login', '/profile']) {
    const markup = renderRoute(route, 'en', false);
    expect(markup).toContain('Management preview is unavailable');
    expect(markup).not.toContain('Directory category');
    expect(markup).not.toContain('data:image/svg+xml');
  }
});

test('the admin panel provides separate role codes and an address for the TV', () => {
  const admin = renderRoute('/admin');
  expect(admin.match(/data:image\/svg\+xml/g)).toHaveLength(2);
  expect(admin).toContain('alt="Teacher QR code"');
  expect(admin).toContain('alt="Parent QR code"');
  for (const path of ['/teacher', '/parent', '/display']) {
    expect(admin).toContain(`href="http://192.0.2.10:4173${path}"`);
  }
});

test('validates a shareable origin without including credentials or deep links', () => {
  expect(readPreviewOrigin(' https://preview.example.test/ ')?.origin).toBe(
    'https://preview.example.test',
  );
  for (const address of [
    'https://user:pass@preview.example.test',
    'https://preview.example.test/parent',
    'https://preview.example.test/?token=example',
    'https://preview.example.test/#parent',
    'javascript:alert(1)',
  ]) {
    expect(readPreviewOrigin(address)).toBeNull();
  }
  expect(isLoopbackHost('127.0.0.1')).toBe(true);
  expect(isLoopbackHost('192.0.2.10')).toBe(false);
});

test('disables messaging from previews, parent pages and the direct URL', () => {
  for (const route of ['/preview', '/parent', '/profile']) {
    expect(renderRoute(route)).not.toContain('href="/messages"');
  }

  const bookmark = renderRoute('/messages');
  expect(bookmark).toContain('Return to parent pickup');
  expect(bookmark).not.toContain('Conversation history');
  expect(bookmark).not.toContain('<textarea');
});

test('puts checked-in children first on the 12-student TV board with inline pickups', () => {
  const markup = renderRoute('/display');
  const statuses = Array.from(
    markup.matchAll(/<li class="tv-student" data-status="([^"]+)"/g),
    (match) => match[1],
  );
  expect(statuses).toEqual([
    ...Array(6).fill('checkedIn'),
    ...Array(4).fill('notArrived'),
    ...Array(2).fill('pickedUp'),
  ]);
  expect(markup).not.toContain('TV display');
  expect(markup).not.toContain('Pickup queue');
  expect(markup).toContain('Rowan P.');
  expect(markup).toContain('Pickup arrived');
  expect(markup).not.toContain('Rowan Park');
  expect(markup).not.toContain('Avery Lane');
  expect(markup).toContain('Time remaining for Casey R.');
  expect(markup).not.toContain('Casey Rivers');
  expect(markup).not.toContain('Sunflower Room');
  expect(markup).not.toContain('Daycare pickup address');
  expect(markup.match(/<button\b/g)).toHaveLength(1);
  expect(markup).toContain('language-toggle');
});

test('offers the school address editor only on the admin page', () => {
  expect(renderRoute('/teacher')).not.toContain('School settings');
  expect(renderRoute('/teacher')).not.toContain('Save address');
  expect(renderRoute('/admin')).toContain('Daycare pickup address');
  expect(renderRoute('/admin')).toContain('Save address');
  expect(renderRoute('/parent')).not.toContain('Save address');
});

test('offers the admin directory from the preview and keeps its editing UI on the admin page', () => {
  expect(renderRoute('/preview')).toContain(
    'Teachers, parents, students and school settings',
  );
  const admin = renderRoute('/admin');
  expect(admin).toContain('Directory category');
  expect(admin).toContain('Add teacher');
  expect(admin).toContain('Deactivate Jamie Rivera');
  expect(renderRoute('/parent')).not.toContain('Directory category');
  expect(renderRoute('/teacher')).not.toContain('Directory category');
  expect(renderRoute('/display')).not.toContain('Directory category');
});

test('requires only a teacher name before showing attendance in the teacher preview', () => {
  const teacher = renderRoute('/teacher');
  expect(teacher).toContain('Teacher name');
  expect(teacher).toContain('Continue to attendance');
  expect(teacher).toContain('name="teacherName"');
  expect(teacher).not.toContain('type="email"');
  expect(teacher).not.toContain('Clock in Avery Lane');
  expect(teacher).not.toContain('Clock out Rowan Park');
  expect(teacher).not.toContain('Avery Lane');
});

test('does not offer clock-in from parent or TV views', () => {
  expect(renderRoute('/admin')).toContain('Clock in Avery Lane');
  expect(renderRoute('/parent')).not.toContain('Clock in Avery Lane');
  expect(renderRoute('/display')).not.toContain('Clock in Avery Lane');
});

test('shows full names on the teacher pickup board and a separate countdown', () => {
  const teacher = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <PickupBoard
        queue={createDemoPickups()}
        upcoming={createDemoPickupPlans()}
      />
    </LocaleProvider>,
  );
  expect(teacher).toContain('Expected pickups');
  expect(teacher).toContain('Time remaining for Casey Rivers');
  expect(teacher).not.toContain('Time remaining for Rowan Park');
  expect(teacher).not.toContain('Mark ready');
  expect(teacher).not.toContain('Complete demo pickup');
});

test('lists completed handoffs separately from children who have yet to arrive', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendanceDisplay
        roster={[
          { id: 'avery', displayName: 'Avery L.' },
          { id: 'rowan', displayName: 'Rowan P.' },
          { id: 'casey', displayName: 'Casey R.' },
        ]}
        records={{
          avery: { clockInAt: 1000, handoffAt: 2000 },
          rowan: {
            clockInAt: 1000,
            handoffAt: 2000,
            clockOut: { at: 2000, method: 'manual' },
          },
        }}
        arrivals={[]}
        upcoming={[]}
      />
    </LocaleProvider>,
  );
  expect(markup).toMatch(
    /data-status="notArrived"><strong[^>]*>Casey R\.<\/strong>/,
  );
  expect(markup).toMatch(
    /data-status="pickedUp"><strong[^>]*>Avery L\.<\/strong>[^]*?Awaiting clock-out/,
  );
  expect(markup).toMatch(
    /data-status="pickedUp"><strong[^>]*>Rowan P\.<\/strong>[^]*?Clocked out/,
  );
});

test('places minute-based pickup estimates on the parent route only', () => {
  const parent = renderRoute('/parent');
  expect(parent).toContain('Pickup countdown');
  expect(parent).toContain('How many minutes until you arrive?');
  expect(parent).toContain('15 min');
  expect(parent).toContain('Custom minutes');
  expect(parent).toContain('5 min');
  expect(parent).not.toContain('Confirm countdown');
  expect(parent).not.toContain('Pickup with my location');
  expect(renderRoute('/teacher')).not.toContain('Custom minutes');
  expect(renderRoute('/display')).not.toContain('Custom minutes');
});

test('shows the family roster and keeps submitted surnames abbreviated on TV', () => {
  const parent = renderRoute('/parent');
  expect(parent).toContain('Add child');
  expect(parent).toContain('Select child');
  expect(
    createFamilyChild('demo-1', {
      firstName: 'Robin',
      lastName: 'Brook',
      classroom: 'Clover Room',
    }),
  ).toMatchObject({
    name: 'Robin Brook',
    displayName: 'Robin B.',
    initials: 'RB',
  });
  expect(
    createFamilyChild('demo-2', {
      firstName: 'Cedar',
      lastName: '',
      classroom: '',
    }),
  ).toMatchObject({
    name: 'Cedar',
    displayName: 'Cedar',
    initials: 'C',
  });
});
