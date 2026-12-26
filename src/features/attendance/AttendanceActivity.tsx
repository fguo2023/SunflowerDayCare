import { useEffect, useId, useState } from 'react';
import { useLocale, type LocalizedText } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  attendanceActivityKey,
  attendanceEventsForStudent,
  mergeAttendanceActivity,
  type AttendanceActivityEvent,
} from './attendanceActivityEvents';
import { earliestAttendanceDay } from './attendanceReport';
import type { DemoAttendanceByDay } from './demoAttendance';
import { schoolDayAt } from '../pickup/schoolPickupTime';

const labels: Record<AttendanceActivityEvent['kind'], LocalizedText> = {
  'check-in': ['Checked in', '签到'],
  'clock-out': ['Clocked out', '签退'],
  correction: ['Clock-out correction saved', '已保存签退补记'],
  reset: ['Attendance reset', '出勤重置'],
  archive: ['Scheduled archive saved', '定时归档完成'],
  backfill: ['Archive backfill saved', '补档完成'],
  'student-enrolled': ['Student enrolled', '学生入园'],
  'student-graduated': ['Student graduated', '学生毕业'],
  'student-deactivated': ['Student deactivated', '学生停用'],
  'student-restored': ['Student restored', '学生恢复'],
  'student-renamed': ['Student renamed', '学生改名'],
  'student-program-changed': ['Student program changed', '更改学生班型'],
  'student-leave-deleted': ['Leave record deleted', '删除请假记录'],
  'student-leave-dates-changed': ['Leave dates changed', '修改请假日期'],
  'student-attendance-made-up': [
    'Attendance made up after saving',
    '保存后补记出勤',
  ],
  'leave-request-deleted': ['Leave request deleted', '删除请假申请'],
  'student-deleted': [
    'Graduate deleted after 10 years',
    '删除毕业满 10 年的学员',
  ],
  'teacher-added': ['Teacher added', '添加教师'],
  'teacher-deleted': ['Teacher removed', '删除教师'],
  'teacher-deactivated': ['Teacher deactivated', '教师停用'],
  'teacher-restored': ['Teacher restored', '教师恢复'],
  'teacher-renamed': ['Teacher renamed', '教师改名'],
  'parent-linked': ['Parent linked to student', '关联家长与学生'],
  'parent-unlinked': ['Parent unlinked from student', '解除家长与学生关联'],
  'parent-link-replaced': ['Parent student link replaced', '更换家长关联学生'],
  'pickup-address-saved': ['Pickup address updated', '更新园所接领地址'],
  'pickup-address-deleted': ['Pickup address removed', '删除园所接领地址'],
  'school-hours-saved': ['School hours updated', '更新开关园时间'],
  'school-calendar-saved': [
    'Closure days or programs updated',
    '更新闭园日或班型',
  ],
  'school-renamed': ['School name updated', '修改园所名称'],
  'term-start-saved': ['Term set', '设置周期'],
  'term-data-cleared': ['Data before the day cleared', '清除该日以前的数据'],
  'term-data-restored': [
    'Data restored from a term archive, from the day',
    '从周期存档恢复数据（自该日起）',
  ],
};

type ActivityFilter =
  | 'all'
  | 'check-in'
  | 'clock-out'
  | 'student'
  | 'teacher'
  | 'parent'
  | 'settings'
  | 'other';

function managementName(name?: string, preferredName?: string) {
  return preferredName && preferredName !== name
    ? `${preferredName} (${name})`
    : (name ?? '');
}

function activityCategory(event: AttendanceActivityEvent): ActivityFilter {
  if (event.kind === 'check-in' || event.kind === 'clock-out')
    return event.kind;
  if (event.kind.startsWith('student-')) return 'student';
  if (event.kind.startsWith('teacher-')) return 'teacher';
  if (event.kind.startsWith('parent-')) return 'parent';
  return event.management ? 'settings' : 'other';
}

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
  managementEvents = [],
  viewerUid,
}: {
  today: string;
  students: ReadonlyArray<{ id: string; name: string; englishName?: string }>;
  attendanceByDay?: DemoAttendanceByDay;
  watchDay?: WatchDay;
  managementEvents?: AttendanceActivityEvent[];
  viewerUid?: string;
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
    : mergeAttendanceActivity([
        ...managementEvents.filter((event) => schoolDayAt(event.at) === day),
        ...Object.entries(attendanceByDay?.[day] ?? {}).flatMap(
          ([id, record]) => attendanceEventsForStudent(id, record),
        ),
      ]);
  const studentsById = new Map(
    students.map((student) => [student.id, student]),
  );
  const nameQuery = name.trim().toLocaleLowerCase();
  const visible = events?.filter((event) => {
    if (filter !== 'all' && filter !== activityCategory(event)) return false;
    if (!nameQuery) return true;
    const student = event.studentId
      ? studentsById.get(event.studentId)
      : undefined;
    const management = event.management;
    return [
      student?.name,
      student?.englishName,
      management?.name,
      management?.preferredName,
      management?.previousName,
      management?.previousPreferredName,
      management?.relatedName,
      management?.replacementName,
    ].some((term) => term?.toLocaleLowerCase().includes(nameQuery));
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
          {t('Search by name', '搜索姓名')}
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
            <option value="student">{t('Student roster', '学生管理')}</option>
            <option value="teacher">{t('Teacher roster', '教师管理')}</option>
            <option value="parent">{t('Guardian links', '家长关联')}</option>
            <option value="settings">{t('School settings', '园所设置')}</option>
            <option value="other">
              {t('Reset, archive and corrections', '重置、归档和补记')}
            </option>
          </select>
        </label>
      </div>
      {data?.failed && (
        <div className="board-links">
          <button
            className="secondary-button"
            type="button"
            onClick={() => retry((value) => value + 1)}
          >
            {t('Retry', '重试')}
          </button>
        </div>
      )}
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
                {event.management && (
                  <>
                    {event.management.name && (
                      <span>
                        {event.management.previousName &&
                          `${managementName(event.management.previousName, event.management.previousPreferredName)} → `}
                        {managementName(
                          event.management.name,
                          event.management.preferredName,
                        )}
                        {event.management.relatedName &&
                          ` · ${event.management.relatedName}`}
                        {event.management.replacementName &&
                          ` → ${event.management.replacementName}`}
                      </span>
                    )}
                    <span
                      className="pickup-status"
                      title={event.management.actorUid}
                    >
                      {t('Operator', '操作人')}{' '}
                      {event.management.actorUid === viewerUid
                        ? t('You', '本人')
                        : event.management.actorUid}
                    </span>
                  </>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="pickup-status">
        {t(
          'Management changes are recorded from the introduction of this activity log. Attendance uses saved attendance and archive records; intermediate check-ins and clock-outs may be missing after re-entry.',
          '管理操作从启用本功能后开始记录。出勤使用已保存的出勤和归档记录；同一天多次进出时，部分中间签到或签退可能未保存。',
        )}
      </p>
    </section>
  );
}
