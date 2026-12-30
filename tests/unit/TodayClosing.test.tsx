import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import {
  TodayClosingBadge,
  TodayClosingSlotProvider,
  TodayHoursBadge,
  todayClosing,
  useTodayClosingInHeader,
} from '../../src/app/TodayClosing';
import type { SchoolHours } from '../../src/features/admin/openingTime';

afterEach(() => {
  vi.useRealTimers();
});

const regular: SchoolHours = {
  openingTime: '07:30',
  closingTime: '18:00',
  calendar: {
    closures: { '2027-01-15': '合成冬假', '2027-01-16': '合成冬假' },
    closureHours: {
      '2027-01-16': {
        source: 'custom',
        openingTime: '09:00',
        closingTime: '15:00',
      },
    },
    holidayPrograms: {
      summer: {
        name: '合成夏令营',
        startDate: '2027-07-05',
        endDate: '2027-07-09',
        openingTime: '08:00',
        closingTime: '16:30',
      },
    },
  },
};

test('the regular closing time applies on an ordinary day', () => {
  expect(todayClosing(regular, '2027-01-12', '10:00')).toEqual({
    kind: 'open',
    openingTime: '07:30',
    closingTime: '18:00',
    past: false,
  });
  expect(todayClosing(regular, '2027-01-12', '18:00')).toMatchObject({
    past: true,
  });
});

test('a closure day stays closed unless it was set to open', () => {
  expect(todayClosing(regular, '2027-01-15', '10:00')).toEqual({
    kind: 'closed',
    name: '合成冬假',
  });
  expect(todayClosing(regular, '2027-01-16', '10:00')).toEqual({
    kind: 'open',
    openingTime: '09:00',
    closingTime: '15:00',
    past: false,
  });
});

test('a holiday program uses its own closing time', () => {
  expect(todayClosing(regular, '2027-07-06', '10:00')).toMatchObject({
    openingTime: '08:00',
    closingTime: '16:30',
  });
});

test('nothing shows without confirmed or complete hours', () => {
  expect(todayClosing(undefined, '2027-01-12', '10:00')).toBeUndefined();
  expect(
    todayClosing(
      { openingTime: '07:30', closingTime: '' },
      '2027-01-12',
      '10:00',
    ),
  ).toBeUndefined();
});

function Page({ hours }: { hours: SchoolHours | undefined }) {
  useTodayClosingInHeader(hours);
  return null;
}

function header(at: string, hours: SchoolHours | undefined) {
  vi.useFakeTimers({ now: Date.parse(at), toFake: ['Date'] });
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TodayClosingSlotProvider>
        <TodayClosingBadge />
        <Page hours={hours} />
      </TodayClosingSlotProvider>
    </LocaleProvider>,
  );
}

test('the header shows nothing until a page offers the hours', () => {
  // Effects do not run in static markup, so the slot is still empty.
  expect(header('2027-01-12T10:00:00-08:00', regular)).toBe('');
});

function badge(at: string, hours: SchoolHours | undefined) {
  vi.useFakeTimers({ now: Date.parse(at), toFake: ['Date'] });
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <TodayHoursBadge hours={hours} />
    </LocaleProvider>,
  );
}

test('the badge shows today’s opening and closing times', () => {
  const open = badge('2027-01-12T10:00:00-08:00', regular);
  expect(open).toContain('data-state="open"');
  expect(open).toContain('今日开园');
  expect(open).toContain('<time dateTime="07:30">');
  expect(open).toContain('<time dateTime="18:00">');
  const after = badge('2027-01-12T18:30:00-08:00', regular);
  expect(after).toContain('data-state="past"');
  expect(after).toContain('今日已毕园');
  expect(badge('2027-01-15T10:00:00-08:00', regular)).toContain('今日闭园');
});
