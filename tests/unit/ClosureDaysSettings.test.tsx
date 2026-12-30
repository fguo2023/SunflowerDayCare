import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { LocaleProvider } from '../../src/app/locale';
import { ClosureDaysSettings } from '../../src/features/admin/SchoolCalendarSettings';
import type { SchoolCalendar } from '../../src/features/admin/schoolCalendar';
import { schoolDayAt } from '../../src/features/pickup/schoolPickupTime';

afterEach(() => {
  vi.useRealTimers();
});

function holidayList(
  at: string,
  openingTime: string,
  calendar: SchoolCalendar = { closures: {}, holidayPrograms: {} },
  historyStart?: string,
  windowEnd?: string,
) {
  const now = Date.parse(at);
  vi.useFakeTimers({ now, toFake: ['Date'] });
  return renderToStaticMarkup(
    <LocaleProvider initialLocale="zh-CN">
      <ClosureDaysSettings
        calendar={calendar}
        regularHours={{ openingTime, closingTime: '18:00', calendar }}
        today={schoolDayAt(now)}
        historyStart={historyStart}
        windowEnd={windowEnd}
        onSave={async () => undefined}
      />
    </LocaleProvider>,
  );
}

test('a common holiday disappears at the actual opening time in Los Angeles', () => {
  const before = holidayList('2026-12-24T07:29:59-08:00', '07:30');
  expect(before).toContain('平安夜');
  const opened = holidayList('2026-12-24T07:30:00-08:00', '07:30');
  expect(opened).not.toContain('平安夜');
  expect(opened).toContain('圣诞节');
  expect(opened).not.toContain('感恩节');
});

test.each(['09:00', '08:30', ''])(
  'today drops out at 08:30 Pacific even with opening time "%s"',
  (openingTime) => {
    expect(holidayList('2027-07-04T08:29:59-07:00', openingTime)).toContain(
      '独立日',
    );
    expect(holidayList('2027-07-04T08:30:00-07:00', openingTime)).not.toContain(
      '独立日',
    );
  },
);

test('recurring holidays follow the opening time of the program running today', () => {
  const calendar: SchoolCalendar = {
    closures: {},
    customHolidays: { '06-15': '校庆日', '06-16': '教师日' },
    holidayPrograms: {
      summer: {
        name: 'Summer',
        startDate: '2027-06-14',
        endDate: '2027-06-18',
        openingTime: '07:15',
        closingTime: '16:00',
      },
    },
  };
  expect(holidayList('2027-06-15T07:14:59-07:00', '08:00', calendar)).toContain(
    '校庆日',
  );
  const opened = holidayList('2027-06-15T07:15:00-07:00', '08:00', calendar);
  expect(opened).not.toContain('校庆日');
  expect(opened).toContain('教师日');
});

test('past closure days since the start day show read-only, up to a year back', () => {
  const calendar: SchoolCalendar = {
    closures: {
      '2025-12-25': '圣诞节',
      '2026-11-26': '感恩节',
      '2026-12-16': '教师培训日',
      '2026-12-17': '教师培训日',
      '2026-12-28': '寒假',
      '2025-06-01': '太早',
    },
    holidayPrograms: {},
  };
  const markup = holidayList(
    '2026-12-24T10:00:00-08:00',
    '07:30',
    calendar,
    '2025-12-24',
  );
  // Years go back to the start day's year.
  expect(markup).toMatch(/aria-pressed="false"[^>]*>2025 年<\/button>/);
  // The selected past holiday shows as past and cannot be unticked.
  expect(markup).toMatch(
    /data-past="true"><label class="school-calendar-check"><input type="checkbox" disabled="" checked=""\/><span>感恩节<span class="school-calendar-past">已过<\/span><\/span>/,
  );
  // An unselected past holiday stays hidden.
  expect(markup).not.toContain('平安夜');
  // A past custom range shows without its edit buttons; a future one keeps them.
  const training = markup.slice(markup.indexOf('教师培训日'));
  expect(training.slice(0, training.indexOf('寒假'))).not.toContain('更改');
  expect(markup.slice(markup.indexOf('寒假'))).toContain('更改');
  expect(markup).toContain('已过的闭园日标为「已过」');
  // Without a history start nothing past is listed.
  const plain = holidayList('2026-12-24T10:00:00-08:00', '07:30', calendar);
  expect(plain).not.toContain('感恩节');
  expect(plain).not.toContain('教师培训日');
});

test('closure days end 14 months after the opening day', () => {
  const calendar: SchoolCalendar = {
    closures: { '2026-12-28': '寒假', '2028-03-01': '春假' },
    holidayPrograms: {},
  };
  const markup = holidayList(
    '2026-12-24T10:00:00-08:00',
    '07:30',
    calendar,
    '2025-12-01',
    '2028-02-28',
  );
  expect(markup).toContain('>2028 年</button>');
  expect(markup).not.toContain('2029');
  expect(markup).toContain('可设置到');
  // Dates read without the weekday.
  expect(markup).toContain('可设置到2028年2月28日。');
  // A closure saved after the window stays in the data but is not listed.
  expect(markup).not.toContain('春假');
  // Long after the opening day, adding a holiday needs the next opening day.
  const late = holidayList(
    '2026-12-24T10:00:00-08:00',
    '07:30',
    calendar,
    '2026-01-01',
    '2026-12-24',
  );
  expect(late).toContain('请先在「新学期开园」中重新设置开园日与结束日');
  expect(late).not.toContain('2027 年</button>');
  // No new closure days can be added past the term.
  expect(late).not.toContain('添加闭园日</button>');
});

test('other closure days list their actions, with the add form and help closed', () => {
  const markup = holidayList('2026-12-24T10:00:00-08:00', '07:30', {
    closures: {
      '2026-12-28': '合成培训',
      '2026-12-29': '合成培训',
    },
    holidayPrograms: {},
  });
  expect(markup).toContain('aria-controls="closure-days-heading-help"');
  expect(markup).toMatch(/id="closure-days-heading-help" hidden=""/);
  const custom = markup.split('其他闭园日').at(-1)!;
  expect(custom).toContain('合成培训');
  expect(custom).toContain('2026-12-29');
  expect(custom).toContain('设置开园时间');
  // A day that stays closed shows no chip.
  expect(custom).not.toContain('school-calendar-hours');
  // The add form opens on Add closure days.
  expect(custom).not.toContain('开始日期');
  expect(custom).toContain('添加闭园日</button>');
});

test('a closure day that opens shows its hours', () => {
  const markup = holidayList('2026-12-24T10:00:00-08:00', '07:30', {
    closures: { '2026-12-28': '合成培训' },
    closureHours: {
      '2026-12-28': {
        source: 'custom',
        openingTime: '09:00',
        closingTime: '15:00',
      },
    },
    holidayPrograms: {},
  });
  expect(markup).toContain('title="开园 09:00–15:00 · 自定义时间"');
  // A day that opens offers to change its hours rather than set them.
  expect(markup).toContain('>更改开园时间</button>');
  expect(markup).not.toContain('>设置开园时间</button>');
  // Shown as the hours only; the words are for screen readers.
  expect(markup).toContain('<span aria-hidden="true">09:00–15:00</span>');
  expect(markup).toContain(
    '<span class="visually-hidden">开园 09:00–15:00 · 自定义时间</span>',
  );
  expect(markup).not.toContain('周一');
});

test('a break owns preset dates even across years and shows them again when removed', () => {
  const calendar: SchoolCalendar = {
    closures: {
      '2027-12-24': '寒假',
      '2027-12-25': '寒假',
      '2027-12-26': '寒假',
      '2027-12-27': '寒假',
    },
    customHolidays: { '12-26': '园庆日' },
    holidayPrograms: {},
  };
  const markup = holidayList('2027-12-20T09:00:00-08:00', '08:00', calendar);
  const common = markup.split('常见假日</legend>')[1].split('</fieldset>')[0];
  expect(common).not.toMatch(/平安夜|圣诞节|园庆日/);
  expect(common).toContain('新年前夜');
  expect(markup.match(/>设置开园时间<\/button>/g)).toHaveLength(1);
  expect(markup).toContain('2027 年共 4 个闭园日');
  const removed = holidayList('2027-12-20T09:00:00-08:00', '08:00', {
    ...calendar,
    closures: {},
  });
  expect(removed).toContain('圣诞节');
  expect(removed).toContain('园庆日');
  const nextYear = holidayList('2028-12-20T09:00:00-08:00', '08:00', calendar);
  expect(nextYear).toContain('园庆日');
  expect(nextYear).toContain('圣诞节');
});

test('a renamed closure owns the date, regardless of the built-in holiday name', () => {
  const markup = holidayList('2027-07-01T07:00:00-07:00', '08:00', {
    closures: { '2027-07-04': '合成校庆' },
    holidayPrograms: {},
    closureHours: {
      '2027-07-04': {
        source: 'custom',
        openingTime: '10:15',
        closingTime: '14:30',
      },
    },
  });
  expect(markup.match(/dateTime="2027-07-04"/g)).toHaveLength(1);
  expect(markup).not.toContain('独立日');
  expect(markup).toContain('合成校庆');
  expect(markup).toContain('10:15–14:30');
});

test('a selected single preset keeps its own checkbox and one opening editor', () => {
  const markup = holidayList('2027-07-01T08:00:00-07:00', '08:00', {
    closures: { '2027-07-04': 'Independence Day' },
    holidayPrograms: {},
  });
  expect(markup.match(/dateTime="2027-07-04"/g)).toHaveLength(1);
  expect(markup).toContain('独立日');
  expect(markup.match(/>设置开园时间<\/button>/g)).toHaveLength(1);
});

test('a range with different hours lists each opening run compactly', () => {
  const custom = {
    source: 'custom',
    openingTime: '09:00',
    closingTime: '15:00',
  } as const;
  const regular = {
    source: 'regular',
    openingTime: '07:30',
    closingTime: '18:00',
  } as const;
  const markup = holidayList('2027-01-10T10:00:00-08:00', '07:30', {
    closures: Object.fromEntries(
      ['15', '16', '17', '18', '19'].map((day) => [
        `2027-01-${day}`,
        '合成冬假',
      ]),
    ),
    closureHours: {
      '2027-01-16': custom,
      '2027-01-17': regular,
      '2027-01-18': regular,
    },
    holidayPrograms: {},
  });
  const list = markup
    .split('class="school-calendar-daily-hours"')[1]
    ?.split('</ul>')[0];
  expect(list).toContain('<span>1/16</span> 09:00–15:00');
  expect(list).toContain('<span>1/17–1/18</span> 07:30–18:00');
  expect(list).not.toContain('1/15');
  expect(list).not.toContain('1/19');
  // One schedule for every day needs only the chip.
  const same = holidayList('2027-01-10T10:00:00-08:00', '07:30', {
    closures: { '2027-01-15': '合成冬假', '2027-01-16': '合成冬假' },
    closureHours: { '2027-01-15': custom, '2027-01-16': custom },
    holidayPrograms: {},
  });
  expect(same).not.toContain('school-calendar-daily-hours');
});
