import { FirebaseError } from 'firebase/app';
import { createElement } from 'react';
import { LocaleProvider } from '../../src/app/locale';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { TeacherClosingNotice } from '../../src/features/attendance/TeacherAttendance';
import { teacherCheckInClosedAt } from '../../src/features/attendance/firebaseAttendance';
import { hoursOnDay } from '../../src/features/admin/schoolCalendar';

const hours = { openingTime: '08:30', closingTime: '17:30' };
const denied = new FirebaseError('permission-denied', 'Synthetic denial');
const at = (time: string) => Date.parse('2026-12-29T' + time + '-08:00');

test('the teacher page shows the closing time without a failed check-in', () => {
  const now = vi.spyOn(Date, 'now');
  try {
    const render = () =>
      renderToStaticMarkup(
        createElement(LocaleProvider, {
          initialLocale: 'zh-CN',
          children: createElement(TeacherClosingNotice, { hours }),
        }),
      );
    now.mockReturnValue(at('17:29:59'));
    expect(render()).toBe('');
    now.mockReturnValue(at('17:30:00'));
    const notice = render();
    expect(notice).toContain('role="status"');
    expect(notice).toContain('17:30');
    expect(notice).toContain('已过关园时间');
    now.mockReturnValue(at('07:29:59'));
    expect(render()).toBe('');
  } finally {
    now.mockRestore();
  }
});

test('the teacher notice starts at closing in Los Angeles, including in summer', () => {
  for (const time of ['07:59:00', '08:30:00', '17:29:59']) {
    expect(teacherCheckInClosedAt(denied, hours, at(time))).toBeUndefined();
  }
  expect(teacherCheckInClosedAt(denied, hours, at('17:30:00'))).toBe('17:30');
  expect(
    teacherCheckInClosedAt(denied, hours, Date.parse('2026-07-16T00:30:00Z')),
  ).toBe('17:30');
});

test('the notice uses the hours of the program running today', () => {
  const program = hoursOnDay(
    {
      ...hours,
      calendar: {
        closures: {},
        holidayPrograms: {
          winter: {
            name: 'Winter',
            startDate: '2026-12-28',
            endDate: '2026-12-31',
            openingTime: '09:00',
            closingTime: '15:00',
          },
        },
      },
    },
    '2026-12-29',
  );
  expect(teacherCheckInClosedAt(denied, program, at('15:01:00'))).toBe('15:00');
});

test('connection errors and missing or invalid hours do not trigger a closing notice', () => {
  const late = at('19:41:00');
  expect(
    teacherCheckInClosedAt(
      new FirebaseError('unavailable', 'offline'),
      hours,
      late,
    ),
  ).toBeUndefined();
  expect(teacherCheckInClosedAt(denied, undefined, late)).toBeUndefined();
  expect(
    teacherCheckInClosedAt(denied, { ...hours, closingTime: '' }, late),
  ).toBeUndefined();
});
