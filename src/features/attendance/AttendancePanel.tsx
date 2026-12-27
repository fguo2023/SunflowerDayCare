import { attendanceStaffLabel } from './clockOutStaff';
import { useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  AttendanceResetAction,
  TestDayClearAction,
} from './AttendanceResetAction';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import { ClockInAction } from './ClockInAction';
import { ClockInAllAction } from './ClockInAllAction';
import { ClockOutAction } from './ClockOutAction';
import { canConfirmPickup, type DemoAttendance } from './demoAttendance';
import { LeaveDetails } from './LeaveDetails';
import { ProgramBadge } from './ProgramBadge';
import type { StudentLeave } from './studentLeaves';
import type { EnrollmentMap } from './studentPrograms';

type AttendanceChild = { id: string; name: string; classroom: string };

/** One status per student for the filter; leave applies before check-in. */
type RosterStatus = 'awaiting' | 'onLeave' | 'checkedIn' | 'clockedOut';
const rosterPriority: Record<RosterStatus, number> = {
  checkedIn: 0,
  awaiting: 1,
  onLeave: 2,
  clockedOut: 3,
};
const statusFilters = [
  ['awaiting', 'Awaiting clock-in', '等待签到'],
  ['checkedIn', 'Checked in', '已签到'],
  ['clockedOut', 'Clocked out', '已签退'],
  ['onLeave', 'On leave', '请假'],
] as const;

function ResetAttendanceAction({ onReset }: { onReset: () => boolean }) {
  const { t } = useLocale();
  const [outcome, setOutcome] = useState<'success' | 'failure'>();
  const label = t('Reset today’s attendance', '重置今日出勤');

  return (
    <div className="board-links">
      <AttendanceConfirmationAction
        className="secondary-button"
        label={label}
        question={t('Reset today’s attendance?', '确定重置今日出勤吗？')}
        instruction={t(
          'This clears today’s attendance and pickups and marks every student as awaiting check-in. The roster and earlier dates will be preserved.',
          '这会清除今天的签到、签退和接领状态，所有学生回到待签到。学生名册和以往日期的出勤会保留。',
        )}
        confirmLabel={t('Confirm reset', '确认重置')}
        onConfirm={() => setOutcome(onReset() ? 'success' : 'failure')}
      >
        {label}
      </AttendanceConfirmationAction>
      {outcome && (
        <p className="pickup-status" role="status">
          {outcome === 'success'
            ? t('Today’s attendance was reset.', '今日出勤已重置。')
            : t(
                'Could not save the reset. Try again.',
                '无法保存本次重置，请重试。',
              )}
        </p>
      )}
    </div>
  );
}

export function AttendancePanel({
  roster,
  records,
  onClockIn,
  onClockOut,
  today,
  onResetToday,
  onArchiveAndResetToday,
  onClearTodayForTesting,
  programs,
  leaves,
  onSaveLeaveReason,
  leaveActions,
  onReturnFromLeave,
  onClockInAll,
  initialFilter = 'all',
  showClockOutStaff = false,
  adminUid,
}: {
  /** The administrator's account, whose check-ins read "Administrator". */
  adminUid?: string;
  initialFilter?: 'all' | RosterStatus;
  /** Shows who checked each child in and out; administrators only. */
  showClockOutStaff?: boolean;
  /** Checks in a list of students one by one; offered in the awaiting view. */
  onClockInAll?: (ids: string[]) => Promise<void>;
  onReturnFromLeave?: (studentId: string, returnDay: string) => Promise<void>;
  /** Staff-visible leave covering today, by student. */
  leaves?: ReadonlyMap<string, StudentLeave>;
  /** Saves a corrected leave reason; resolves once the server has it. */
  onSaveLeaveReason?: (leaveId: string, reason: string) => Promise<void>;
  /** The administrator's extra actions on a leave, such as Delete. */
  leaveActions?: (leave: StudentLeave, studentName: string) => ReactNode;
  /** Enrollments for the program badge; no badge while undefined. */
  programs?: EnrollmentMap;
  roster: AttendanceChild[];
  records: DemoAttendance;
  onClockIn: (childId: string) => void;
  onClockOut: (childId: string) => void;
  today: string;
  onResetToday?: () => boolean;
  onArchiveAndResetToday?: () => Promise<void>;
  /** TEST ONLY, remove before launch: clears today with no archive. */
  onClearTodayForTesting?: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  const [filter, setFilter] = useState<'all' | RosterStatus>(initialFilter);
  function statusOf(child: AttendanceChild): RosterStatus {
    const entry = records[child.id];
    if (entry?.clockOut) return 'clockedOut';
    if (entry?.clockInAt !== undefined) return 'checkedIn';
    return leaves?.has(child.id) ? 'onLeave' : 'awaiting';
  }
  const countFor = (status: 'all' | RosterStatus) =>
    roster.filter((child) => status === 'all' || statusOf(child) === status)
      .length;
  // A filter that empties (after check-ins, say) falls back to all.
  const activeFilter = countFor(filter) > 0 ? filter : 'all';
  const orderedRoster = roster
    .filter(
      (child) => activeFilter === 'all' || statusOf(child) === activeFilter,
    )
    .sort((a, b) => rosterPriority[statusOf(a)] - rosterPriority[statusOf(b)]);
  return (
    <section
      className="panel attendance-panel"
      id="attendance"
      aria-label={t('Attendance', '出勤')}
    >
      {onClearTodayForTesting && (
        <TestDayClearAction onClear={onClearTodayForTesting} />
      )}
      {onArchiveAndResetToday && (
        <AttendanceResetAction onReset={onArchiveAndResetToday} />
      )}
      {!onArchiveAndResetToday && onResetToday && (
        <ResetAttendanceAction key={today} onReset={onResetToday} />
      )}
      <div
        className="attendance-filters"
        role="group"
        aria-label={t('Filter attendance', '筛选出勤')}
      >
        <button
          type="button"
          aria-pressed={activeFilter === 'all'}
          onClick={() => setFilter('all')}
        >
          {t('All', '全部')} <strong>{countFor('all')}</strong>
        </button>
        {/* Students on leave are left off the admin list, so the leave
            filter shows only when a roster still has one. */}
        {statusFilters
          .filter(([status]) => status !== 'onLeave' || countFor(status) > 0)
          .map(([status, en, zh]) => (
            <button
              key={status}
              type="button"
              data-status={status}
              aria-pressed={activeFilter === status}
              disabled={countFor(status) === 0}
              onClick={() => setFilter(status)}
            >
              {t(en, zh)} <strong>{countFor(status)}</strong>
            </button>
          ))}
      </div>
      {onClockInAll && activeFilter === 'awaiting' && (
        <ClockInAllAction students={orderedRoster} onConfirm={onClockInAll} />
      )}
      <ul
        className="attendance-roster"
        aria-label={t('Attendance roster', '出勤名单')}
      >
        {orderedRoster.map((child) => {
          const entry = records[child.id];
          const clockedIn = canConfirmPickup(entry);
          const leave = leaves?.get(child.id);
          return (
            <li
              className="attendance-row"
              key={child.id}
              data-status={statusOf(child)}
            >
              <div className="attendance-child">
                <h3>
                  {child.name}
                  <ProgramBadge programs={programs} studentId={child.id} />
                </h3>
                {child.classroom && (
                  <p className="pickup-status">{child.classroom}</p>
                )}
              </div>
              <div className="attendance-status" role="status">
                {entry?.clockInAt !== undefined ? (
                  <p>
                    {t('Clocked in at ', '签到时间 ')}
                    <SchoolTime at={entry.clockInAt} />
                    {showClockOutStaff && entry.clockInBy && (
                      <span className="attendance-staff">
                        {attendanceStaffLabel(
                          'in',
                          entry.clockInBy,
                          adminUid,
                          t,
                        )}
                      </span>
                    )}
                  </p>
                ) : leave ? null : (
                  // The leave details below already read "On leave".
                  <p>{t('Awaiting clock-in', '等待签到')}</p>
                )}
                {/* Shown even after a check-in, so staff see the leave. */}
                {leave && (
                  <LeaveDetails
                    leave={leave}
                    today={today}
                    studentName={child.name}
                    onReturn={
                      onReturnFromLeave && statusOf(child) === 'onLeave'
                        ? (returnDay) => onReturnFromLeave(child.id, returnDay)
                        : undefined
                    }
                    onSaveReason={onSaveLeaveReason}
                    actions={leaveActions?.(leave, child.name)}
                  />
                )}
                {entry?.parentCollectedAt !== undefined && (
                  <p>
                    {t('Awaiting staff confirmation', '等待工作人员确认接领')}
                  </p>
                )}
                {entry?.handoffAt !== undefined && (
                  <p>
                    {t('Pickup completed at ', '交接时间 ')}
                    <SchoolTime at={entry.handoffAt} />
                  </p>
                )}
                {entry?.clockOut && (
                  <p className="attendance-result">
                    {entry.clockOut.method === 'automatic'
                      ? t('Automatically clocked out at ', '自动签退时间 ')
                      : t('Clocked out at ', '签退时间 ')}
                    <SchoolTime at={entry.clockOut.at} />
                    {showClockOutStaff &&
                      entry.clockOut.byName !== undefined && (
                        <span className="attendance-staff">
                          {attendanceStaffLabel(
                            'out',
                            {
                              name: entry.clockOut.byName,
                              uid: entry.clockOut.byUid,
                            },
                            adminUid,
                            t,
                          )}
                        </span>
                      )}
                  </p>
                )}
              </div>
              {entry?.clockOut ? (
                // Leave recorded after a pickup: no new check-in until the
                // leave is deleted (owner, 2026-12-27).
                leave ? (
                  <p className="pickup-status attendance-leave-locked">
                    {t(
                      'On leave: delete the leave to clock in again.',
                      '请假中：删除请假后才能再次签到。',
                    )}
                  </p>
                ) : (
                  <ClockInAction
                    child={child}
                    onClockIn={onClockIn}
                    mode="again"
                  />
                )
              ) : clockedIn ? (
                <ClockOutAction
                  child={child}
                  onClockOut={onClockOut}
                  className="secondary-button"
                />
              ) : leave ? null : (
                // On leave: no check-in. Cancel the leave first if the
                // student comes after all.
                <ClockInAction child={child} onClockIn={onClockIn} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
