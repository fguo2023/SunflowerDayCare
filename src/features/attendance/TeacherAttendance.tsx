import { useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import type { DemoPickup, DemoPickupPlan } from '../pickup/PickupDemo';
import { usePickupClock } from '../pickup/usePickupClock';
import { closedSince, type SchoolHours } from '../admin/openingTime';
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
  type AbsenceWindow,
} from './absenceWindow';
import { ClockInAction } from './ClockInAction';
import { ClockInAllAction } from './ClockInAllAction';
import { ClockOutAction } from './ClockOutAction';
import type { DemoAttendance } from './demoAttendance';
import { ProgramBadge } from './ProgramBadge';
import { DropoffEstimateNote, PickupReadyAction } from './PickupReadyAction';
import type { DropoffEstimate } from '../pickup/dropoffEstimates';
import type { EnrollmentMap } from './studentPrograms';

/** Visible on both teacher tabs with a check-in action, even before a tap. */
export function TeacherClosingNotice({
  hours,
  outsideHours = false,
}: {
  hours?: SchoolHours;
  outsideHours?: boolean;
}) {
  const { t } = useLocale();
  const now = usePickupClock();
  const closingTime = closedSince(hours, now);
  if (closingTime) {
    return (
      <p role="status" className="closing-reminder">
        <strong>
          {t(
            `School closed at ${closingTime} PT today.`,
            `已过关园时间（今天 ${closingTime}，洛杉矶时间）`,
          )}
        </strong>
        <br />
        {t(
          'Teachers cannot check students in. Contact an administrator for a missed check-in.',
          '老师无法签到。如需补签，请联系管理员。',
        )}
      </p>
    );
  }
  return outsideHours ? (
    <p role="alert">
      {t('Check-in is outside school hours.', '现在不在开园时间内，无法签到。')}
    </p>
  ) : null;
}

export function TeacherAttendance({
  locked = false,
  roster,
  records,
  arrivals,
  upcoming,
  onClockIn,
  onClockOut,
  absenceWindow,
  programs,
  onClockInAll,
  ready,
  onToggleReady,
  dropoffs,
  evaluationAction,
}: {
  locked?: boolean;
  evaluationAction?: (student: { id: string; name: string }) => ReactNode;
  /** When each checked-in child was marked ready for pickup. */
  ready?: ReadonlyMap<string, number>;
  /** Marks or undoes ready; resolves once the server has it. */
  onToggleReady?: (childId: string, ready: boolean) => Promise<void>;
  /** Parents' drop-off estimates before check-in, by student. */
  dropoffs?: ReadonlyMap<string, DropoffEstimate>;
  /** Checks in each student in the confirmed list individually. */
  onClockInAll?: (ids: string[]) => Promise<void>;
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
  const { t, localize: localizeText, w } = useLocale();
  const [filter, setFilter] = useState<AttendanceStatus | 'all'>('all');
  const now = usePickupClock();
  const notArrivedLabel = isAbsenceTime(absenceWindow, now)
    ? absentLabel
    : notCheckedInLabel;
  // Group labels pass through here so "not arrived" reads as absent only
  // during school hours.
  const localize = (label: readonly [string, string]) =>
    localizeText(label[0] === 'Absent' ? notArrivedLabel : label);
  // The roster builder also adds students from arrivals, even off the roster.
  const onLeave = absenceWindow?.onLeave;
  const shownArrivals = arrivals.filter(({ child }) => !onLeave?.has(child.id));
  // A student on leave is left off, unless already checked in today: then
  // the card stays to clock out, but no new check-in until the leave is
  // deleted (owner, 2026-12-27).
  const shownRoster = roster.filter(({ id }) =>
    onLeave?.has(id)
      ? records[id]?.clockInAt !== undefined
      : isExpectedToday(absenceWindow, id) ||
        records[id] !== undefined ||
        shownArrivals.some(({ child }) => child.id === id) ||
        upcoming.some(({ child }) => child.id === id),
  );
  const { rows, byStatus } = buildAttendanceRoster(
    shownRoster,
    records,
    shownArrivals,
    upcoming,
    now,
  );
  const rosterIds = new Set(shownRoster.map(({ id }) => id));
  const visibleRows =
    filter === 'all' ? rows : rows.filter(({ group }) => group.key === filter);
  // All combines ordinary and missed check-ins. A filtered action stays
  // within its own group. Arrival-only visitors are never eligible.
  const checkInAll = visibleRows.flatMap(({ group, child }) =>
    (group.key === 'notArrived' || group.key === 'needsCheckIn') &&
    rosterIds.has(child.id)
      ? [child]
      : [],
  );

  return (
    <section className="panel attendance-panel" aria-label={w('attendance')}>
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
              {localize(label)} <strong>{byStatus[key].length}</strong>
            </button>
          ))}
      </div>
      {!locked && onClockInAll && (
        <ClockInAllAction
          remaining={filter === 'all'}
          students={checkInAll}
          onConfirm={onClockInAll}
        />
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
            const checkedIn =
              group.key === 'awaitingClockOut' || group.key === 'checkedIn';
            const dropoff =
              records[child.id] === undefined
                ? dropoffs?.get(child.id)
                : undefined;
            const showReady =
              !locked &&
              checkedIn &&
              onToggleReady !== undefined &&
              rosterIds.has(child.id);
            // Only a child who came today gets a note (owner, 2026-12-28).
            const note =
              records[child.id]?.clockInAt !== undefined
                ? evaluationAction?.(child)
                : null;
            return (
              <li
                className="teacher-student"
                data-status={group.key}
                key={child.id}
              >
                {locked ? (
                  <div className="teacher-student-action">
                    <strong>{child.name}</strong>
                    <span>{localize(group.label)}</span>
                  </div>
                ) : group.key === 'awaitingClockOut' ||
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
                ) : group.key === 'pickedUp' && onLeave?.has(child.id) ? (
                  <div className="teacher-student-action">
                    <strong>{child.name}</strong>
                    <span>{localize(group.label)}</span>
                    <span>
                      {t(
                        'On leave: no check-in until the leave is deleted',
                        '请假中：删除请假后才能再次签到',
                      )}
                    </span>
                  </div>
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
                  />
                ) : (
                  <div className="teacher-student-action">
                    <strong>{child.name}</strong>
                    <span>{localize(group.label)}</span>
                  </div>
                )}
                {dropoff && (
                  <div className="teacher-student-dropoff">
                    {/* The full message, as on the administrator's page
                        (owner, 2026-12-28). */}
                    <DropoffEstimateNote estimate={dropoff} />
                  </div>
                )}
                {/* As on the administrator's list (owner, 2026-12-28): the
                    ready and note buttons side by side, equal in size, under
                    the name; the ready notice above, the note editor below. */}
                {(showReady || (note !== null && note !== undefined)) && (
                  <div className="teacher-student-tools">
                    {showReady && (
                      <PickupReadyAction
                        child={child}
                        readyAt={ready?.get(child.id)}
                        onToggle={onToggleReady}
                      />
                    )}
                    {note}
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
