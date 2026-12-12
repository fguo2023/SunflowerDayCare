import { useLocale } from '../../app/locale';
import { SchoolTime } from '../pickup/SchoolTime';
import { ClockInAgainAction } from './ClockInAgainAction';
import type { DemoAttendance } from './demoAttendance';

type AttendanceChild = { id: string; name: string; classroom: string };

export function AttendancePanel({
  roster,
  records,
  onClockIn,
}: {
  roster: AttendanceChild[];
  records: DemoAttendance;
  onClockIn: (childId: string) => void;
}) {
  const { t } = useLocale();
  return (
    <section
      className="panel attendance-panel"
      id="attendance"
      aria-labelledby="attendance-heading"
    >
      <h2 id="attendance-heading">{t('Attendance', '考勤')}</h2>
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
                  <p>{t('Parent reported pickup', '家长已确认接走')}</p>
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
              ) : (
                !clockedIn && (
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
                )
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
