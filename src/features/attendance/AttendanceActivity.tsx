import { useEffect, useId, useState } from 'react';
import { useLocale, type LocalizedText } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  attendanceActivityKey,
  attendanceEventsForStudent,
  mergeAttendanceActivity,
  type AttendanceActivityEvent,
  type AttendanceActivityKind,
} from './attendanceActivityEvents';
import { earliestAttendanceDay } from './attendanceReport';
import type { DemoAttendanceByDay } from './demoAttendance';

const labels: Record<AttendanceActivityKind, LocalizedText> = {
  'check-in': ['Checked in', '签到'],
  'clock-out': ['Clocked out', '签退'],
  correction: ['Clock-out correction saved', '已保存签退补记'],
  reset: ['Attendance reset', '考勤重置'],
  archive: ['Scheduled archive saved', '定时归档完成'],
  backfill: ['Archive backfill saved', '补档完成'],
};

type ActivityFilter = 'all' | 'check-in' | 'clock-out' | 'other';

type WatchDay = (
  day: string,
  onEvents: (events: AttendanceActivityEvent[] | undefined) => void,
  onError: () => void,
) => () => void;

export function AttendanceActivity({
  today,
  students,
  attendanceByDay,
  watchDay,
}: {
  today: string;
  students: ReadonlyArray<{ id: string; name: string; englishName?: string }>;
  attendanceByDay?: DemoAttendanceByDay;
  watchDay?: WatchDay;
}) {
  const { t, localize } = useLocale();
  const headingId = useId();
  const minimumDay = earliestAttendanceDay(today);
  const [selectedDay, setSelectedDay] = useState('');
  const [name, setName] = useState('');
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [attempt, retry] = useState(0);
  const [loaded, setLoaded] = useState<{
    request: string;
    events?: AttendanceActivityEvent[];
    failed?: boolean;
  }>();
  const day =
    selectedDay >= minimumDay && selectedDay <= today ? selectedDay : today;
  const request = `${day}/${attempt}`;

  useEffect(() => {
    if (!watchDay) return;
    let active = true;
    const stop = watchDay(
      day,
      (events) => {
        if (active) setLoaded({ request, events });
      },
      () => {
        if (active) setLoaded({ request, failed: true });
      },
    );
    return () => {
      active = false;
      stop();
    };
  }, [day, request, watchDay]);

  const data = loaded?.request === request ? loaded : undefined;
  const events = watchDay
    ? data?.events
    : mergeAttendanceActivity(
        Object.entries(attendanceByDay?.[day] ?? {}).flatMap(([id, record]) =>
          attendanceEventsForStudent(id, record),
        ),
      );
  const studentsById = new Map(
    students.map((student) => [student.id, student]),
  );
  const nameQuery = name.trim().toLocaleLowerCase();
  const visible = events?.filter((event) => {
    const attendance = event.kind === 'check-in' || event.kind === 'clock-out';
    if (
      filter !== 'all' &&
      filter !== event.kind &&
      (filter !== 'other' || attendance)
    )
      return false;
    if (!nameQuery) return true;
    const student = event.studentId
      ? studentsById.get(event.studentId)
      : undefined;
    return [student?.name, student?.englishName].some((term) =>
      term?.toLocaleLowerCase().includes(nameQuery),
    );
  });

  return (
    <section className="panel attendance-history" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('Activity log', '操作记录')}</h2>
      <div className="attendance-activity-controls">
        <label className="family-field">
          {t('School date (Los Angeles)', '园所日期（洛杉矶）')}
          <input
            type="date"
            min={minimumDay}
            max={today}
            value={day}
            onChange={(event) => {
              const date = event.currentTarget.value;
              if (date >= minimumDay && date <= today)
                setSelectedDay(date === today ? '' : date);
            }}
          />
        </label>
        <label className="family-field">
          {t('Search by student name', '搜索学生姓名')}
          <input
            type="search"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </label>
        <label className="family-field">
          {t('Activity type', '操作类型')}
          <select
            value={filter}
            onChange={(event) =>
              setFilter(event.currentTarget.value as ActivityFilter)
            }
          >
            <option value="all">{t('All activities', '全部操作')}</option>
            <option value="check-in">{t('Check-in', '签到')}</option>
            <option value="clock-out">{t('Clock-out', '签退')}</option>
            <option value="other">
              {t('Reset, archive and corrections', '重置、归档和补记')}
            </option>
          </select>
        </label>
      </div>
      <div className="board-links">
        <button
          className="secondary-button"
          type="button"
          onClick={() => setSelectedDay('')}
        >
          {t('Today', '今天')}
        </button>
        {data?.failed && (
          <button
            className="secondary-button"
            type="button"
            onClick={() => retry((value) => value + 1)}
          >
            {t('Retry', '重试')}
          </button>
        )}
      </div>
      {data?.failed ? (
        <p role="alert">
          {t('Could not read the activity log.', '无法读取操作记录。')}
        </p>
      ) : visible === undefined ? (
        <p role="status">{t('Loading activity…', '正在读取操作记录…')}</p>
      ) : visible.length === 0 ? (
        <p role="status">
          {events?.length
            ? t('No matching activities.', '没有符合条件的记录。')
            : t(
                'No activity available for this date.',
                '该日期暂无可查看的记录。',
              )}
        </p>
      ) : (
        <ol
          className="attendance-roster"
          aria-label={t('Activities, newest first', '操作记录，时间由近到远')}
        >
          {visible.map((event) => (
            <li
              className="attendance-activity-row"
              key={attendanceActivityKey(event)}
            >
              <SchoolTime at={event.at} shortZone />
              <div>
                <strong>{localize(labels[event.kind])}</strong>
                {event.studentId && (
                  <span>
                    {studentsById.get(event.studentId)?.name ??
                      t('Student no longer in roster', '名册中无此学生')}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="pickup-status">
        {t(
          'Uses saved attendance and archive records. Intermediate check-ins and clock-outs may be missing after re-entry.',
          '显示已保存的考勤和归档记录。同一天多次进出时，部分中间签到或签退可能未保存。',
        )}
      </p>
    </section>
  );
}
