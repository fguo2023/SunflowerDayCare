import { useState } from 'react';
import { useLocale } from '../../app/locale';
import type { DemoPickup, DemoPickupPlan } from '../pickup/PickupDemo';
import { usePickupClock } from '../pickup/usePickupClock';
import {
  attendanceGroups,
  buildAttendanceRoster,
  type AttendanceStatus,
} from './attendanceRoster';
import {
  absentLabel,
  isAbsenceTime,
  isExpectedToday,
  notCheckedInLabel,
  onLeaveLabel,
  type AbsenceWindow,
} from './absenceWindow';
import { ClockInAction } from './ClockInAction';
import { ClockOutAction } from './ClockOutAction';
import type { DemoAttendance } from './demoAttendance';
import { ProgramBadge } from './ProgramBadge';
import type { EnrollmentMap } from './studentPrograms';

export function TeacherAttendance({
  roster,
  records,
  arrivals,
  upcoming,
  onClockIn,
  onClockOut,
  absenceWindow,
  programs,
}: {
  /** Enrollments for the program badge; no badge while undefined. */
  programs?: EnrollmentMap;
  roster: { id: string; name: string }[];
  records: DemoAttendance;
  arrivals: DemoPickup[];
  upcoming: DemoPickupPlan[];
  onClockIn: (childId: string) => void;
  onClockOut: (childId: string) => void;
  absenceWindow?: AbsenceWindow;
}) {
  const { t, localize: localizeText } = useLocale();
  const [filter, setFilter] = useState<AttendanceStatus | 'all' | 'onLeave'>(
    'all',
  );
  const now = usePickupClock();
  const notArrivedLabel = isAbsenceTime(absenceWindow, now)
    ? absentLabel
    : notCheckedInLabel;
  // Group labels pass through here so "not arrived" reads as absent only
  // during school hours.
  const localize = (label: readonly [string, string]) =>
    localizeText(label[0] === 'Absent' ? notArrivedLabel : label);
  // Holiday-only students on regular days, and students not added to a
  // holiday program day, stay off the board unless they already have
  // attendance or a pickup today.
  const shownRoster = roster.filter(
    ({ id }) =>
      isExpectedToday(absenceWindow, id) ||
      records[id] !== undefined ||
      arrivals.some(({ child }) => child.id === id) ||
      upcoming.some(({ child }) => child.id === id),
  );
  const { rows, byStatus } = buildAttendanceRoster(
    shownRoster,
    records,
    arrivals,
    upcoming,
    now,
  );
  const rosterIds = new Set(shownRoster.map(({ id }) => id));
  // A student on leave who has not checked in reads as on leave, not absent.
  const leaveIds = absenceWindow?.onLeave;
  const isOnLeave = (row: (typeof rows)[number]) =>
    row.group.key === 'notArrived' && leaveIds?.has(row.child.id) === true;
  const leaveCount = rows.filter(isOnLeave).length;
  const countFor = (key: AttendanceStatus) =>
    byStatus[key].length - (key === 'notArrived' ? leaveCount : 0);
  const visibleRows = rows.filter((row) =>
    filter === 'all'
      ? true
      : filter === 'onLeave'
        ? isOnLeave(row)
        : row.group.key === filter && !isOnLeave(row),
  );

  return (
    <section
      className="panel attendance-panel"
      aria-label={t('Attendance', '出勤')}
    >
      <div
        className="attendance-filters"
        role="group"
        aria-label={t('Filter attendance', '筛选出勤')}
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
              {localize(label)} <strong>{countFor(key)}</strong>
            </button>
          ))}
        {(leaveCount > 0 || filter === 'onLeave') && (
          <button
            type="button"
            data-status="onLeave"
            aria-pressed={filter === 'onLeave'}
            onClick={() => setFilter('onLeave')}
          >
            {localizeText(onLeaveLabel)} <strong>{leaveCount}</strong>
          </button>
        )}
      </div>
      {visibleRows.length === 0 ? (
        <p className="pickup-status" role="status">
          {t('No students in this view.', '此出勤分类暂无学生。')}
        </p>
      ) : (
        <ul
          className="teacher-grid"
          role="list"
          aria-label={t('Attendance roster', '出勤名单')}
        >
          {visibleRows.map((row) => {
            const { group, child } = row;
            const leave = isOnLeave(row);
            return (
              <li
                className="teacher-student"
                data-status={leave ? 'onLeave' : group.key}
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
                  <ClockInAction
                    child={child}
                    onClockIn={onClockIn}
                    showName
                    mode="again"
                  />
                ) : rosterIds.has(child.id) ? (
                  <ClockInAction
                    child={child}
                    onClockIn={onClockIn}
                    showName
                    mode={group.key === 'needsCheckIn' ? 'makeup' : 'normal'}
                    note={leave ? localizeText(onLeaveLabel) : undefined}
                  />
                ) : (
                  <div className="teacher-student-action">
                    <strong>{child.name}</strong>
                    <span>{localize(group.label)}</span>
                  </div>
                )}
                {programs && (
                  <div className="teacher-student-program">
                    <ProgramBadge programs={programs} studentId={child.id} />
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
