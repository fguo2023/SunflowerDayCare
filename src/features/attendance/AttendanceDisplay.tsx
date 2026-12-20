import { DeviceClock } from '../../app/DeviceClock';
import { ClockFormatToggle, LanguageToggle, useLocale } from '../../app/locale';
import type { ArrivalChimeStatus } from '../pickup/arrivalChime';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  formatPickupCountdown,
  pickupSecondsRemaining,
} from '../pickup/schoolPickupTime';
import { usePickupClock } from '../pickup/usePickupClock';
import { attendanceGroups, buildAttendanceRoster } from './attendanceRoster';
import type { DemoAttendance } from './demoAttendance';

export type DisplayChild = { id: string; displayName: string };

export function AttendanceDisplay({
  roster,
  records,
  arrivals,
  upcoming,
  embedded = false,
  lastClockOuts,
  confirmedAttendance,
  syncStatus,
  staleSince,
  onReconnect,
  chime,
}: {
  roster: DisplayChild[];
  records: DemoAttendance;
  arrivals: {
    child: DisplayChild;
    arrivedAt: Date;
    status?: 'arrived' | 'cancelled' | 'completed';
  }[];
  upcoming: { child: DisplayChild; expectedAt: Date }[];
  embedded?: boolean;
  lastClockOuts?: ReadonlyMap<string, number>;
  confirmedAttendance?: ReadonlySet<string>;
  syncStatus?: 'loading' | 'failed';
  /** When set, the connection was lost at about this time and the board may be out of date. */
  staleSince?: number;
  onReconnect?: () => void;
  chime?: { status: ArrivalChimeStatus; onToggle: () => void };
}) {
  const { t, localize } = useLocale();
  const Heading = embedded ? 'h2' : 'h1';
  const now = usePickupClock();
  const confirmed = (child: DisplayChild) =>
    confirmedAttendance === undefined || confirmedAttendance.has(child.id);
  const waiting = roster.filter((child) => !confirmed(child));
  const { rows, byStatus, arrivalsByChild, estimatesByChild } =
    buildAttendanceRoster(
      roster.filter(confirmed),
      records,
      arrivals.filter(({ child }) => confirmed(child)),
      upcoming.filter(({ child }) => confirmed(child)),
      now,
    );

  return (
    <section
      className="tv-attendance"
      aria-labelledby="tv-attendance-heading"
      data-stale={staleSince !== undefined || undefined}
    >
      <header className="tv-attendance-heading">
        <Heading id="tv-attendance-heading">
          {embedded ? t('TV attendance', '电视考勤') : t('Attendance', '考勤')}
        </Heading>
        <ul
          className="tv-attendance-counts"
          role="list"
          aria-label={
            waiting.length
              ? t('Confirmed attendance totals', '已确认的考勤统计')
              : t('Attendance totals', '考勤统计')
          }
        >
          {(waiting.length === 0 || rows.length > 0) &&
            attendanceGroups
              .filter(
                ({ key }) =>
                  (key !== 'needsCheckIn' && key !== 'awaitingClockOut') ||
                  byStatus[key].length > 0,
              )
              .map(({ key, label }) => (
                <li data-status={key} key={key}>
                  {localize(label)} <strong>{byStatus[key].length}</strong>
                </li>
              ))}
          {syncStatus === 'loading' && staleSince === undefined && (
            <li>
              <span role="status">
                {t(
                  'Syncing attendance and pickup updates…',
                  '正在同步考勤和接领信息…',
                )}
              </span>
            </li>
          )}
          {syncStatus === 'failed' && (
            <li className="board-links">
              <span role="alert">
                {t(
                  'Some attendance updates could not load.',
                  '部分考勤或接领信息暂时无法读取。',
                )}
              </span>
              <button
                type="button"
                className="secondary-button"
                onClick={onReconnect}
              >
                {t('Reconnect', '重新连接')}
              </button>
            </li>
          )}
        </ul>
        <div className="tv-header-tools">
          <DeviceClock />
          {!embedded && chime && (
            <button
              type="button"
              className="secondary-button language-toggle tv-sound-toggle"
              aria-pressed={chime.status === 'on'}
              disabled={chime.status === 'unsupported'}
              onClick={chime.onToggle}
            >
              {chime.status === 'on'
                ? t('Sound on', '提示音已开')
                : chime.status === 'unsupported'
                  ? t('Sound unavailable', '不支持提示音')
                  : t('Turn on sound', '开启提示音')}
            </button>
          )}
          {!embedded && <ClockFormatToggle />}
          {!embedded && <LanguageToggle />}
        </div>
      </header>
      {chime?.status === 'blocked' && (
        <p className="tv-sync-notice" role="alert">
          {t(
            'The browser did not allow sound. Press “Turn on sound” again.',
            '浏览器未允许播放提示音，请再次点击「开启提示音」。',
          )}
        </p>
      )}
      {staleSince !== undefined && (
        <p className="tv-sync-notice tv-stale-notice" role="alert">
          <strong>
            {t(
              'Connection lost — may be out of date.',
              '连接中断，信息可能已过时。',
            )}
          </strong>
          {t(' Last synced before about ', '最后同步约在 ')}
          <SchoolTime at={staleSince} shortZone />
          {t('. ', ' 之前。')}
          {t(
            'It refreshes automatically when the connection returns; arrival sounds pause until then.',
            '连接恢复后会自动更新，期间暂停到园提示音。',
          )}
        </p>
      )}
      {rows.length === 0 && waiting.length === 0 ? (
        <p className="pickup-status">
          {t('No students on the attendance roster.', '考勤名单暂无学生。')}
        </p>
      ) : (
        <ul
          className="tv-roster"
          role="list"
          aria-label={t('Attendance roster', '考勤名单')}
        >
          {rows.map(({ group: { key, label }, child: { id, displayName } }) => {
            const arrivedAt =
              key === 'pickedUp' ? undefined : arrivalsByChild.get(id);
            const expectedAt =
              key === 'pickedUp' ? undefined : estimatesByChild.get(id);
            const reportedAt =
              key === 'pickedUp' ? undefined : records[id]?.parentCollectedAt;
            const remaining = expectedAt
              ? pickupSecondsRemaining(expectedAt, now)
              : 0;
            const lastClockOut =
              lastClockOuts === undefined
                ? (records[id]?.clockOut?.at ?? records[id]?.lastClockOutAt)
                : lastClockOuts.get(id);
            return (
              <li className="tv-student" data-status={key} key={id}>
                <strong className="tv-student-name">{displayName}</strong>
                <p className="tv-student-status">
                  {localize(label)}
                  {key === 'pickedUp' && ` · ${t('Clocked out', '已签退')}`}
                </p>
                {lastClockOut !== undefined && (
                  <p className="tv-student-status">
                    {t('Last clock-out', '最后签退')}{' '}
                    <SchoolTime at={lastClockOut} shortZone />
                  </p>
                )}
                {reportedAt !== undefined ? (
                  <div className="tv-pickup-detail tv-pickup-arrival">
                    <SchoolTime at={reportedAt} shortZone />
                    <strong>
                      {t('Awaiting staff confirmation', '等待工作人员确认接领')}
                    </strong>
                  </div>
                ) : arrivedAt ? (
                  <div className="tv-pickup-detail tv-pickup-arrival">
                    <SchoolTime at={arrivedAt} shortZone />
                    <strong>{t('Pickup arrived', '接领人已到园')}</strong>
                  </div>
                ) : (
                  expectedAt && (
                    <div
                      className="tv-pickup-detail tv-pickup-estimate"
                      data-due={remaining === 0}
                    >
                      <span className="tv-expected-time">
                        <span>
                          {remaining === 0
                            ? t('Time reached', '时间已到')
                            : t('Expected', '预计到园')}
                        </span>
                        <SchoolTime at={expectedAt} shortZone />
                      </span>
                      <strong
                        className="tv-countdown"
                        role="timer"
                        aria-label={t(
                          `Time remaining for ${displayName}`,
                          `${displayName} 的接领倒计时`,
                        )}
                      >
                        {formatPickupCountdown(remaining)}
                      </strong>
                    </div>
                  )
                )}
              </li>
            );
          })}
          {waiting.map(({ id, displayName }) => (
            <li className="tv-student" data-status="loading" key={id}>
              <strong className="tv-student-name">{displayName}</strong>
              <p className="tv-student-status">
                {t('Attendance pending', '考勤待同步')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
