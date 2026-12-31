import { version } from '../../package.json';
import { renderToStaticMarkup } from 'react-dom/server';
import { doc } from 'firebase/firestore';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import App from '../../src/app/App';
import { LocaleProvider, type Locale } from '../../src/app/locale';
import { isLoopbackHost, readPreviewOrigin } from '../../src/app/previewAccess';
import { createEmulatorClient } from '../../src/config/firebaseEmulator';
import { OpeningTimeSettings } from '../../src/features/admin/OpeningTimeSettings';
import {
  editableFields,
  SchoolSettings,
} from '../../src/features/admin/SchoolSettings';
import { listedCity, usStateCities } from '../../src/features/pickup/usPlaces';
import { StudentAddedTime } from '../../src/features/admin/StudentAddedTime';
import { TeacherRoster } from '../../src/features/admin/TeacherRoster';
import { RoleAccessGuide } from '../../src/features/admin/RoleAccessGuide';
import { AdminManual } from '../../src/features/admin/AdminManual';
import {
  isValidOpeningTime,
  isSchoolClosingSoon,
  isWithinSchoolHours,
  validSchoolHours,
} from '../../src/features/admin/openingTime';
import { AttendanceDisplay } from '../../src/features/attendance/AttendanceDisplay';
import { AttendanceActivity } from '../../src/features/attendance/AttendanceActivity';
import { AttendanceHistory } from '../../src/features/attendance/AttendanceHistory';
import { AttendanceMonthSummary } from '../../src/features/attendance/AttendanceMonthSummary';
import { summarizeAttendanceMonth } from '../../src/features/attendance/attendanceReport';
import { AttendancePanel } from '../../src/features/attendance/AttendancePanel';
import { TeacherAttendance } from '../../src/features/attendance/TeacherAttendance';
import { clockInChild } from '../../src/features/attendance/demoAttendance';
import { parentPickupStatus } from '../../src/features/pickup/firebasePickupRequests';
import { ProductStatement } from '../../src/features/pickup/ProductStatement';
import { AdminRecoveryGuidance } from '../../src/features/pickup/EmulatorAccountAccess';
import { PickupTimePicker } from '../../src/features/pickup/PickupTimePicker';
import {
  checkPickupAddress,
  formatPickupAddress,
  pickupAddressFields,
} from '../../src/features/pickup/pickupLocation';
import {
  createDemoPickupPlans,
  createDemoPickups,
  createFamilyChild,
  familyChild,
  ParentView,
  PickupBoard,
  rescheduleDemoPickup,
  resolveDemoPickup,
  type DemoPickupState,
  type ParentPickupChild,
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

test('student added time shows a confirmed Los Angeles timestamp or an honest legacy state', () => {
  const render = (addedAt: Date | null | undefined, locale: Locale = 'en') =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale={locale}>
        <StudentAddedTime addedAt={addedAt} />
      </LocaleProvider>,
    );
  expect(render(undefined)).toContain('Loading added time');
  expect(render(null, 'zh-CN')).toContain('添加时间：未记录');
  const timestamp = render(new Date('2026-01-02T22:04:00.000Z'));
  expect(timestamp).toContain('dateTime="2026-01-02T22:04:00.000Z"');
  expect(timestamp).toContain('Jan 2, 2026');
  expect(timestamp).toContain('2:04 PM PT');
  expect(timestamp).not.toContain('PST');
  expect(
    renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <StudentAddedTime
          kind="graduated"
          addedAt={new Date('2026-06-12T23:30:00.000Z')}
        />
      </LocaleProvider>,
    ),
  ).toMatch(/毕业日期：<time[^>]*>2026年6月12日<\/time>/);
  expect(
    renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <StudentAddedTime kind="inactive" addedAt={null} />
      </LocaleProvider>,
    ),
  ).toContain('停用时间：未记录');
});

test('administrator recovery is closed and accepts an owner-issued link without requesting email delivery', () => {
  for (const locale of ['en', 'zh-CN'] as const) {
    const markup = renderToStaticMarkup(
      <LocaleProvider initialLocale={locale}>
        <AdminRecoveryGuidance />
      </LocaleProvider>,
    );
    expect(markup).toContain('<details class="admin-recovery-guidance">');
    expect(markup).toContain('name="originalEmail"');
    expect(markup).toContain('name="resetLink"');
    expect(markup).toContain('name="newPassword"');
    expect(markup).toContain('name="confirmPassword"');
    expect(markup).not.toContain('Request reset link');
    expect(markup).toContain(
      locale === 'en'
        ? 'If they differ, the record is unavailable, or identity cannot be verified'
        : '如不一致、找不到记录或无法核验身份',
    );
    expect(markup).toContain(
      locale === 'en'
        ? 'This app does not send an administrator reset email.'
        : '本应用不会发送管理员重置邮件',
    );
  }
});

test('product statement is collapsed and available in both languages', () => {
  const render = (locale: Locale) =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale={locale}>
        <ProductStatement />
      </LocaleProvider>,
    );
  const chinese = render('zh-CN');
  expect(chinese).toContain('<details class="panel product-statement">');
  expect(chinese).toContain('关于 Sunflower Connect');
  expect(chinese).toContain('当前版本 ' + version + '</p>');
  expect(chinese).toContain('不必提前在门口等待');
  expect(chinese).toContain('当面核验接领人身份');
  expect(chinese).toContain('href="mailto:fguo81@gmail.com"');
  expect(chinese).toContain('请勿在邮件中填写儿童信息、密码或其他敏感资料');
  const english = render('en');
  expect(english).toContain('About Sunflower Connect');
  expect(english).toContain('Current version ' + version + '</p>');
  expect(english).toContain('verify the pickup person’s identity in person');
  expect(english).toContain('Feedback and technical support:');
});

test('the product statement and feedback contact appear only in the local admin view', () => {
  for (const route of [
    '/admin',
    '/parent',
    '/teacher',
    '/login',
    '/profile',
    '/display',
  ]) {
    const expected = route === '/admin';
    const markup = renderRoute(route);
    expect(markup.includes('About Sunflower Connect')).toBe(expected);
    expect(markup.includes('mailto:fguo81@gmail.com')).toBe(expected);
    const signedInMarkup = renderToStaticMarkup(
      <MemoryRouter initialEntries={[route]}>
        <LocaleProvider initialLocale="en">
          <App
            allowManagementPreviews
            previewOrigin="http://127.0.0.1:5174"
            parentAccount={<p>Signed-in parent</p>}
            firebaseTeacher={<p>Signed-in teacher</p>}
            adminAccount={<p>Signed-in admin</p>}
          />
        </LocaleProvider>
      </MemoryRouter>,
    );
    expect(signedInMarkup.includes('About Sunflower Connect')).toBe(expected);
  }
  expect(renderRoute('/admin', 'en', false)).not.toContain(
    'About Sunflower Connect',
  );
});

test('reuses an initialized emulator client when its module reloads', () => {
  const first = createEmulatorClient('synthetic-reload-test');
  const second = createEmulatorClient('synthetic-reload-test');
  expect(second.auth).toBe(first.auth);
  expect(second.firestore).toBe(first.firestore);
});

test('teacher roster explains that passwords are shown once', () => {
  const school = doc(
    createEmulatorClient('synthetic-teacher-roster').firestore,
    'schools',
    'sample-school',
  );
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TeacherRoster school={school} reviewerUid="sample-admin" />
    </LocaleProvider>,
  );
  expect(markup).toContain('教师名单');
  expect(markup).toContain('添加教师');
  expect(markup).toContain('系统生成的密码仅显示一次');
  expect(markup).toContain('待审核教师申请');
  expect(markup).toContain('aria-expanded="false"');
  expect(markup).not.toContain('<input');
});

test('school hours require valid same-day times and apply in Los Angeles', () => {
  expect(isValidOpeningTime('00:00')).toBe(true);
  expect(isValidOpeningTime('23:59')).toBe(true);
  for (const time of ['', '24:00', '09:60', '9:00']) {
    expect(isValidOpeningTime(time)).toBe(false);
  }
  const hours = { openingTime: '08:30', closingTime: '18:00' };
  expect(validSchoolHours(hours)).toBe(true);
  expect(validSchoolHours({ openingTime: '18:00', closingTime: '08:30' })).toBe(
    false,
  );
  expect(validSchoolHours({ openingTime: '08:30', closingTime: '08:30' })).toBe(
    false,
  );
  expect(isWithinSchoolHours(hours, Date.parse('2026-12-15T16:29:59Z'))).toBe(
    false,
  );
  expect(isWithinSchoolHours(hours, Date.parse('2026-12-15T16:30:00Z'))).toBe(
    true,
  );
  expect(isWithinSchoolHours(hours, Date.parse('2026-12-16T01:59:59Z'))).toBe(
    true,
  );
  expect(isWithinSchoolHours(hours, Date.parse('2026-12-16T02:00:00Z'))).toBe(
    false,
  );
  expect(isWithinSchoolHours(hours, Date.parse('2026-07-15T15:30:00Z'))).toBe(
    true,
  );
  expect(
    isWithinSchoolHours({ openingTime: '08:30', closingTime: '' }, Date.now()),
  ).toBe(true);
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <OpeningTimeSettings
        hours={{ openingTime: '08:30', closingTime: '' }}
        onSave={() => undefined}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('开园时间');
  expect(markup).toContain('每天开园时间 - 小时');
  expect(markup).toContain('每天开园时间 - 分钟');
  expect(markup).toContain('value="08" selected');
  expect(markup).toContain('value="30" selected');
  expect(markup).toContain('关园时间');
  expect(markup).toContain('保存开关园时间');
  expect(markup).not.toContain('type="time"');
});

test('configured school hours show a summary and a change action', () => {
  for (const locale of ['en', 'zh-CN'] as const) {
    const markup = renderToStaticMarkup(
      <LocaleProvider initialLocale={locale}>
        <OpeningTimeSettings
          hours={{ openingTime: '08:30', closingTime: '18:00' }}
          onSave={() => undefined}
        />
      </LocaleProvider>,
    );
    expect(markup).toContain('dateTime="08:30"');
    expect(markup).toContain('dateTime="18:00"');
    expect(markup).toContain('8:30 AM');
    expect(markup).toContain('6:00 PM');
    expect(markup).toContain(
      locale === 'en' ? 'Change school hours' : '更改开关园时间',
    );
    expect(markup).not.toContain('<select');
  }
  const midnightAndNoon = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <OpeningTimeSettings
        hours={{ openingTime: '00:00', closingTime: '12:00' }}
        onSave={() => undefined}
      />
    </LocaleProvider>,
  );
  expect(midnightAndNoon).toContain('12:00 AM');
  expect(midnightAndNoon).toContain('12:00 PM');
});

test('closing reminders use the final ten minutes of valid school hours', () => {
  const hours = { openingTime: '08:30', closingTime: '18:00' };
  expect(isSchoolClosingSoon(hours, Date.parse('2026-12-16T01:49:59Z'))).toBe(
    false,
  );
  expect(isSchoolClosingSoon(hours, Date.parse('2026-12-16T01:50:00Z'))).toBe(
    true,
  );
  expect(isSchoolClosingSoon(hours, Date.parse('2026-12-16T01:59:59Z'))).toBe(
    true,
  );
  expect(isSchoolClosingSoon(hours, Date.parse('2026-12-16T02:00:00Z'))).toBe(
    false,
  );
  expect(isSchoolClosingSoon(hours, Date.parse('2026-07-16T00:50:00Z'))).toBe(
    true,
  );
  expect(
    isSchoolClosingSoon(
      { openingTime: '08:30', closingTime: '' },
      Date.parse('2026-12-16T01:55:00Z'),
    ),
  ).toBe(false);
  expect(
    isSchoolClosingSoon(
      { openingTime: '00:00', closingTime: '02:05' },
      Date.parse('2026-11-01T08:55:00Z'),
    ),
  ).toBe(false);
});

test('parent countdown shows seconds and stops when the estimate is reached', () => {
  const start = Date.parse('2026-12-16T01:00:00Z');
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
  const render = () =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <PickupTimePicker
          value={new Date(start + 90_000)}
          arrived={false}
          onSave={() => {}}
        />
      </LocaleProvider>,
    );
  try {
    const initial = render();
    expect(initial).toContain('class="visually-hidden">星光倒计时</h3>');
    expect(initial).toContain('role="timer" aria-label="接领剩余时间">01:30');
    expect(initial.indexOf('您还有几分钟到园？')).toBeLessThan(
      initial.indexOf('role="timer"'),
    );
    clock.mockReturnValue(start + 1_000);
    expect(render()).toContain('role="timer" aria-label="接领剩余时间">01:29');
    clock.mockReturnValue(start + 90_000);
    const finished = render();
    expect(finished).toContain('预计到园时间已到。');
    expect(finished).not.toContain('role="timer"');
  } finally {
    clock.mockRestore();
  }
});

test('closing reminder names only children confirmed to be at school', () => {
  const clock = vi
    .spyOn(Date, 'now')
    .mockReturnValue(Date.parse('2026-12-16T01:55:00Z'));
  try {
    const sibling = createFamilyChild('sibling', {
      firstName: 'Sample',
      lastName: 'Sibling',
      classroom: '',
    });

    const markup = renderToStaticMarkup(
      <LocaleProvider initialLocale="zh-CN">
        <ParentView
          familyChildren={[familyChild, sibling]}
          pickupChildren={[
            {
              child: familyChild,
              status: undefined,
              pickupTime: null,
              inSchool: true,
            },
            {
              child: sibling,
              status: 'completed',
              pickupTime: null,
              inSchool: false,
            },
          ]}
          schoolHours={{ openingTime: '08:30', closingTime: '18:00' }}
          pickupLocation={{ address: '' }}
          onSaveProfile={() => {}}
          onArrive={() => {}}
          onCancel={() => {}}
          onSavePickupTime={() => {}}
        />
      </LocaleProvider>,
    );
    expect(markup).toContain(`请尽快接走 ${familyChild.name}`);
    expect(markup).not.toContain(`请尽快接走 ${sibling.name}`);
    expect(markup).toContain('在下方选择预计到园时间');
  } finally {
    clock.mockRestore();
  }
});

test('shows a saved pickup location with a map pin and a closed address editor', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <SchoolSettings
        location={{
          address: '1 Sample Lane, Example City, CA 90000',
          coordinates: { latitude: 34.05, longitude: -118.24 },
          mapConfirmed: true,
        }}
        onSave={() => undefined}
        onDelete={() => undefined}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('1 Sample Lane, Example City, CA 90000');
  expect(markup).toContain('管理员已在地图上核对');
  expect(markup).toContain('纬度');
  expect(markup).toContain('34.05');
  expect(markup).toContain('经度');
  expect(markup).toContain('-118.24');
  expect(markup).toContain('更改地址');
  expect(markup).toContain('删除地址');
  expect(markup).toContain('园所地址');
  expect(markup.indexOf('更改地址')).toBeLessThan(
    markup.indexOf('1 Sample Lane'),
  );
  expect(markup.indexOf('删除地址')).toBeLessThan(
    markup.indexOf('1 Sample Lane'),
  );
  expect(markup).not.toContain('地址未核对');
  expect(markup).not.toContain('发送给 Google');
  expect(markup).toContain('query=34.05%2C-118.24');
  expect(markup).not.toContain('name="street"');
});

test('pickup address editing has four optional fields and a skip action', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <SchoolSettings
        location={{ address: '' }}
        onSave={() => undefined}
        onDelete={() => undefined}
      />
    </LocaleProvider>,
  );
  for (const field of ['street', 'state', 'city-choice', 'postalCode']) {
    expect(markup).toContain(`name="${field}"`);
  }
  expect(markup).toContain('稍后填写');
  expect(markup).toContain('纬度');
  expect(markup).toContain('经度');
  // State and city are linked selects; the city waits for the state.
  expect(markup.match(/<input\b/g)).toHaveLength(4);
  expect(markup.match(/<select\b/g)).toHaveLength(2);
  expect(markup).toContain('WA · Washington');
  expect(markup).toMatch(/<select name="city-choice"[^>]*disabled=""/);
  expect(markup).toContain('请先选择州');
  expect(markup).toContain('其他（手动填写）');
  expect(markup).not.toContain('required');
});

test('saved addresses open in the linked selects without losing what was saved', () => {
  const fields = (state: string, city: string) =>
    editableFields({
      address: '',
      addressFields: {
        street: '1 Sample Lane',
        city,
        state,
        postalCode: '98004',
      },
    });
  // A listed city and a state code, in any case or as the full name.
  expect(fields('WA', 'Bellevue')).toMatchObject({
    state: 'WA',
    city: 'Bellevue',
  });
  expect(fields('wa', 'bellevue')).toMatchObject({
    state: 'WA',
    city: 'Bellevue',
  });
  expect(fields('Washington', 'Seattle')).toMatchObject({
    state: 'WA',
    city: 'Seattle',
  });
  // An unlisted city or an unknown state stays exactly as saved.
  expect(fields('WA', 'Medina')).toMatchObject({ state: 'WA', city: 'Medina' });
  expect(fields('Ontario', 'Toronto')).toMatchObject({
    state: 'Ontario',
    city: 'Toronto',
  });
  // Legacy addresses without fields parse as before.
  expect(
    editableFields({ address: '1 Sample Lane, Example City, CA 90000' }),
  ).toMatchObject({ state: 'CA', city: 'Example City' });
  expect(usStateCities('WA')).toContain('Bellevue');
  expect(listedCity('CA', 'example city')).toBeUndefined();
});

test('pickup address checks identify missing fields and invalid ZIP without rejecting input', () => {
  const complete = {
    street: '1 Sample Lane',
    city: 'Example City',
    state: 'CA',
    postalCode: '90000',
  };
  expect(checkPickupAddress(complete)).toEqual({
    missing: [],
    invalidPostalCode: false,
  });
  expect(checkPickupAddress({ ...complete, postalCode: '90000-1234' })).toEqual(
    {
      missing: [],
      invalidPostalCode: false,
    },
  );
  expect(
    checkPickupAddress({ ...complete, city: ' ', postalCode: '1234' }),
  ).toEqual({ missing: ['city'], invalidPostalCode: true });
  expect(checkPickupAddress({ ...complete, postalCode: '' })).toEqual({
    missing: ['postalCode'],
    invalidPostalCode: false,
  });
});

test('does not present unconfirmed coordinates as map verified', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <SchoolSettings
        location={{
          address: '1 Sample Lane',
          coordinates: { latitude: 34.05, longitude: -118.24 },
          mapConfirmed: false,
        }}
        onSave={() => undefined}
        onDelete={() => undefined}
      />
    </LocaleProvider>,
  );
  expect(markup).not.toContain('地址未核对');
  expect(markup).not.toContain('管理员已在地图上核对');
  expect(markup).not.toContain('发送给 Google');
  expect(markup).not.toContain('34.05');
  expect(markup).not.toContain('-118.24');
  expect(markup).toContain('query=1+Sample+Lane');
});

test('legacy addresses prefill existing fields without dropping partial addresses', () => {
  const old = '1 Sample Lane, Suite A\nExample City, CA 90000-1234';
  expect(pickupAddressFields({ address: old })).toEqual({
    street: '1 Sample Lane, Suite A',
    city: 'Example City',
    state: 'CA',
    postalCode: '90000-1234',
  });
  expect(
    formatPickupAddress(pickupAddressFields({ address: 'Side gate' })),
  ).toBe('Side gate');
  expect(
    formatPickupAddress({
      street: '',
      city: 'Example City',
      state: '',
      postalCode: 'unknown',
    }),
  ).toBe('Example City, unknown');
});

test('parent directions prefer the map-checked pin and fall back to the saved address', () => {
  for (const mapConfirmed of [true, false]) {
    const markup = renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <ParentView
          familyChildren={[]}
          pickupChildren={[]}
          pickupLocation={{
            address: '1 Sample Lane, Example City, CA 90000',
            coordinates: { latitude: 34.05, longitude: -118.24 },
            mapConfirmed,
          }}
          onSaveProfile={() => undefined}
          onArrive={() => undefined}
          onCancel={() => undefined}
          onSavePickupTime={() => undefined}
        />
      </LocaleProvider>,
    );
    expect(markup).toContain('Check travel time in Google Maps');
    // Route help and pickup-door notes are tabs, both closed at first.
    expect(markup).toMatch(
      /<button type="button" class="secondary-button parent-info-tab" aria-expanded="false" aria-controls="[^"]+">Route and location information<\/button>/,
    );
    expect(markup).toMatch(
      /<button type="button" class="secondary-button parent-info-tab" aria-expanded="false" aria-controls="[^"]+">At the pickup door<\/button>/,
    );
    expect(
      markup.match(/class="parent-info-tab-panel" hidden=""/g),
    ).toHaveLength(2);
    expect(markup).toContain(
      'Staff verify the pickup person’s identity in person',
    );
    expect(markup).toContain(
      'Return here to choose and confirm your countdown.',
    );
    expect(markup).not.toContain('origin=');
    expect(markup).toContain(
      mapConfirmed
        ? 'destination=34.05%2C-118.24'
        : 'destination=1+Sample+Lane%2C+Example+City%2C+CA+90000',
    );
  }
});

test('hides travel directions only after all linked children are picked up', () => {
  const sibling = createFamilyChild('sibling', {
    firstName: 'Taylor',
    lastName: 'Sample',
    classroom: '',
  });
  const completed = {
    child: familyChild,
    status: 'completed' as const,
    pickupTime: null,
  };
  const render = (pickupChildren: ParentPickupChild[]) =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <ParentView
          familyChildren={[familyChild, sibling]}
          pickupChildren={pickupChildren}
          pickupLocation={{ address: '1 Sample Lane' }}
          onSaveProfile={() => undefined}
          onArrive={() => undefined}
          onCancel={() => undefined}
          onSavePickupTime={() => undefined}
        />
      </LocaleProvider>,
    );
  const bothDone = render([completed, { ...completed, child: sibling }]);
  expect(bothDone).not.toContain('Check travel time in Google Maps');
  expect(bothDone).not.toContain('Route and location information');
  expect(bothDone).toContain('Staff verify the pickup person');
  for (const status of [undefined, 'arrived', 'collected'] as const) {
    expect(
      render([completed, { ...completed, child: sibling, status }]),
    ).toContain('Check travel time in Google Maps');
  }
  expect(render([completed])).toContain('Check travel time in Google Maps');
});

test('the family profile shows the running release without build metadata', () => {
  const html = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ParentView
        familyChildren={[]}
        pickupChildren={[]}
        profile={{ name: 'Sample', email: 'sample@example.test' }}
        showProfileInitially
        signedInEmail="sample@example.test"
        pickupLocation={{ address: '' }}
        onSaveProfile={() => undefined}
        onArrive={() => undefined}
        onCancel={() => undefined}
        onSavePickupTime={() => undefined}
      />
    </LocaleProvider>,
  );
  expect(html).toContain('当前版本 ' + version + '</p>');
  // The login sits right under the profile heading (owner, 2026-12-30).
  expect(html).toMatch(
    /<\/h2><p class="parent-account-email">登录账号 sample@example\.test<\/p>/,
  );
});

test('an archived day shows read-only family cards even with an active arrival or drop-off', () => {
  const roster = ['student-a', 'student-b'].map((id) =>
    createFamilyChild(id, { firstName: 'Sample', lastName: '', classroom: '' }),
  );
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <ParentView
        familyChildren={roster}
        pickupChildren={[
          {
            child: roster[0],
            awaitingCheckIn: true,
            status: undefined,
            pickupTime: null,
          },
          {
            child: roster[1],
            inSchool: true,
            status: 'arrived',
            pickupTime: null,
          },
        ]}
        pickupLock="locked"
        pickupLocation={{ address: '' }}
        onSaveProfile={() => undefined}
        onArrive={() => undefined}
        onCancel={() => undefined}
        onSavePickupTime={() => undefined}
        onSendDropoff={async () => {}}
        onCancelDropoff={async () => {}}
        onSaveDropoffMessage={async () => {}}
        onSavePickupMessage={async () => {}}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('Drop-off and pickup are closed');
  expect(markup).not.toContain('google.com/maps/dir/');
  expect(markup).not.toContain('You can still choose a manual countdown');
  expect(markup).not.toContain('Cancel arrival');
  expect(markup).not.toContain('pickup-time-picker');
  expect(markup).not.toContain('dropoff-time-panel');
  expect(markup).not.toContain('pickup-message-field');
});

test('travel time guidance keeps manual countdown available without a school address', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ParentView
        familyChildren={[]}
        pickupChildren={[]}
        pickupLocation={{ address: '' }}
        onSaveProfile={() => undefined}
        onArrive={() => undefined}
        onCancel={() => undefined}
        onSavePickupTime={() => undefined}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('园所尚未设置接领地址');
  expect(markup).toContain('您仍可手动选择倒计时');
  expect(markup).not.toContain('google.com/maps/dir/');
});

test('the linked family view can format names and addresses on mobile browsers without Array.at', () => {
  const at = vi.spyOn(Array.prototype, 'at').mockImplementation(() => {
    throw new TypeError('Array.at unavailable');
  });
  try {
    const child = createFamilyChild('synthetic', {
      firstName: 'Sample',
      lastName: 'Family Name',
      classroom: '',
    });
    expect(child.displayName).toBe('Sample N.');
    expect(child.initials).toBe('SN');
    expect(
      createFamilyChild('single', {
        firstName: 'Example',
        lastName: '',
        classroom: '',
      }).displayName,
    ).toBe('Example');
    expect(
      pickupAddressFields({ address: '1 Sample Lane, Example, CA 90000' })
        .state,
    ).toBe('CA');
  } finally {
    at.mockRestore();
  }
});

test('a preferred student name is shown while the display uses an abbreviation', () => {
  const child = createFamilyChild('sample', {
    firstName: 'Sample',
    lastName: 'English',
    preferredName: 'Sunny Lane',
    classroom: '',
  });
  expect(child.name).toBe('Sunny Lane');
  expect(child.displayName).toBe('Sunny L.');
  expect(
    createFamilyChild('sample', {
      firstName: 'Sample',
      lastName: 'English',
      preferredName: '',
      classroom: '',
    }).name,
  ).toBe('Sample English');
});

test.each([
  ['/preview', 'Screen previews', '页面预览'],
  ['/test', 'Test workspace', '联调测试工作台'],
  ['/login', 'Sign in', '登录'],
  ['/parent', 'Drop-off and pickup', '花朵送接'],
  ['/teacher', 'Teacher', '教师端'],
  ['/display', 'Attendance', '向日葵打卡'],
  ['/messages', 'Messaging is unavailable', '消息功能暂未开放'],
  ['/profile', 'Profile', '个人资料'],
  ['/admin', 'Admin', '管理端'],
  ['/not-found', 'Page not found', '找不到页面'],
])('renders both language versions of %s', (path, english, chinese) => {
  const englishMarkup = renderRoute(path);
  const chineseMarkup = renderRoute(path, 'zh-CN');
  // A playful heading starts with a decorative emoji (owner, 2026-12-28).
  const emoji = '(?:<span class="fun-emoji" aria-hidden="true">[^<]+</span>)?';
  expect(englishMarkup).toMatch(new RegExp(`<h1[^>]*>${emoji}${english}</h1>`));
  expect(englishMarkup).toContain('lang="zh-CN" aria-label="切换至中文"');
  expect(chineseMarkup).toMatch(new RegExp(`<h1[^>]*>${emoji}${chinese}</h1>`));
  expect(chineseMarkup).toContain('lang="en" aria-label="Switch to English"');
});

test.each([
  ['/teacher', 4],
  ['/parent', 4],
  ['/admin', 4],
])(
  '%s pairs the clock with the brand and keeps the toolbar for the settings',
  (path, buttons) => {
    const header = renderRoute(path)
      .split('<header class="site-header">')[1]
      .split('</header>')[0];
    const [brand, tools] = header.split(/<div class="header-tools"[^>]*>/);
    expect(brand).toContain('class="header-brand-row"');
    expect(brand).toMatch(/Sunflower Connect[\s\S]*class="device-clock"/);
    expect(tools).not.toContain('class="device-clock"');
    expect(tools.match(/<button /g)).toHaveLength(buttons);
    // All three choose a text size and a theme.
    expect(tools).toContain('font-size-toggle');
    expect(tools).toMatch(/theme-toggle" aria-label="Switch to dark theme"/);
  },
);

test.each(['/teacher', '/admin', '/', '/parent', '/login', '/profile'])(
  '%s shows the header controls as named icons with a tap hint',
  (path) => {
    const header = renderRoute(path)
      .split('<header class="site-header">')[1]
      .split('</header>')[0];
    expect(header).toContain('class="header-tools" data-icons=""');
    for (const name of [
      'Switch to 24-hour time',
      '切换至中文',
      'Text size: Standard. Switch to Large',
    ])
      expect(header).toContain(`aria-label="${name}"`);
    // Icons only: no 24h, English or Text: labels on the buttons.
    expect(header).not.toMatch(/>(24h|AM\/PM|English|中文|Text: Standard)</);
    expect(header).toContain('class="tool-hint" role="status"');
  },
);

test('the Chinese parent header includes the wording icon and labels each setting', () => {
  const header = renderRoute('/parent', 'zh-CN')
    .split('<header class="site-header">')[1]
    .split('</header>')[0];
  expect(header).toContain('data-icons=""');
  expect(header).toContain('aria-label="切换界面用语"');
  expect(header).toContain('aria-label="Switch to English"');
  expect(header).toContain('aria-label="字号：标准，切换为大"');
  expect(header).not.toContain('>English<');
});

test('the display has no app theme button', () => {
  expect(renderRoute('/display')).not.toContain('theme-toggle');
});

test('localizes the parent profile, TV roster and school settings', () => {
  expect(renderRoute('/parent', 'zh-CN')).not.toContain('添加孩子');
  expect(renderRoute('/parent', 'zh-CN')).toContain('个人资料');
  expect(renderRoute('/profile', 'zh-CN')).toContain('保存资料');
  expect(renderRoute('/profile', 'zh-CN')).toContain(
    '当前版本 ' + version + '</p>',
  );
  expect(renderRoute('/profile', 'en')).toContain(
    'Current version ' + version + '</p>',
  );
  expect(renderRoute('/parent', 'zh-CN')).not.toContain('当前版本');
  expect(renderRoute('/display', 'zh-CN')).toContain('待签到');
  expect(renderRoute('/teacher', 'zh-CN')).toContain('进入出勤');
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
    '/test',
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
      '/test',
      '/profile',
      '/login',
    ]) {
      expect(markup).not.toContain(`href="${path}"`);
    }
    expect(markup).not.toContain('Directory category');
    expect(markup).not.toContain('data:image/svg+xml');
  }
});

test('cloud admin loads only the account gate and keeps demo tools private', () => {
  for (const path of ['/admin', '/preview', '/test']) {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={[path]}>
        <LocaleProvider initialLocale="en">
          <App
            allowManagementPreviews={false}
            adminAccount={<p>Admin access</p>}
            previewOrigin="https://example.test"
          />
        </LocaleProvider>
      </MemoryRouter>,
    );
    expect(html).toContain(
      path === '/admin' ? 'Admin access' : 'Management preview is unavailable',
    );
    expect(html).not.toContain('Directory category');
  }
});

test('the shared preview host does not open the management routes directly', () => {
  for (const route of ['/admin', '/preview', '/login', '/profile', '/test']) {
    const markup = renderRoute(route, 'en', false);
    expect(markup).toContain('Management preview is unavailable');
    expect(markup).not.toContain('Directory category');
    expect(markup).not.toContain('data:image/svg+xml');
  }
});

test('exposes daily history only on the local admin route', () => {
  expect(renderRoute('/admin', 'zh-CN')).toContain('每日打卡');
  expect(renderRoute('/admin', 'zh-CN')).toContain('月度小结');
  expect(renderRoute('/admin', 'zh-CN')).toContain('导出 PDF');
  expect(renderRoute('/admin')).toContain('Attendance by student');
  expect(renderRoute('/admin', 'en', false)).not.toContain(
    'attendance-history',
  );
  expect(renderRoute('/admin', 'en', false)).not.toContain(
    'attendance-summary',
  );
  for (const route of ['/teacher', '/parent', '/display', '/test']) {
    expect(renderRoute(route)).not.toContain('attendance-history');
    expect(renderRoute(route)).not.toContain('attendance-summary');
    expect(renderRoute(route)).not.toContain('attendance-chart');
    expect(renderRoute(route)).not.toContain('Export PDF');
  }
});

test('shows the admin activity log with available punch times in newest-first order', () => {
  const date = '2026-12-17';
  const first = Date.parse(`${date}T17:00:00Z`);
  const mid = Date.parse(`${date}T19:00:00Z`);
  const latest = Date.parse(`${date}T20:00:00Z`);
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendanceActivity
        today={date}
        students={[{ id: 'sample', name: 'Sample Student' }]}
        attendanceByDay={{
          [date]: {
            sample: {
              firstClockInAt: first,
              clockInAt: latest,
              lastClockOutAt: mid,
            },
          },
        }}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('操作记录');
  expect(markup).toContain('搜索姓名');
  expect(
    [...markup.matchAll(/datetime="([^"]+)"/gi)].map((match) => match[1]),
  ).toEqual([latest, mid, first].map((time) => new Date(time).toISOString()));
  expect(markup).toContain('Sample Student');
  expect(renderRoute('/admin')).toContain('Activity log');
  for (const route of ['/parent', '/teacher', '/display', '/test']) {
    expect(renderRoute(route)).not.toContain('Activity log');
  }
});

test('admin activity retains the historical student name and deleted teacher name', () => {
  const date = '2026-12-17';
  const at = Date.parse(`${date}T20:00:00Z`);
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendanceActivity
        today={date}
        students={[]}
        viewerUid="sample-admin"
        managementEvents={[
          {
            kind: 'student-renamed',
            at,
            management: {
              id: 'rename',
              actorUid: 'sample-admin',
              subjectId: 'student',
              name: 'Sample New',
              previousName: 'Sample Old',
            },
          },
          {
            kind: 'teacher-deleted',
            at: at + 1000,
            management: {
              id: 'deleted',
              actorUid: 'sample-admin',
              subjectId: 'teacher',
              name: 'Sample Removed',
            },
          },
        ]}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('学生改名');
  expect(markup).toContain('Sample Old → Sample New');
  expect(markup).toContain('删除教师');
  expect(markup).toContain('Sample Removed');
  expect(markup).toContain('操作人');
  expect(markup.indexOf('Sample Removed')).toBeLessThan(
    markup.indexOf('Sample Old'),
  );
});

test('summarizes a leap month in the calendar and chart, counting each student once per day', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendanceHistory
        today="2028-02-29"
        students={[
          { id: 'avery', name: 'Avery Lane', classroom: '' },
          { id: 'casey', name: 'Casey Rivers', classroom: '' },
        ]}
        attendanceByDay={{
          '2028-02-27': { casey: { parentCollectedAt: 5000 } },
          '2028-02-28': { avery: { firstClockInAt: 1000, clockInAt: 2000 } },
          '2028-02-29': {
            avery: { clockInAt: 3000 },
            casey: { clockInAt: 4000 },
          },
          '2028-03-01': { casey: { clockInAt: 5000 } },
        }}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('February 2028');
  expect(markup).toMatch(/datetime="2028-02-27">27<\/time><\/button>/i);
  expect(markup).toMatch(/datetime="2028-02-28">28<\/time><\/button>/i);
  expect(markup).toMatch(/datetime="2028-02-29">29<\/time><\/button>/i);
  expect(markup).not.toContain('Monthly attendance total');
  expect(markup).not.toContain('means no record');
  expect(markup).not.toContain('2028-03-01');
  const chart = markup.slice(markup.indexOf('id="attendance-chart"'));
  // Each bar's name selects that student in the report filter.
  expect(chart).toMatch(
    /class="attendance-bar-name"[^>]*>Avery Lane<\/button><span class="attendance-bar-count"><span class="attendance-bar-stat">Attended 2 days<\/span><span class="attendance-bar-absent"> · <span class="attendance-bar-stat">absent 1<\/span><\/span>/,
  );
  expect(chart).toMatch(
    /class="attendance-bar-name"[^>]*>Casey Rivers<\/button><span class="attendance-bar-count"><span class="attendance-bar-stat">Attended 1 day<\/span><span class="attendance-bar-absent"> · <span class="attendance-bar-stat">absent 2<\/span><\/span>/,
  );
});

test('individual attendance shows a static student name, calendar, chart and daily details in order', () => {
  const students = [{ id: 'sample', name: 'Sample Student', classroom: '' }];
  const programs = new Map([['sample', { regular: true, weekend: true }]]);
  const report = summarizeAttendanceMonth(
    '2026-12',
    '2026-12-12',
    {},
    students,
    'en',
    undefined,
    programs,
  );
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendanceMonthSummary
        report={report}
        day="2026-12-12"
        students={students}
        selectedStudentId="sample"
        programs={programs}
        onSelectStudent={() => {}}
        onSelectDay={() => {}}
        onBrowseMonth={() => {}}
      >
        <div id="attendance-history">Daily attendance details</div>
      </AttendanceMonthSummary>
    </LocaleProvider>,
  );
  expect(markup).toContain('data-view="student"');
  expect(markup).toContain('Individual monthly attendance');
  expect(markup).toMatch(
    /class="attendance-bar-student">Sample Student<span[^>]*data-program="both">Regular \+ weekend<\/span>/,
  );
  expect(markup).not.toContain('class="attendance-bar-name"');
  expect(markup.indexOf('class="attendance-calendar-pane"')).toBeLessThan(
    markup.indexOf('id="attendance-chart"'),
  );
  expect(markup.indexOf('id="attendance-chart"')).toBeLessThan(
    markup.indexOf('id="attendance-history"'),
  );
});

test('marks weekends by colour, shows closures as holidays and shows one class of students at a time', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendanceHistory
        today="2026-12-12"
        students={[
          { id: 'avery', name: 'Avery Lane', classroom: '' },
          { id: 'rowan', name: 'Rowan Park', classroom: '' },
          { id: 'casey', name: 'Casey Rivers', classroom: '' },
        ]}
        attendanceByDay={{ '2026-12-05': { avery: { clockInAt: 1000 } } }}
        dayMark={(day) =>
          day === '2026-12-05'
            ? { kind: 'weekend', name: '周末班' }
            : day === '2026-12-06'
              ? { kind: 'closed', name: '周日闭园' }
              : day === '2026-12-08'
                ? { kind: 'closed', name: '冬假' }
                : day === '2026-12-09'
                  ? { kind: 'holiday', name: '冬令营' }
                  : undefined
        }
        programs={
          new Map([
            ['casey', { regular: false, weekend: true }],
            ['rowan', { regular: true, weekend: true }],
          ])
        }
      />
    </LocaleProvider>,
  );
  const cell = (day: string) => {
    const start = markup.lastIndexOf(
      '<button',
      markup.indexOf(`dateTime="${day}"`),
    );
    return markup.slice(start, markup.indexOf('</button>', start));
  };
  expect(cell('2026-12-05')).toContain('data-mark="weekend"');
  expect(cell('2026-12-05')).not.toContain('attendance-calendar-mark');
  // A closure on a Sunday takes the weekend colour and no holiday text.
  expect(cell('2026-12-06')).toContain('data-mark="weekend"');
  expect(cell('2026-12-06')).toContain('闭园：周日闭园');
  expect(cell('2026-12-06')).not.toContain('attendance-calendar-mark');
  expect(cell('2026-12-08')).toContain('data-mark="holiday"');
  expect(cell('2026-12-08')).toContain('闭园：冬假');
  expect(cell('2026-12-08')).toContain('>假期</small>');
  expect(cell('2026-12-09')).toContain('data-mark="holiday"');
  expect(cell('2026-12-09')).toContain('假期班：冬令营');
  expect(markup).toContain('<li data-mark="weekend">周末班</li>');
  expect(markup).toContain(
    '<li data-mark="holiday">假期（闭园日或假期班）</li>',
  );
  expect(markup).not.toContain('data-mark="closed"');
  expect(markup).not.toContain('闭园日</li>');
  const chart = markup.slice(markup.indexOf('id="attendance-chart"'));
  // All students: a Regular / Weekend switch, starting on the regular class.
  expect(chart).toContain('aria-pressed="true">常规班（2）</button>');
  expect(chart).toContain('aria-pressed="false">周末班（1）</button>');
  const bars = chart.slice(chart.indexOf('class="attendance-bars"'));
  expect(bars).toContain('Avery Lane');
  expect(bars).toContain('Rowan Park');
  expect(bars).not.toContain('Casey Rivers');
  // Attended days split by kind: regular always, weekend only when attended.
  const avery = bars.slice(
    bars.indexOf('Avery Lane'),
    bars.indexOf('</li>', bars.indexOf('Avery Lane')),
  );
  expect(avery).toContain('出勤 1 天');
  expect(avery).toContain('data-kind="regular"');
  expect(avery).toContain('常规出勤 0 / 14 天');
  expect(avery).toContain('data-kind="weekend"');
  expect(avery).toContain('周末出勤 1 / 1 天');
  expect(avery).not.toContain('data-kind="holiday"');
  expect(bars).not.toContain('应');
  expect(bars).toMatch(
    /Avery Lane<span[^>]*data-program="regular">常规班<\/span>/,
  );
  expect(bars).toMatch(
    /Rowan Park<span[^>]*data-program="both">常规班 \+ 周末班<\/span>/,
  );
});

test('lists every student status for the selected day and preserves the first check-in', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendanceHistory
        today="2026-12-12"
        minimumDay="2026-11-01"
        students={[
          { id: 'avery', name: 'Avery Lane', classroom: '' },
          { id: 'rowan', name: 'Rowan Park', classroom: '' },
          { id: 'casey', name: 'Casey Rivers', classroom: '' },
        ]}
        attendanceByDay={{
          '2026-12-11': { casey: { clockInAt: 1000 } },
          '2026-12-12': {
            avery: { clockInAt: 2000, firstClockInAt: 1000 },
            rowan: { parentCollectedAt: 1000 },
          },
        }}
        programs={
          new Map([
            ['casey', { regular: false, weekend: true }],
            ['rowan', { regular: true, weekend: true }],
          ])
        }
      />
    </LocaleProvider>,
  );
  // The student filter lists everyone; the check-in list must not.
  const details = markup
    .slice(
      markup.indexOf('id="attendance-history"'),
      markup.indexOf('id="attendance-chart"'),
    )
    .replace(/<select>.*?<\/select>/g, '');
  // The student filter sits above the bar chart, not in the day details.
  const chart = markup.slice(markup.indexOf('id="attendance-chart"'));
  expect(chart.indexOf('history-student')).toBeGreaterThan(-1);
  expect(chart.indexOf('history-student')).toBeLessThan(
    chart.indexOf('attendance-bars'),
  );
  expect(chart.indexOf('history-month')).toBeLessThan(
    chart.indexOf('attendance-bars'),
  );
  expect(chart).toContain(
    '<option value="2026-12" selected="">December 2026</option>',
  );
  // The PDF export offers each month and every month to date, and stays
  // disabled until one of them is chosen.
  const scopeStart = markup.indexOf('attendance-export-scope');
  const exportScope = markup.slice(
    scopeStart,
    markup.indexOf('</select>', scopeStart),
  );
  expect(exportScope).toContain('<option value="2026-12">');
  expect(exportScope).toContain(
    '<option value="all">All months to date</option>',
  );
  expect(exportScope).toContain(
    '<option value="" disabled="" selected="">Choose months to export</option>',
  );
  const exportButton = markup.slice(
    markup.indexOf('</select>', scopeStart),
    markup.indexOf('</button>', scopeStart),
  );
  expect(exportButton).toContain('disabled=""');
  expect(exportButton).toContain('Export PDF');
  // The day lists every student: a parent note alone is not a check-in.
  expect(details).toContain('1 attended');
  expect(details).toContain('2 absent');
  expect(details).toMatch(
    /data-status="in">.*?Avery Lane.*?Checked in.*?dateTime="1970-01-01T00:00:01.000Z"/,
  );
  expect(details).toMatch(/data-status="absent">.*?Casey Rivers.*?Absent/);
  expect(details).toMatch(/data-status="absent">.*?Rowan Park.*?Absent/);
  expect(details).toMatch(
    /Avery Lane<\/button><span[^>]*data-program="regular">Regular<\/span>/,
  );
  expect(details).toMatch(
    /Casey Rivers<\/button><span[^>]*data-program="weekend">Weekend<\/span>/,
  );
  expect(details).toMatch(
    /Rowan Park<\/button><span[^>]*data-program="both">Regular \+ weekend<\/span>/,
  );
});

test('the standalone parent preview displays only the student linked to its sample account', () => {
  const parent = renderRoute('/parent');
  expect(parent.match(/class="dropoff-time-panel"/g)).toHaveLength(1);
  expect(parent).not.toContain('Pickup countdown');
  expect(parent).toContain('Avery Lane');
  for (const name of [
    'Blair Oak',
    'Finley Brooks',
    'Harper Shaw',
    'River Keen',
  ]) {
    expect(parent).not.toContain(name);
  }
});

test('puts the family illustration in the pickup heading and omits it from the workbench', () => {
  const parent = renderRoute('/parent');
  const headingStart = parent.indexOf('class="pickup-hero parent-pickup-hero"');
  const headingEnd = parent.indexOf('</section>', headingStart);
  const pickupHeading = parent.slice(headingStart, headingEnd);
  expect(pickupHeading).toContain('Drop-off and pickup');
  expect(pickupHeading).toContain('class="parent-pickup-illustration"');
  expect(renderRoute('/test')).not.toContain('parent-pickup-illustration');
});

test('renders three caregivers with five authorized children each alongside teacher and TV', () => {
  const workspace = renderRoute('/test');
  expect(workspace).toContain(
    'id="test-parent" class="test-pane parent-shell" aria-label="Parent 1"',
  );
  expect(workspace).toContain(
    'id="test-parent-2" class="test-pane parent-shell" aria-label="Parent 2"',
  );
  expect(workspace).toContain(
    'id="test-parent-3" class="test-pane parent-shell" aria-label="Parent 3"',
  );
  expect(workspace).toContain(
    'id="test-teacher" class="test-pane teacher-shell" aria-label="Teacher"',
  );
  expect(workspace).toContain(
    'id="test-display" class="test-pane" aria-label="TV"',
  );
  expect(workspace).toContain('Continue to attendance');
  expect(workspace).not.toContain('Confirm countdown');
  expect(workspace).toContain('Time remaining for Casey R.');
  expect(workspace).toContain('Reset test data');
  expect(workspace.match(/<h1\b/g)).toHaveLength(1);
  const first = workspace.slice(
    workspace.indexOf('id="test-parent"'),
    workspace.indexOf('id="test-parent-2"'),
  );
  const second = workspace.slice(
    workspace.indexOf('id="test-parent-2"'),
    workspace.indexOf('id="test-parent-3"'),
  );
  const third = workspace.slice(
    workspace.indexOf('id="test-parent-3"'),
    workspace.indexOf('id="test-teacher"'),
  );
  expect(first).toContain('Jordan Lane');
  expect(second).toContain('Taylor Oak');
  expect(third).toContain('Alex Chen');
  for (const view of [first, second, third]) {
    expect(view).not.toContain('Add child');
    expect(view).not.toContain('Remove child');
    expect(view).toContain('Profile');
    expect(view).not.toContain('Select child');
    // Check-in shows only as a tag, never a status line (owner,
    // 2026-12-30).
    expect(view).not.toContain('parent-dropoff-status');
    expect(view).not.toContain('Not checked in');
    expect(view).toContain('>Drop-off</button>');
    expect(view).toContain('>Pickup</button>');
    expect(view).toContain('aria-pressed="true"');
  }
  const ids = Array.from(
    workspace.matchAll(/\sid="([^"]+)"/g),
    (match) => match[1],
  );
  expect(new Set(ids).size).toBe(ids.length);
  expect(renderRoute('/admin')).toContain('href="/test"');
  expect(renderRoute('/parent')).not.toContain('Reset test data');
});

test('the admin panel provides separate role codes and an address for the TV', () => {
  const admin = renderRoute('/admin');
  expect(admin.match(/data:image\/svg\+xml/g)).toHaveLength(2);
  expect(admin).toContain('alt="Teacher QR code"');
  expect(admin).toContain('alt="Parent QR code"');
  expect(admin).toContain('Print PDF user guides');
  for (const path of ['/teacher', '/parent', '/display']) {
    expect(admin).toContain(`href="http://192.0.2.10:4173${path}"`);
  }
});

test('the printed role guides contain separate bilingual parent and teacher instructions and current addresses', () => {
  const origin = new URL('https://daycare.example.test:8443');
  for (const locale of ['en', 'zh-CN'] as const) {
    const markup = renderToStaticMarkup(
      <RoleAccessGuide origin={origin} locale={locale} onPrint={() => {}} />,
    );
    expect(markup.match(/class="guide-sheet"/g)).toHaveLength(2);
    expect(markup.match(/data:image\/svg\+xml/g)).toHaveLength(2);
    expect(markup).toContain('href="https://daycare.example.test:8443/parent"');
    expect(markup).toContain(
      'href="https://daycare.example.test:8443/teacher"',
    );
    expect(markup).not.toContain(
      'href="https://daycare.example.test:8443/display"',
    );
    expect(markup).toContain('Parent pickup guide');
    expect(markup).toContain('家长接领使用说明');
    expect(markup).toContain('Teacher pickup and attendance guide');
    expect(markup).toContain('教师接领与出勤使用说明');
    expect(markup).toContain('verify the pickup person in person');
    expect(markup).toContain('当面核验接领人的身份');
    const [, parent, teacher] = markup.split('class="guide-sheet"');
    expect(parent).not.toContain('Display voice announcements');
    expect(teacher).toContain('Display voice announcements');
    expect(teacher).toContain('显示屏语音播报');
  }
});

test('the administrator manual renders English and Chinese together', () => {
  for (const locale of ['en', 'zh-CN'] as const) {
    const markup = renderToStaticMarkup(
      <LocaleProvider initialLocale={locale}>
        <AdminManual />
      </LocaleProvider>,
    );
    expect(markup).toContain('Administrator guide');
    expect(markup).toContain('管理员使用手册');
    expect(markup).toContain('Parent guide');
    expect(markup).toContain('家长使用手册');
    expect(markup).toContain('Teacher guide');
    expect(markup).toContain('教师使用手册');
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

test('puts arrivals and the shortest pickup countdowns first on the 12-student TV board', () => {
  const workspace = renderRoute('/test');
  const markup = workspace.slice(workspace.indexOf('id="test-display"'));
  const statuses = Array.from(
    markup.matchAll(/<li class="tv-student" data-status="([^"]+)"/g),
    (match) => match[1],
  );
  expect(statuses).toEqual([
    'awaitingClockOut',
    ...Array(5).fill('checkedIn'),
    ...Array(2).fill('pickedUp'),
  ]);
  expect(
    markup.match(/class="tv-absent-student" data-status="notArrived"/g),
  ).toHaveLength(4);
  expect(markup.indexOf('class="tv-absent-group"')).toBeGreaterThan(
    markup.lastIndexOf('class="tv-student"'),
  );
  const names = Array.from(
    markup.matchAll(/<strong class="tv-student-name">([^<]+)<\/strong>/g),
    (match) => match[1],
  );
  expect(names.slice(0, 4)).toEqual([
    'Rowan P.',
    'Harper S.',
    'Finley B.',
    'Casey R.',
  ]);
  expect(markup).not.toContain('TV display');
  expect(markup).not.toContain('Pickup queue');
  expect(markup).toContain('Rowan P.');
  expect(markup).toContain('Pickup arrived');
  expect(markup).not.toContain('Rowan Park');
  expect(markup).toContain(
    'class="tv-absent-student" data-status="notArrived">Avery Lane</li>',
  );
  expect(markup).toContain('Time remaining for Casey R.');
  expect(markup).not.toContain('Casey Rivers');
  expect(markup).not.toContain('Sunflower Room');
  expect(markup).not.toContain('School address');
  expect(markup).not.toContain('<button');
});

test('a standalone TV preview starts with the complete roster awaiting check-in', () => {
  const markup = renderRoute('/display');
  expect(
    markup.match(/<li class="tv-absent-student" data-status="notArrived"/g),
  ).toHaveLength(12);
  expect(markup).not.toContain('class="tv-student"');
  expect(markup).toContain(
    'class="tv-absent-heading">Awaiting check-in <strong>12</strong>',
  );
  expect(markup).toContain('>Avery Lane</li>');
  expect(markup).toContain('>Rowan Park</li>');
  expect(markup).not.toContain('Pickup arrived');
  expect(markup).toContain('data-tv-size="normal"');
  expect(markup).toContain('data-tv-fit="auto"');
  expect(markup).toContain('Text size: Standard. Switch to Large');
  // The display's controls are icons with names (owner, 2026-12-29).
  expect(markup).toContain('tv-icon-button');
  expect(markup).toContain('aria-label="切换至中文"');
  expect(markup).toContain('class="tool-hint"');
  expect(markup).toContain('Screen settings');
  expect(markup).toContain('aria-controls="tv-screen-settings"');
  expect(markup).toMatch(/id="tv-screen-settings"[^>]*hidden/);
  expect(markup).toContain('Safe margins');
  expect(markup).toContain('Fill width');
  expect(markup).toContain('Switch to 24-hour time');
  expect(markup).toContain('Hide seconds');
  expect(markup).toContain('Dark theme');
  expect(markup).toMatch(
    /class="device-clock"[^>]*><span>[^<]+<\/span><strong>\d{1,2}:\d{2}:\d{2} [AP]M<\/strong>/,
  );
  expect(renderRoute('/parent')).not.toContain('Hide seconds');
  expect(markup).toContain('language-toggle');
});

test('offers the school address editor only on the admin page', () => {
  expect(renderRoute('/teacher')).not.toContain('School settings');
  expect(renderRoute('/teacher')).not.toContain('Save address');
  expect(renderRoute('/admin')).toContain('School address');
  expect(renderRoute('/admin')).toContain('Save address');
  expect(renderRoute('/parent')).not.toContain('Save address');
});

test('the display never calls a student absent, even during school hours', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendanceDisplay
        roster={[{ id: 'casey', displayName: 'Casey R.' }]}
        records={{}}
        arrivals={[]}
        upcoming={[]}
        absenceWindow={{
          hours: { openingTime: '00:00', closingTime: '23:59' },
          onLeave: new Set(),
        }}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('待签到 <strong>1</strong>');
  expect(markup).toContain('aria-label="待签到学生"');
  expect(markup).not.toContain('缺席');
});

test('moves a normally checked-in student out of the absent section and updates the totals', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendanceDisplay
        roster={[
          { id: 'casey', displayName: 'Casey R.' },
          { id: 'avery', displayName: 'Avery L.' },
        ]}
        records={clockInChild({}, 'avery', 1000)}
        arrivals={[]}
        upcoming={[]}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('data-status="checkedIn">已签到 <strong>1</strong>');
  expect(markup).toContain(
    'data-status="notArrived">待签到 <strong>1</strong>',
  );
  const rows = Array.from(
    markup.matchAll(
      /class="tv-student" data-status="([^"]+)"><strong[^>]*>([^<]+)/g,
    ),
    (match) => match.slice(1),
  );
  expect(rows).toEqual([['checkedIn', 'Avery L.']]);
  expect(markup).toContain(
    'class="tv-absent-student" data-status="notArrived">Casey R.',
  );
});

test('the TV shows the expected pickup relationship and switches to the actual arrival', () => {
  const child = { id: 'test-plan', displayName: 'Avery L.' };
  const now = Date.now();
  const render = (arrived: boolean, locale: Locale = 'zh-CN') =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale={locale}>
        <AttendanceDisplay
          roster={[child]}
          records={{ [child.id]: { clockInAt: now - 300000 } }}
          arrivals={
            arrived
              ? [
                  {
                    child,
                    arrivedAt: new Date(now),
                    relationship: {
                      relationship: 'mother',
                      relationshipNote: '',
                    },
                  },
                ]
              : []
          }
          upcoming={[
            {
              child,
              expectedAt: new Date(now + 300000),
              relationship: { relationship: 'father', relationshipNote: '' },
            },
          ]}
        />
      </LocaleProvider>,
    );
  expect(render(false)).toContain('预计接领人：爸爸');
  expect(render(false, 'en')).toContain('Pickup: Father');
  expect(render(false)).toContain('role="timer"');
  const arrival = render(true);
  expect(arrival).toContain('妈妈已到园');
  expect(arrival).not.toContain('预计接领人');
  expect(arrival).not.toContain('role="timer"');
});

test('the compact absent group preserves full detail for children who need pickup attention', () => {
  const arriving = { id: 'arrival', displayName: 'Sample T.' };
  const renderAbsentName = vi.fn(() => 'Sample Absent');
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendanceDisplay
        roster={[
          { id: 'absent', displayName: 'Sample A.' },
          { id: 'estimated', displayName: 'Sample E.' },
        ]}
        records={{}}
        arrivals={[{ child: arriving, arrivedAt: new Date() }]}
        upcoming={[
          {
            child: { id: 'estimated', displayName: 'Sample E.' },
            expectedAt: new Date(Date.now() + 300_000),
          },
        ]}
        renderAbsentName={renderAbsentName}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain(
    'class="tv-student" data-status="needsCheckIn"><strong class="tv-student-name">Sample E.',
  );
  expect(markup).toContain('Time remaining for Sample E.');
  expect(markup).toContain(
    'class="tv-student" data-status="notArrived"><strong class="tv-student-name">Sample T.',
  );
  expect(markup).toContain('Pickup arrived');
  expect(markup).toContain(
    'class="tv-absent-student" data-status="notArrived">Sample Absent',
  );
  expect(renderAbsentName).toHaveBeenCalledExactlyOnceWith({
    id: 'absent',
    displayName: 'Sample A.',
  });
});

test('the TV shows confirmed names and attendance while pickup data is still loading', () => {
  const roster = [
    { id: 'casey', displayName: 'Casey R.' },
    { id: 'avery', displayName: 'Avery L.' },
  ];
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <AttendanceDisplay
        roster={roster}
        records={clockInChild({}, 'avery', 1000)}
        arrivals={[]}
        upcoming={[]}
        confirmedAttendance={new Set(['avery'])}
        attendanceTimes={new Map()}
        syncStatus="loading"
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('正在同步出勤和接领信息');
  expect(markup).toContain('已确认的出勤统计');
  // The headcount covers every active student, even while some are loading.
  expect(markup).toMatch(
    /<li data-status="all">全部学员(?:<!-- -->)? (?:<!-- -->)?<strong>2<\/strong><\/li>/,
  );
  expect(markup).toMatch(/data-status="checkedIn"><strong[^>]*>Avery L\./);
  expect(markup).toMatch(/data-status="loading"><strong[^>]*>Casey R\./);
  expect(markup).not.toMatch(/<li class="tv-student" data-status="notArrived"/);
  expect(markup).not.toContain('class="tv-absent-group"');
  expect(markup).not.toContain('最新签到');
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
  expect(teacher).not.toContain('Sign out');
  expect(teacher).not.toContain('Pickup queue');
  expect(teacher).not.toContain('teacher-attendance-view');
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

test('admin preview separates pickup, attendance and management into navigable views', () => {
  const admin = renderRoute('/admin');
  const navigation = admin.match(
    /<nav class="admin-views"[\s\S]*?<\/nav>/,
  )?.[0];
  // Check the names and pressed state independently of the decorative paths.
  expect(navigation).not.toContain('<select');
  const views = [
    ...(navigation?.matchAll(/<button([^>]*)>(.*?)<\/button>/g) ?? []),
  ].map(([, attributes, body]) => ({
    name: body.replace(/<[^>]+>/g, ''),
    pressed: attributes.includes('aria-pressed="true"'),
  }));
  expect(views.filter((view) => view.pressed).map((view) => view.name)).toEqual(
    ['Drop-off and pickup'],
  );
  expect(views.map((view) => view.name)).toEqual([
    'School settings',
    'Attendance',
    'Drop-off and pickup',
    'Directory',
    'Reports',
    'Activity log',
  ]);
  const tools = admin.match(/<nav class="admin-tools"[\s\S]*?<\/nav>/)?.[0];
  expect(
    [...(tools?.matchAll(/<button[^>]*>([^<]+)<\/button>/g) ?? [])].map(
      (match) => match[1],
    ),
  ).toEqual(['Print role links', 'Guide']);
  // One school: no school selector between the tools and the views.
  expect(admin).not.toContain('admin-school-select');
  expect(admin.indexOf('class="admin-tools"')).toBeLessThan(
    admin.indexOf('class="admin-views"'),
  );
  expect(admin).toContain('>Print role links</button>');
  expect(admin).toMatch(
    /<div hidden=""><section class="panel attendance-panel"/,
  );
});

test('admin attendance orders confirmation, first check-in and repeat check-in actions', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendancePanel
        roster={[
          { id: 'done', name: 'Sample Done', classroom: '' },
          { id: 'absent', name: 'Sample Absent', classroom: '' },
          { id: 'present', name: 'Sample Present', classroom: '' },
          { id: 'returning', name: 'Sample Returning', classroom: '' },
        ]}
        records={{
          present: { clockInAt: 1000 },
          returning: { clockInAt: 3000, lastClockOutAt: 2000 },
          done: {
            clockInAt: 1000,
            clockOut: { at: 2000, method: 'manual' },
          },
        }}
        today="2026-01-01"
        onClockIn={() => {}}
        onClockOut={() => {}}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('Confirm pickup and clock out Sample Present');
  expect(markup).not.toContain('Confirm pickup and clock out Sample Absent');
  expect(markup).not.toContain('Confirm pickup and clock out Sample Done');
  expect(markup).toContain(
    'aria-haspopup="dialog" aria-label="Clock in Sample Absent"',
  );
  expect(
    Array.from(markup.matchAll(/<h3>([^<]+)<\/h3>/g), (match) => match[1]),
  ).toEqual([
    'Sample Present',
    'Sample Returning',
    'Sample Absent',
    'Sample Done',
  ]);
});

test('parent pickup actions reopen only after the completed request is verified against a new check-in', () => {
  const completed = { status: 'completed' as const, requestId: 'request-a' };
  const checkedIn = { clockInAt: 1000 };
  const pickedUp = {
    clockInAt: 1000,
    clockOut: { at: 2000, method: 'manual' as const },
  };
  expect(parentPickupStatus(completed, pickedUp, 'request-a')).toBe(
    'completed',
  );
  expect(parentPickupStatus(undefined, pickedUp, undefined)).toBe('completed');
  expect(parentPickupStatus(completed, checkedIn, undefined)).toBe('completed');
  expect(parentPickupStatus(completed, checkedIn, 'request-b')).toBe(
    'completed',
  );
  expect(parentPickupStatus(completed, checkedIn, 'request-a')).toBeUndefined();
  expect(
    parentPickupStatus({ status: 'arrived' }, checkedIn, 'request-a'),
  ).toBe('arrived');
});

test('omits the daily attendance reset button from the admin roster', () => {
  const admin = renderRoute('/admin');
  expect(admin).toContain('aria-label="Attendance roster"');
  expect(admin).not.toContain('Reset today’s attendance');
  expect(admin).not.toContain('Confirm reset');
  for (const route of ['/parent', '/teacher', '/display', '/test']) {
    expect(renderRoute(route)).not.toContain('Reset today’s attendance');
  }
});

test('each expected pickup card names the submitting guardian relationship before and after the countdown', () => {
  const [plan] = createDemoPickupPlans();
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <PickupBoard
        queue={[]}
        upcoming={[
          {
            ...plan,
            relationship: { relationship: 'father', relationshipNote: '' },
          },
          {
            child: { ...plan.child, id: 'sample-b', name: 'Sample B' },
            expectedAt: new Date(0),
            relationship: { relationship: 'other', relationshipNote: '舅舅' },
          },
          {
            child: { ...plan.child, id: 'sample-c', name: 'Sample C' },
            expectedAt: plan.expectedAt,
          },
        ]}
      />
    </LocaleProvider>,
  );
  const cards = markup.split('<li class="pickup-card">').slice(1);
  expect(cards).toHaveLength(3);
  expect(cards[0]).toContain('预计接领 · 爸爸');
  expect(cards[1]).toContain('预计接领 · 舅舅');
  expect(cards[2]).toContain('预计接领 · 家长');
});

test('offers either make-up check-in or confirmed pickup on a countdown card with missing check-in', () => {
  const teacher = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <PickupBoard
        queue={createDemoPickups()}
        upcoming={createDemoPickupPlans()}
        makeUpCheckIn={{
          ids: new Set(['casey', 'rowan']),
          onCheckIn: () => {},
        }}
        pickupClockOut={{ records: {}, onClockOut: () => {} }}
      />
    </LocaleProvider>,
  );
  expect(teacher).toContain('Expected pickups');
  expect(teacher).toContain('Time remaining for Casey Rivers');
  expect(teacher).toContain('Confirm Casey Rivers is at school and check in');
  expect(teacher).toContain('Confirm pickup and clock out Casey Rivers');
  expect(teacher).toContain('Confirm Rowan Park is at school and check in');
  expect(teacher).not.toContain('Confirm pickup and clock out Rowan Park');
  expect(teacher).not.toContain('Time remaining for Rowan Park');
  expect(teacher).not.toContain('Mark ready');
  expect(teacher).not.toContain('Complete demo pickup');
});

test('teacher pickup groups start expanded without changing the admin board', () => {
  const renderBoard = (collapsible: boolean) =>
    renderToStaticMarkup(
      <LocaleProvider initialLocale="en">
        <PickupBoard
          queue={createDemoPickups()}
          upcoming={createDemoPickupPlans()}
          collapsible={collapsible}
        />
      </LocaleProvider>,
    );
  const teacher = renderBoard(true);
  expect(
    teacher.match(
      /<details class="board-section board-section-collapsible" open="">/g,
    ),
  ).toHaveLength(2);
  expect(teacher).toContain('Pickup arrivals');
  expect(teacher).toContain('Expected pickups');
  expect(renderBoard(false)).not.toContain('board-section-collapsible');
});

test('offers pickup confirmation for checked-in children with planned or registered pickups', () => {
  const now = Date.now();
  const avery = createFamilyChild('avery', {
    firstName: 'Avery',
    lastName: 'Lane',
    classroom: '',
  });
  const casey = createFamilyChild('casey', {
    firstName: 'Casey',
    lastName: 'Rivers',
    classroom: '',
  });
  const river = createFamilyChild('river', {
    firstName: 'River',
    lastName: 'Keen',
    classroom: '',
  });
  const [arrival] = createDemoPickups();
  if (!arrival) throw new Error('Expected a demo arrival');
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <PickupBoard
        queue={[arrival]}
        upcoming={[
          { child: avery, expectedAt: new Date(now - 1_000) },
          { child: casey, expectedAt: new Date(now + 60_000) },
          { child: river, expectedAt: new Date(now + 5 * 60_000) },
        ]}
        pickupClockOut={{
          records: {
            avery: { clockInAt: now - 60_000 },
            casey: { clockInAt: now - 60_000 },
            [arrival.child.id]: { clockInAt: now - 60_000 },
          },
          onClockOut: () => {},
        }}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain(
    'aria-label="Confirm pickup and clock out Avery Lane"',
  );
  expect(markup).toContain(
    'aria-label="Confirm pickup and clock out Rowan Park"',
  );
  expect(markup).toContain('Confirm pickup and clock out Casey Rivers');
  expect(markup).not.toContain('Confirm pickup and clock out River Keen');
  expect(markup).not.toContain('Has Avery Lane been picked up?');
});

test('the pickup queue shows the pending action and removes only the server-confirmed visit', () => {
  const [arrived] = createDemoPickups();
  const [returning] = createDemoPickupPlans();
  if (!arrived || !returning) throw new Error('Expected demo pickups.');

  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <PickupBoard
        queue={[arrived]}
        upcoming={[
          returning,
          { child: familyChild, expectedAt: new Date(300_000) },
        ]}
        pickupClockOut={{
          records: {
            [arrived.child.id]: { clockInAt: 1_000 },
            [returning.child.id]: { clockInAt: 2_000 },
            [familyChild.id]: { clockInAt: 1_000 },
          },
          onClockOut: () => {},
          pendingActions: new Map([[arrived.child.id, 'out']]),
          confirmedClockOuts: new Map([
            [returning.child.id, 1_000],
            [familyChild.id, 1_000],
          ]),
        }}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('Saving clock-out…');
  expect(markup).toContain(arrived.child.name);
  expect(markup).not.toContain(
    `Confirm pickup and clock out ${arrived.child.name}`,
  );
  expect(markup).toContain(
    `Confirm pickup and clock out ${returning.child.name}`,
  );
  expect(markup).not.toContain(familyChild.name);
});

test('shows attendance filters and uses the TV order for teacher cards', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TeacherAttendance
        roster={[
          { id: 'absent', name: 'Absent Student' },
          { id: 'done', name: 'Picked Up Student' },
          { id: 'present', name: 'Present Student' },
        ]}
        records={{
          done: {
            clockInAt: 1,
            handoffAt: 2,
            clockOut: { at: 2, method: 'manual' },
          },
          present: { clockInAt: 1 },
        }}
        arrivals={[]}
        upcoming={[]}
        onClockIn={() => {}}
        onClockOut={() => {}}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('aria-pressed="true">全部 <strong>3</strong>');
  expect(markup).toMatch(/data-status="checkedIn" aria-pressed="false">已签到/);
  expect(markup).toMatch(/data-status="pickedUp" aria-pressed="false">已接走/);
  // Teachers see awaiting check-in, never absent (owner, 2026-12-29).
  expect(markup).toMatch(
    /data-status="notArrived" aria-pressed="false">待签到/,
  );
  expect(markup).not.toContain('缺席');
  expect(
    markup.match(/<li class="teacher-student" data-status="[^"]+"/g),
  ).toEqual([
    '<li class="teacher-student" data-status="checkedIn"',
    '<li class="teacher-student" data-status="pickedUp"',
    '<li class="teacher-student" data-status="notArrived"',
  ]);
  expect(markup).toContain('aria-label="确认接领并为 Present Student 签退"');
  expect(markup).toContain('确认接领并签退');
  expect(markup).toContain(
    'aria-haspopup="dialog" aria-label="签到 Absent Student"',
  );
  expect(markup).toContain(
    'aria-haspopup="dialog" aria-label="再次签到 Picked Up Student"',
  );
  expect(markup).not.toContain('确定为 Picked Up Student 再次签到吗？');
  expect(markup).not.toContain('确认接领并为 Absent Student 签退');
  expect(markup).not.toContain('确认接领并为 Picked Up Student 签退');
});

test('pickup board hides signed-out students even if pickup feeds are stale', () => {
  const completed = createFamilyChild('done', {
    firstName: 'Completed',
    lastName: 'Child',
    classroom: '',
  });
  const waiting = createFamilyChild('waiting', {
    firstName: 'Waiting',
    lastName: 'Child',
    classroom: '',
  });
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <PickupBoard
        queue={[
          { child: completed, arrivedAt: new Date(1000), status: 'arrived' },
          { child: waiting, arrivedAt: new Date(1000), status: 'arrived' },
        ]}
        upcoming={[{ child: completed, expectedAt: new Date(3000) }]}
        reportedPickups={[{ child: completed, reportedAt: 1000 }]}
        pickupClockOut={{
          records: {
            done: { clockInAt: 1000, clockOut: { at: 2000, method: 'manual' } },
            waiting: { clockInAt: 1000 },
          },
          onClockOut: () => undefined,
        }}
      />
    </LocaleProvider>,
  );
  expect(markup).not.toContain('Completed Child');
  expect(markup).toContain('Waiting Child');
});

test('a single check-in on the TV keeps the time without repeating the status label', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendanceDisplay
        roster={[{ id: 'one', displayName: 'Sample One' }]}
        records={clockInChild({}, 'one', 1000)}
        arrivals={[]}
        upcoming={[]}
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('class="tv-student-status">Checked in</p>');
  expect(markup).toContain('class="visually-hidden">Latest check-in</span>');
  expect(markup).toContain('dateTime="1970-01-01T00:00:01.000Z"');
});

test('display shows only the latest check-in and last clock-out, including after check-in', () => {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendanceDisplay
        roster={[
          { id: 'one', displayName: 'Sample One' },
          { id: 'two', displayName: 'Sample Two' },
        ]}
        records={{ one: { clockInAt: 1 }, two: { clockInAt: 1 } }}
        arrivals={[]}
        upcoming={[]}
        attendanceTimes={
          new Map([['one', { clockInAt: 3000, clockOutAt: 2000 }]])
        }
      />
    </LocaleProvider>,
  );
  expect(markup).toContain('Last clock-out');
  expect(markup).toContain('Latest check-in');
  expect(markup).not.toContain('class="visually-hidden">Latest check-in');
  expect(markup).toContain('dateTime="1970-01-01T00:00:02.000Z"');
  expect(markup).toContain('dateTime="1970-01-01T00:00:03.000Z"');
  expect(markup).not.toContain('dateTime="1970-01-01T00:00:00.001Z"');
  expect(markup.match(/Last clock-out/g)).toHaveLength(1);
  expect(markup.match(/Latest check-in/g)).toHaveLength(1);
});

test('prioritizes an unrecorded check-in with a pickup over handed-off or absent children', () => {
  const completedChild = createFamilyChild('rowan', {
    firstName: 'Rowan',
    lastName: 'Park',
    classroom: '',
  });
  const pendingChild = createFamilyChild('casey', {
    firstName: 'Casey',
    lastName: 'Rivers',
    classroom: '',
  });
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <AttendanceDisplay
        roster={[
          { id: 'avery', displayName: 'Avery L.' },
          { id: 'rowan', displayName: 'Rowan P.' },
          { id: 'casey', displayName: 'Casey R.' },
          { id: 'river', displayName: 'River K.' },
        ]}
        records={{
          avery: { clockInAt: 1000, handoffAt: 2000 },
          rowan: {
            clockInAt: 1000,
            handoffAt: 2000,
            clockOut: { at: 2000, method: 'manual' },
          },
        }}
        arrivals={[
          {
            child: completedChild,
            arrivedAt: new Date(1500),
            status: 'arrived',
          },
        ]}
        upcoming={[{ child: pendingChild, expectedAt: new Date(2000) }]}
      />
    </LocaleProvider>,
  );
  expect(markup).toMatch(
    /data-status="needsCheckIn"><strong[^>]*>Casey R\.<\/strong>/,
  );
  expect(markup).toMatch(
    /class="tv-absent-student" data-status="notArrived">River K\.<\/li>/,
  );
  expect(markup).toMatch(
    /data-status="awaitingClockOut"><strong[^>]*>Avery L\.<\/strong>[^]*?Awaiting clock-out/,
  );
  expect(markup).toMatch(
    /data-status="pickedUp"><strong[^>]*>Rowan P\.<\/strong>[^]*?Clocked out/,
  );
  expect(markup).not.toContain('Pickup arrived');
  expect(markup).toContain('Time remaining for Casey R.');
  expect(markup.indexOf('>Casey R.</strong>')).toBeLessThan(
    markup.indexOf('>Rowan P.</strong>'),
  );
  expect(markup.indexOf('>Rowan P.</strong>')).toBeLessThan(
    markup.indexOf('>River K.</li>'),
  );
});

test('places minute-based pickup estimates on the parent route only', () => {
  expect(renderRoute('/parent')).toContain(
    'How many minutes until you arrive?',
  );
  const parent = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <ParentView
        familyChildren={[familyChild]}
        pickupChildren={[
          { child: familyChild, status: undefined, pickupTime: null },
        ]}
        pickupLocation={{ address: '' }}
        profile={{ name: 'Sample Parent', email: 'parent@example.test' }}
        accountActions={<button type="button">Sign out</button>}
        signedInEmail="parent@example.test"
        onSaveProfile={() => {}}
        onArrive={() => {}}
        onCancel={() => {}}
        onSavePickupTime={() => {}}
      />
    </LocaleProvider>,
  );
  expect(parent).toContain('Pickup countdown');
  expect(parent).toContain('How many minutes until you arrive?');
  expect(parent).toContain('15 min');
  expect(parent).toContain('Custom minutes');
  expect(parent).toContain('5 min');
  expect(parent).toMatch(
    /<header class="parent-child-heading">[\s\S]*?I’m here[\s\S]*?<\/header>/,
  );
  expect(parent).toMatch(
    /<div class="board-links"><button[^>]*>Profile<\/button><button[^>]*>Sign out<\/button><\/div>/,
  );
  expect(parent.indexOf('Pickup countdown')).toBeLessThan(
    parent.indexOf('The school has not set a pickup address'),
  );
  // The login sits in the profile panel, not the header (owner, 2026-12-30).
  expect(parent).not.toContain('parent-account-email');
  expect(parent).toMatch(
    /<button class="board-info-toggle" type="button" aria-expanded="false"[^>]*><svg [^>]*fill="none" stroke="currentColor">[\s\S]*?<\/svg><span class="visually-hidden">How it works<\/span><\/button>/,
  );
  expect(parent).toMatch(/<p id="[^"]+" class="parent-intro" hidden="">/);
  expect(parent).not.toContain('Estimate your travel time');
  expect(parent).not.toContain('I picked up my child');
  expect(parent).not.toContain('Confirm picked up');
  expect(parent).not.toContain('Confirm countdown');
  expect(parent).not.toContain('Pickup with my location');
  expect(renderRoute('/teacher')).not.toContain('Custom minutes');
  expect(renderRoute('/display')).not.toContain('Custom minutes');
});

test('renders a pickup card for every admin-linked child without parent list controls', () => {
  const sibling = createFamilyChild('river', {
    firstName: 'River',
    lastName: 'Keen',
    classroom: 'Clover Room',
  });
  const parent = renderToStaticMarkup(
    <LocaleProvider initialLocale="en">
      <ParentView
        familyChildren={[familyChild, sibling]}
        pickupChildren={[
          { child: familyChild, status: 'arrived', pickupTime: null },
          { child: sibling, status: undefined, pickupTime: null },
        ]}
        pickupLocation={{ address: '' }}
        onSaveProfile={() => {}}
        onArrive={() => {}}
        onCancel={() => {}}
        onSavePickupTime={() => {}}
      />
    </LocaleProvider>,
  );
  const cards = parent.split('<section class="panel parent-panel"').slice(1);
  expect(cards).toHaveLength(2);
  expect(cards[0]).toContain('Avery Lane</h2>');
  expect(cards[0]).toContain('Cancel arrival');
  expect(cards[0]).toContain('5 min');
  expect(cards[0]).not.toContain('I’m here');
  expect(cards[1]).toContain('River Keen</h2>');
  expect(cards[1]).toContain('I’m here');
  expect(cards[1]).not.toContain('Cancel arrival');
  expect(parent.match(/>Pickup countdown<\/h3>/g)).toHaveLength(2);
  expect(parent).not.toContain('Add child');
  expect(parent).not.toContain('Remove child');
  expect(parent).not.toContain('Select child');
});

test('a slow pickup update only blocks submissions for the child being saved', () => {
  const sibling = createFamilyChild('river', {
    firstName: 'River',
    lastName: 'Keen',
    classroom: 'Clover Room',
  });
  const parent = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ParentView
        familyChildren={[familyChild, sibling]}
        pickupChildren={[
          {
            child: familyChild,
            status: undefined,
            pickupTime: null,
            actionStatus: 'waiting',
          },
          { child: sibling, status: undefined, pickupTime: null },
        ]}
        pickupLocation={{ address: '' }}
        onSaveProfile={() => {}}
        onArrive={() => {}}
        onCancel={() => {}}
        onSavePickupTime={() => {}}
      />
    </LocaleProvider>,
  );
  const [savingCard, otherCard] = parent
    .split('<section class="panel parent-panel"')
    .slice(1);
  expect(savingCard).toContain('仍在等园所确认');
  expect(savingCard).toMatch(
    /<button[^>]*disabled=""[^>]*>向日葵到啦<\/button>/,
  );
  expect(otherCard).toMatch(
    /<button class="primary-button" type="button">向日葵到啦<\/button>/,
  );
  for (const card of [savingCard, otherCard]) {
    expect(card).toContain('<fieldset class="pickup-presets"');
    expect(card).toMatch(
      /<button class="secondary-button pickup-custom-button" type="button" aria-label="自定义分钟数">自定义<\/button>/,
    );
    expect(card).not.toContain('90 分钟');
    expect(card.indexOf('60 分钟')).toBeLessThan(card.indexOf('自定义分钟数'));
  }
});

test('shows an existing pickup without disabling the other caregiver’s buttons', () => {
  const parent = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ParentView
        familyChildren={[familyChild]}
        pickupChildren={[
          {
            child: familyChild,
            status: undefined,
            pickupTime: null,
            otherGuardianPickup: 'arrived',
            actionStatus: 'already-handled',
          },
        ]}
        pickupLocation={{ address: '' }}
        onSaveProfile={() => {}}
        onArrive={() => {}}
        onCancel={() => {}}
        onSavePickupTime={() => {}}
      />
    </LocaleProvider>,
  );
  expect(parent).toContain('另一位家长已登记到达。');
  expect(parent).toContain('已有接领安排，原登记继续有效。');
  expect(parent).toMatch(
    /<button class="primary-button" type="button">向日葵到啦<\/button>/,
  );
  expect(parent).toContain('<fieldset class="pickup-presets"');
  expect(parent).not.toContain('取消到达登记');
  expect(parent).not.toContain('正在保存接领更新');
});

test('the workbench keeps the first caregiver’s countdown', () => {
  const state = { pickups: [], pickupPlans: [] };
  const first = rescheduleDemoPickup(
    state,
    familyChild,
    new Date(300_000),
    'primary',
  );
  expect(
    rescheduleDemoPickup(first, familyChild, new Date(600_000), 'secondary'),
  ).toBe(first);
  const changed = rescheduleDemoPickup(
    first,
    familyChild,
    new Date(900_000),
    'primary',
  );
  expect(changed.pickupPlans).toEqual([
    {
      child: familyChild,
      expectedAt: new Date(900_000),
      guardianId: 'primary',
    },
  ]);
});

test('keeps the profile editor closed on the initial parent page', () => {
  const parent = renderRoute('/parent');
  expect(parent).not.toContain('Add child');
  expect(parent).toMatch(/aria-expanded="false"[^>]*>Profile<\/button>/);
  expect(parent).not.toContain('Select child');
  expect(parent).not.toContain('Save profile');
  expect(parent).not.toContain('First name');
});

test('requires a name and leaves the email optional in the parent profile form', () => {
  const profile = renderRoute('/profile');
  const name = profile.match(/<input[^>]*name="name"[^>]*>/)?.[0];
  const email = profile.match(/<input[^>]*name="email"[^>]*>/)?.[0];
  expect(name).toMatch(/ required=""/);
  expect(name).toContain('value="Jordan Lane"');
  expect(email).toContain('type="email"');
  expect(email).toContain('value="family@example.test"');
  expect(email).not.toContain('required');
  expect(profile).toContain('Save profile');
  expect(renderRoute('/teacher')).not.toContain('Save profile');
  expect(renderRoute('/display')).not.toContain('Save profile');
});

test('keeps student surnames abbreviated on TV', () => {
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

test('replaces an arrival with a countdown while preserving other students and completed pickups', () => {
  const state: DemoPickupState = {
    pickups: [
      ...createDemoPickups(),
      { child: familyChild, status: 'arrived', arrivedAt: new Date(10_000) },
    ],
    pickupPlans: [{ child: familyChild, expectedAt: new Date(20_000) }],
  };
  const expectedAt = new Date(300_000);
  const rescheduled = rescheduleDemoPickup(state, familyChild, expectedAt);
  expect(rescheduled).toEqual({
    pickups: [state.pickups[0]],
    pickupPlans: [{ child: familyChild, expectedAt }],
  });
  const parent = renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ParentView
        familyChildren={[familyChild]}
        pickupChildren={[
          {
            child: familyChild,
            status: rescheduled.pickups.find(
              ({ child }) => child.id === familyChild.id,
            )?.status,
            pickupTime: expectedAt,
          },
        ]}
        pickupLocation={{ address: '' }}
        onSaveProfile={() => {}}
        onArrive={() => {}}
        onCancel={() => {}}
        onSavePickupTime={() => {}}
      />
    </LocaleProvider>,
  );
  expect(parent).toMatch(/>向日葵到啦<\/button>/);
  expect(parent).not.toContain('取消到达登记');
  const completed: DemoPickupState = {
    ...state,
    pickups: [{ ...state.pickups[1], status: 'completed' }],
  };
  expect(rescheduleDemoPickup(completed, familyChild, expectedAt)).toBe(
    completed,
  );
});

test('cancels the shared arrival for one child and leaves its previous countdown intact', () => {
  const otherPickups = createDemoPickups();
  const arrival = {
    child: familyChild,
    status: 'arrived' as const,
    arrivedAt: new Date(10_000),
  };
  const state: DemoPickupState = {
    pickups: [...otherPickups, arrival],
    pickupPlans: [{ child: familyChild, expectedAt: new Date(300_000) }],
  };
  const cancelled = resolveDemoPickup(state, familyChild.id, 'cancelled');
  expect(cancelled.pickups).toEqual([
    ...otherPickups,
    { ...arrival, status: 'cancelled' },
  ]);
  expect(cancelled.pickupPlans).toBe(state.pickupPlans);
  expect(resolveDemoPickup(cancelled, familyChild.id, 'cancelled')).toBe(
    cancelled,
  );
  const completed = resolveDemoPickup(state, familyChild.id, 'completed');
  expect(resolveDemoPickup(completed, familyChild.id, 'cancelled')).toBe(
    completed,
  );
});
