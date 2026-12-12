import { useState } from 'react';
import { useLocale } from '../../app/locale';
import type { DemoPickup, DemoPickupPlan } from '../pickup/PickupDemo';
import { usePickupClock } from '../pickup/usePickupClock';
import {
  attendanceGroups,
  buildAttendanceRoster,
  type AttendanceStatus,
} from './attendanceRoster';
import { ClockInAgainAction } from './ClockInAgainAction';
import { ClockOutAction } from './ClockOutAction';
import type { DemoAttendance } from './demoAttendance';

export function TeacherAttendance({
  roster,
  records,
  arrivals,
  upcoming,
  onClockIn,
  onClockOut,
}: {
  roster: { id: string; name: string }[];
  records: DemoAttendance;
  arrivals: DemoPickup[];
  upcoming: DemoPickupPlan[];
  onClockIn: (childId: string) => void;
  onClockOut: (childId: string) => void;
}) {
  const { t, localize } = useLocale();
  const [filter, setFilter] = useState<AttendanceStatus | 'all'>('all');
  const now = usePickupClock();
  const { rows, byStatus } = buildAttendanceRoster(
    roster,
    records,
    arrivals,
    upcoming,
    now,
  );
  const rosterIds = new Set(roster.map(({ id }) => id));
  const visibleRows = rows.filter(
    ({ group }) => filter === 'all' || group.key === filter,
  );

  return (
    <section
      className="panel attendance-panel"
      aria-labelledby="teacher-attendance-heading"
    >
      <h2 id="teacher-attendance-heading">{t('Attendance', '考勤')}</h2>
      <div
        className="attendance-filters"
        role="group"
        aria-label={t('Filter attendance', '筛选考勤')}
      >
        <button
          type="button"
          aria-pressed={filter === 'all'}
          onClick={() => setFilter('all')}
        >
          {t('All', '全部')} <strong>{rows.length}</strong>
        </button>
        {attendanceGroups
          .filter(
            ({ key }) =>
              key !== 'needsCheckIn' ||
              byStatus[key].length > 0 ||
              filter === key,
          )
          .map(({ key, label }) => (
            <button
              key={key}
              type="button"
              data-status={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {localize(label)} <strong>{byStatus[key].length}</strong>
            </button>
          ))}
      </div>
      {visibleRows.length === 0 ? (
        <p className="pickup-status" role="status">
          {t('No students in this view.', '此考勤分类暂无学生。')}
        </p>
      ) : (
        <ul
          className="teacher-grid"
          role="list"
          aria-label={t('Attendance roster', '考勤名单')}
        >
          {visibleRows.map(({ group, child }) => {
            const checkInLabel =
              group.key === 'needsCheckIn'
                ? t('Make up check-in', '补签到')
                : t('Clock in', '签到');
            return (
              <li
                className="teacher-student"
                data-status={group.key}
                key={child.id}
              >
                {group.key === 'awaitingClockOut' ||
                group.key === 'checkedIn' ? (
                  <ClockOutAction
                    child={child}
                    onClockOut={onClockOut}
                    className="teacher-student-action"
                  >
                    <strong>{child.name}</strong>
                    <span>{localize(group.label)}</span>
                    <span>
                      {t('Confirm pickup and clock out', '确认接领并签退')}
                    </span>
                  </ClockOutAction>
                ) : group.key === 'pickedUp' && rosterIds.has(child.id) ? (
                  <ClockInAgainAction
                    child={child}
                    onClockIn={onClockIn}
                    showName
                  />
                ) : rosterIds.has(child.id) ? (
                  <button
                    type="button"
                    className="teacher-student-action"
                    aria-label={t(
                      `${checkInLabel}: ${child.name}`,
                      `${checkInLabel} ${child.name}`,
                    )}
                    onClick={() => onClockIn(child.id)}
                  >
                    <strong>{child.name}</strong>
                    <span>{checkInLabel}</span>
                  </button>
                ) : (
                  <div className="teacher-student-action">
                    <strong>{child.name}</strong>
                    <span>{localize(group.label)}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
