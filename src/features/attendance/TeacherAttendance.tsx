import { useState } from 'react';
import { useLocale } from '../../app/locale';
import type { DemoPickup, DemoPickupPlan } from '../pickup/PickupDemo';
import { usePickupClock } from '../pickup/usePickupClock';
import { schoolDayAt } from '../pickup/schoolPickupTime';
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
import { ClockInAllAction } from './ClockInAllAction';
import { ClockOutAction } from './ClockOutAction';
import type { DemoAttendance } from './demoAttendance';
import { LeaveDetails } from './LeaveDetails';
import type { StudentLeave } from './studentLeaves';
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
  leaves,
  onSaveLeaveReason,
  onReturnFromLeave,
  onClockInAll,
}: {
  /** Checks in a list of students one by one; offered in the not-arrived views. */
  onClockInAll?: (ids: string[]) => Promise<void>;
  onReturnFromLeave?: (studentId: string, returnDay: string) => Promise<void>;
  /** Staff-visible leave covering today, by student, with reasons. */
  leaves?: ReadonlyMap<string, StudentLeave>;
  /** Saves a corrected leave reason; resolves once the server has it. */
  onSaveLeaveReason?: (leaveId: string, reason: string) => Promise<void>;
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
  const leaveRows = rows.filter(isOnLeave);
  const leaveCount = leaveRows.length;
  const countFor = (key: AttendanceStatus) =>
    byStatus[key].length - (key === 'notArrived' ? leaveCount : 0);
  // Keep pickup priority intact and put ordinary check-ins ahead of leave.
  const visibleRows =
    filter === 'all'
      ? [...rows.filter((row) => !isOnLeave(row)), ...leaveRows]
      : filter === 'onLeave'
        ? leaveRows
        : rows.filter((row) => row.group.key === filter && !isOnLeave(row));
  // "Clock in all" covers the not-arrived views only, never leave.
  const checkInAll =
    filter === 'notArrived' || filter === 'needsCheckIn'
      ? visibleRows
          .filter(({ child }) => rosterIds.has(child.id))
          .map(({ child }) => child)
      : [];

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
      {onClockInAll && (
        <ClockInAllAction students={checkInAll} onConfirm={onClockInAll} />
      )}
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
            const staffLeave = leaves?.get(child.id);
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
                ) : leave ? (
                  // On leave: no check-in button, only the leave and its
                  // reason, which staff may correct.
                  <div className="teacher-student-action teacher-student-leave">
                    <strong>{child.name}</strong>
                    {staffLeave ? (
                      <LeaveDetails
                        leave={staffLeave}
                        today={schoolDayAt(now)}
                        studentName={child.name}
                        onReturn={
                          onReturnFromLeave && rosterIds.has(child.id)
                            ? (returnDay) =>
                                onReturnFromLeave(child.id, returnDay)
                            : undefined
                        }
                        className="attendance-leave teacher-leave-details"
                        onSaveReason={onSaveLeaveReason}
                      />
                    ) : (
                      <span className="teacher-student-note">
                        {localizeText(onLeaveLabel)}
                      </span>
                    )}
                  </div>
                ) : rosterIds.has(child.id) ? (
                  <ClockInAction
                    child={child}
                    onClockIn={onClockIn}
                    showName
                    mode={group.key === 'needsCheckIn' ? 'makeup' : 'normal'}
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
