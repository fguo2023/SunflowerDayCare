import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  autoClockOutAt,
  type ClockOutTiming,
  type DemoAttendance,
} from './demoAttendance';

type AttendanceChild = { id: string; name: string; classroom: string };

function ClockOutAction({
  child,
  handoffConfirmed,
  onClockOut,
}: {
  child: AttendanceChild;
  handoffConfirmed: boolean;
  onClockOut: (childId: string, timing: ClockOutTiming) => void;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);

  if (confirming && !handoffConfirmed) {
    return (
      <div className="clock-out-confirmation">
        <p>
          {t(
            'Confirm that you verified the pickup person’s identity in person and handed over the child.',
            '请确认您已当面核验接领人的身份，并已完成孩子的交接。',
          )}
        </p>
        <div className="board-links">
          <button
            className="secondary-button"
            type="button"
            autoFocus
            onClick={() => setConfirming(false)}
          >
            {t('Cancel', '取消')}
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={() => onClockOut(child.id, 'after-delay')}
          >
            {t('Clock out in 1 hour', '1 小时后自动签退')}
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={() => onClockOut(child.id, 'now')}
          >
            {t('Confirm clock out', '确认签退')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      className="primary-button"
      type="button"
      aria-label={t(`Clock out ${child.name}`, `为 ${child.name} 签退`)}
      onClick={() => {
        if (handoffConfirmed) onClockOut(child.id, 'now');
        else setConfirming(true);
      }}
    >
      {t('Clock out', '签退')}
    </button>
  );
}

export function AttendancePanel({
  roster,
  records,
  onClockIn,
  onClockOut,
}: {
  roster: AttendanceChild[];
  records: DemoAttendance;
  onClockIn: (childId: string) => void;
  onClockOut?: (childId: string, timing: ClockOutTiming) => void;
}) {
  const { t } = useLocale();
  return (
    <section
      className="panel attendance-panel"
      id="attendance"
      aria-labelledby="attendance-heading"
    >
      <h2 id="attendance-heading">{t('Attendance', '考勤')}</h2>
      {onClockOut && (
        <p className="pickup-status">
          {t(
            'After pickup, confirm the handoff to clock out now or in one hour.',
            '完成接领后，请确认交接，再选择立即签退或一小时后自动签退。',
          )}
        </p>
      )}
      <ul
        className="attendance-roster"
        aria-label={t('Attendance roster', '考勤名单')}
      >
        {roster.map((child) => {
          const entry = records[child.id];
          const clockedIn = entry && !entry.clockOut;
          const deadline = autoClockOutAt(entry);
          return (
            <li className="attendance-row" key={child.id}>
              <div className="attendance-child">
                <h3>{child.name}</h3>
                {child.classroom && (
                  <p className="pickup-status">{child.classroom}</p>
                )}
              </div>
              <div className="attendance-status" role="status">
                {entry ? (
                  <>
                    <p>
                      {t('Clocked in at ', '签到时间 ')}
                      <SchoolTime at={entry.clockInAt} />
                    </p>
                    {entry.handoffAt !== undefined && (
                      <p>
                        {t('Pickup completed at ', '交接时间 ')}
                        <SchoolTime at={entry.handoffAt} />
                      </p>
                    )}
                    {entry.clockOut ? (
                      <p className="attendance-result">
                        {entry.clockOut.method === 'automatic'
                          ? t('Automatically clocked out at ', '自动签退时间 ')
                          : t('Clocked out at ', '签退时间 ')}
                        <SchoolTime at={entry.clockOut.at} />
                      </p>
                    ) : (
                      deadline !== undefined && (
                        <p>
                          {t('Auto clock-out at ', '预计自动签退时间 ')}
                          <SchoolTime at={deadline} />
                        </p>
                      )
                    )}
                  </>
                ) : (
                  <p>{t('Awaiting clock-in', '等待签到')}</p>
                )}
              </div>
              {!clockedIn ? (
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
              ) : (
                onClockOut && (
                  <ClockOutAction
                    child={child}
                    handoffConfirmed={deadline !== undefined}
                    onClockOut={onClockOut}
                  />
                )
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
