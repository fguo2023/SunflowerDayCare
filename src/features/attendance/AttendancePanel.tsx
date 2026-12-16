import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import { AttendanceResetAction } from './AttendanceResetAction';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import { ClockInAgainAction } from './ClockInAgainAction';
import { ClockOutAction } from './ClockOutAction';
import type { DemoAttendance } from './demoAttendance';

type AttendanceChild = { id: string; name: string; classroom: string };

function ResetAttendanceAction({ onReset }: { onReset: () => boolean }) {
  const { t } = useLocale();
  const [outcome, setOutcome] = useState<'success' | 'failure'>();
  const label = t('Reset today’s attendance', '重置今日考勤');

  return (
    <div className="board-links">
      <AttendanceConfirmationAction
        className="secondary-button"
        label={label}
        question={t('Reset today’s attendance?', '确定重置今日考勤吗？')}
        instruction={t(
          'This clears today’s attendance and pickups and marks every student as awaiting check-in. The roster and earlier dates will be preserved.',
          '这会清除今天的签到、签退和接领状态，所有学生回到待签到。学生名册和以往日期的考勤会保留。',
        )}
        confirmLabel={t('Confirm reset', '确认重置')}
        onConfirm={() => setOutcome(onReset() ? 'success' : 'failure')}
      >
        {label}
      </AttendanceConfirmationAction>
      {outcome && (
        <p className="pickup-status" role="status">
          {outcome === 'success'
            ? t('Today’s attendance was reset.', '今日考勤已重置。')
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
}: {
  roster: AttendanceChild[];
  records: DemoAttendance;
  onClockIn: (childId: string) => void;
  onClockOut: (childId: string) => void;
  today: string;
  onResetToday?: () => boolean;
  onArchiveAndResetToday?: () => Promise<void>;
}) {
  const { t } = useLocale();
  return (
    <section
      className="panel attendance-panel"
      id="attendance"
      aria-labelledby="attendance-heading"
    >
      <h2 id="attendance-heading">{t('Attendance', '考勤')}</h2>
      {onArchiveAndResetToday && (
        <AttendanceResetAction onReset={onArchiveAndResetToday} />
      )}
      {!onArchiveAndResetToday && onResetToday && (
        <ResetAttendanceAction key={today} onReset={onResetToday} />
      )}
      <ul
        className="attendance-roster"
        aria-label={t('Attendance roster', '考勤名单')}
      >
        {roster.map((child) => {
          const entry = records[child.id];
          const clockedIn = entry?.clockInAt !== undefined && !entry.clockOut;
          return (
            <li className="attendance-row" key={child.id}>
              <div className="attendance-child">
                <h3>{child.name}</h3>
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
                <ClockInAgainAction child={child} onClockIn={onClockIn} />
              ) : clockedIn ? (
                <ClockOutAction
                  child={child}
                  onClockOut={onClockOut}
                  className="secondary-button"
                />
              ) : (
                <button
                  className="primary-button"
                  type="button"
                  aria-label={t(
                    `Clock in ${child.name}`,
                    `为 ${child.name} 签到`,
                  )}
                  onClick={() => onClockIn(child.id)}
                >
                  {t('Clock in', '签到')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
