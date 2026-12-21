import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import { AttendanceResetAction } from './AttendanceResetAction';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import { ClockInAction } from './ClockInAction';
import { ClockOutAction } from './ClockOutAction';
import { canConfirmPickup, type DemoAttendance } from './demoAttendance';
import { ProgramBadge } from './ProgramBadge';
import type { EnrollmentMap } from './studentPrograms';

type AttendanceChild = { id: string; name: string; classroom: string };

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
  programs,
}: {
  /** Enrollments for the program badge; no badge while undefined. */
  programs?: EnrollmentMap;
  roster: AttendanceChild[];
  records: DemoAttendance;
  onClockIn: (childId: string) => void;
  onClockOut: (childId: string) => void;
  today: string;
  onResetToday?: () => boolean;
  onArchiveAndResetToday?: () => Promise<void>;
}) {
  const { t } = useLocale();
  function actionPriority(child: AttendanceChild) {
    const entry = records[child.id];
    if (entry?.clockOut) return 2;
    return canConfirmPickup(entry) ? 0 : 1;
  }
  const orderedRoster = [...roster].sort(
    (a, b) => actionPriority(a) - actionPriority(b),
  );
  return (
    <section
      className="panel attendance-panel"
      id="attendance"
      aria-label={t('Attendance', '出勤')}
    >
      {onArchiveAndResetToday && (
        <AttendanceResetAction onReset={onArchiveAndResetToday} />
      )}
      {!onArchiveAndResetToday && onResetToday && (
        <ResetAttendanceAction key={today} onReset={onResetToday} />
      )}
      <ul
        className="attendance-roster"
        aria-label={t('Attendance roster', '出勤名单')}
      >
        {orderedRoster.map((child) => {
          const entry = records[child.id];
          const clockedIn = canConfirmPickup(entry);
          return (
            <li className="attendance-row" key={child.id}>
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
                  </p>
                ) : (
                  <p>{t('Awaiting clock-in', '等待签到')}</p>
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
                  </p>
                )}
              </div>
              {entry?.clockOut ? (
                <ClockInAction
                  child={child}
                  onClockIn={onClockIn}
                  mode="again"
                />
              ) : clockedIn ? (
                <ClockOutAction
                  child={child}
                  onClockOut={onClockOut}
                  className="secondary-button"
                />
              ) : (
                <ClockInAction child={child} onClockIn={onClockIn} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
