import { DeviceClock } from '../../app/DeviceClock';
import { useState, type ReactNode } from 'react';
import { FontSizeToggle, useFontSize } from '../../app/fontSize';
import { WordingToggle } from '../../app/WordingToggle';
import { DisplaySettings, useDisplayFit } from './DisplaySettings';
import {
  ClockFormatToggle,
  ClockSecondsToggle,
  DisplayThemeToggle,
  LanguageToggle,
  useLocale,
} from '../../app/locale';
import type { ArrivalChimeStatus } from '../pickup/arrivalChime';
import type { ArrivalSpeechStatus } from '../pickup/arrivalSpeech';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  formatPickupCountdown,
  pickupSecondsRemaining,
} from '../pickup/schoolPickupTime';
import { usePickupClock } from '../pickup/usePickupClock';
import {
  awaitingCheckInLabel,
  isExpectedToday,
  onLeaveLabel,
  type AbsenceWindow,
} from './absenceWindow';
import { attendanceGroups, buildAttendanceRoster } from './attendanceRoster';
import type { DemoAttendance } from './demoAttendance';
import {
  relationshipLabel,
  type RelationshipChoice,
} from '../pickup/guardianRelationship';
import type { DisplayAttendanceTimes } from './firebaseAttendance';
import type { DropoffTime } from '../pickup/dropoffEstimates';

export type DisplayChild = { id: string; displayName: string };

export function AttendanceDisplay({
  signOutButton,
  roster,
  records,
  arrivals,
  upcoming,
  embedded = false,
  attendanceTimes,
  confirmedAttendance,
  syncStatus,
  staleSince,
  onReconnect,
  chime,
  speech,
  renderAbsentName,
  absenceWindow,
  dropoffs,
}: {
  /** Parents' drop-off estimates before check-in, by student. */
  dropoffs?: ReadonlyMap<string, DropoffTime>;
  signOutButton?: ReactNode;
  roster: DisplayChild[];
  records: DemoAttendance;
  arrivals: {
    child: DisplayChild;
    arrivedAt: Date;
    status?: 'arrived' | 'cancelled' | 'completed';
    /** The display names the relationship only, never the parent. */
    relationship?: RelationshipChoice;
  }[];
  upcoming: {
    child: DisplayChild;
    expectedAt: Date;
    relationship?: RelationshipChoice;
  }[];
  embedded?: boolean;
  attendanceTimes?: ReadonlyMap<string, DisplayAttendanceTimes>;
  confirmedAttendance?: ReadonlySet<string>;
  syncStatus?: 'loading' | 'failed';
  /** When set, the connection was lost at about this time and the board may be out of date. */
  staleSince?: number;
  onReconnect?: () => void;
  chime?: { status: ArrivalChimeStatus; onToggle: () => void };
  speech?: { status: ArrivalSpeechStatus; onToggle: () => void };
  renderAbsentName?: (child: DisplayChild) => ReactNode;
  /** Who is expected today and who is on leave; never marks anyone absent. */
  absenceWindow?: AbsenceWindow;
}) {
  const { t, localize, displayClockSeconds, displayTheme, w } = useLocale();
  const Heading = embedded ? 'h2' : 'h1';
  const [size, changeSize] = useFontSize('sunflower-connect-display-font-size');
  const [fit, changeFit] = useDisplayFit();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const now = usePickupClock();
  // Absence is counted only in reports; the board says awaiting check-in.
  const notArrivedLabel = awaitingCheckInLabel;
  const groupLabel = (key: string, label: readonly [string, string]) =>
    localize(key === 'notArrived' ? notArrivedLabel : label);
  const confirmed = (child: DisplayChild) =>
    confirmedAttendance === undefined || confirmedAttendance.has(child.id);
  // Only students expected today, or already with attendance or a pickup.
  const expected = (child: DisplayChild) =>
    isExpectedToday(absenceWindow, child.id) ||
    records[child.id] !== undefined ||
    attendanceTimes?.has(child.id) === true ||
    arrivals.some((arrival) => arrival.child.id === child.id) ||
    upcoming.some((plan) => plan.child.id === child.id);
  // A drop-off notice alone does not change attendance or absence totals.
  const unlisted = roster.filter(
    (child) =>
      dropoffs?.get(child.id)?.expectedAt !== undefined &&
      confirmed(child) &&
      !absenceWindow?.onLeave?.has(child.id) &&
      !expected(child),
  );
  roster = roster.filter(expected);
  const waiting = roster.filter((child) => !confirmed(child));
  const relationshipByChild = new Map(
    arrivals.flatMap(({ child, relationship }) =>
      relationship
        ? [[child.id, relationshipLabel(relationship, localize)]]
        : [],
    ),
  );
  const expectedGuardian = new Map(
    upcoming.map(({ child, relationship }) => [
      child.id,
      relationship
        ? relationshipLabel(relationship, localize)
        : t('Parent', '家长'),
    ]),
  );
  const { rows, byStatus, arrivalsByChild, estimatesByChild } =
    buildAttendanceRoster(
      roster.filter(confirmed),
      records,
      arrivals.filter(({ child }) => confirmed(child)),
      upcoming.filter(({ child }) => confirmed(child)),
      now,
    );
  const lastClockOutFor = (id: string) =>
    attendanceTimes === undefined
      ? (records[id]?.clockOut?.at ?? records[id]?.lastClockOutAt)
      : attendanceTimes.get(id)?.clockOutAt;
  const latestClockInFor = (id: string) =>
    attendanceTimes === undefined
      ? records[id]?.clockInAt
      : attendanceTimes.get(id)?.clockInAt;
  const notArrivedStudents = byStatus.notArrived.filter(
    ({ id }) =>
      !arrivalsByChild.has(id) &&
      !estimatesByChild.has(id) &&
      records[id]?.parentCollectedAt === undefined &&
      lastClockOutFor(id) === undefined,
  );
  // Students on leave get their own group; the reason is never shown here.
  const leaveStudents = notArrivedStudents.filter(
    ({ id }) => absenceWindow?.onLeave?.has(id) === true,
  );
  const leaveIdSet = new Set(leaveStudents.map(({ id }) => id));
  const absentStudents = notArrivedStudents.filter(
    ({ id }) => !leaveIdSet.has(id),
  );
  const renderNotArrived = (
    child: DisplayChild,
    status: 'notArrived' | 'unlisted',
  ) => {
    const dropoff = dropoffs?.get(child.id);
    return (
      <li
        className="tv-absent-student"
        data-status={status}
        // Morning colours stand out from the grey list (owner, 2026-12-29).
        data-dropoff={
          dropoff?.expectedAt === undefined
            ? undefined
            : dropoff.arrived
              ? 'arrived'
              : 'expected'
        }
        key={child.id}
      >
        {renderAbsentName?.(child) ?? child.displayName}
        {dropoff?.expectedAt !== undefined && (
          <span className="tv-dropoff">
            {' · '}
            {relationshipLabel(dropoff.relationship, localize)}
            {dropoff.arrived
              ? t(' arrived at ', '已到园 · ')
              : t(' expected at ', '预计 ')}
            <SchoolTime at={dropoff.expectedAt} shortZone />
            {!dropoff.arrived && t('', ' 到园')}
          </span>
        )}
      </li>
    );
  };
  const absentIds = new Set(notArrivedStudents.map(({ id }) => id));
  const countFor = (key: (typeof attendanceGroups)[number]['key']) =>
    byStatus[key].length - (key === 'notArrived' ? leaveStudents.length : 0);
  const detailedRows = rows.filter(({ child }) => !absentIds.has(child.id));

  return (
    <section
      className="tv-attendance"
      data-tv-size={embedded ? undefined : size}
      data-tv-fit={embedded ? undefined : fit}
      data-theme={embedded ? 'light' : displayTheme}
      aria-labelledby="tv-attendance-heading"
      data-stale={staleSince !== undefined || undefined}
    >
      <header className="tv-attendance-heading">
        <Heading id="tv-attendance-heading">
          {embedded ? t('TV attendance', '电视出勤') : w('tvAttendance')}
        </Heading>
        <DeviceClock showSeconds={displayClockSeconds} />
        <ul
          className="tv-attendance-counts"
          role="list"
          aria-label={
            waiting.length
              ? t('Confirmed attendance totals', '已确认的出勤统计')
              : t('Attendance totals', '出勤统计')
          }
        >
          {/* Headcount of every active student on the board, including any
              whose attendance is still loading. */}
          <li data-status="all">
            {t('All students', '全部学员')} <strong>{roster.length}</strong>
          </li>
          {(waiting.length === 0 || rows.length > 0) &&
            attendanceGroups
              .filter(
                ({ key }) =>
                  (key !== 'needsCheckIn' && key !== 'awaitingClockOut') ||
                  byStatus[key].length > 0,
              )
              .map(({ key, label }) => (
                <li data-status={key} key={key}>
                  {groupLabel(key, label)} <strong>{countFor(key)}</strong>
                </li>
              ))}
          {leaveStudents.length > 0 && (
            <li data-status="onLeave">
              {localize(onLeaveLabel)} <strong>{leaveStudents.length}</strong>
            </li>
          )}
          {syncStatus === 'loading' && staleSince === undefined && (
            <li>
              <span role="status">
                {t(
                  'Syncing attendance and pickup updates…',
                  '正在同步出勤和接领信息…',
                )}
              </span>
            </li>
          )}
          {syncStatus === 'failed' && (
            <li className="board-links">
              <span role="alert">
                {t(
                  'Some attendance updates could not load.',
                  '部分出勤或接领信息暂时无法读取。',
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
        {!embedded && (
          <div className="tv-header-tools">
            {chime && (
              <button
                type="button"
                className="secondary-button language-toggle tv-sound-toggle"
                data-active={chime.status === 'on'}
                data-display-sound="chime"
                disabled={chime.status === 'unsupported'}
                onClick={chime.onToggle}
              >
                {/* The label names the next action, so aria-pressed is not used. */}
                {chime.status === 'on'
                  ? t('Turn off sound', '关闭提示音')
                  : chime.status === 'unsupported'
                    ? t('Sound unavailable', '不支持提示音')
                    : t('Turn on sound', '开启提示音')}
              </button>
            )}
            {speech && (
              <button
                type="button"
                className="secondary-button language-toggle tv-sound-toggle"
                data-active={speech.status === 'on'}
                data-display-sound="voice"
                onClick={speech.onToggle}
              >
                {speech.status === 'on'
                  ? t('Turn off voice', '关闭语音')
                  : t('Turn on voice', '开启语音')}
              </button>
            )}
            <FontSizeToggle fontSize={size} onChange={changeSize} steadyWidth />
            <WordingToggle />
            <button
              className="secondary-button language-toggle tv-screen-toggle"
              type="button"
              aria-expanded={settingsOpen}
              aria-controls="tv-screen-settings"
              onClick={() => setSettingsOpen(!settingsOpen)}
            >
              {settingsOpen
                ? t('Close settings', '收起设置')
                : t('Screen settings', '屏幕设置')}
            </button>
            <LanguageToggle />
          </div>
        )}
      </header>
      {!embedded && (
        <DisplaySettings open={settingsOpen} fit={fit} onChange={changeFit}>
          <ClockFormatToggle />
          <ClockSecondsToggle />
          <DisplayThemeToggle />
          {signOutButton}
        </DisplaySettings>
      )}
      {(chime?.status === 'waiting' || speech?.status === 'waiting') && (
        <p className="tv-sync-notice" role="status">
          {t(
            'Sound and voice settings are remembered. Tap anywhere on the screen to turn them back on (the browser requires a tap after reloading).',
            '已记住提示音和语音设置。请点击屏幕任意处恢复（浏览器要求刷新后先点击一次）。',
          )}
        </p>
      )}
      {chime?.status === 'blocked' && (
        <p className="tv-sync-notice" role="alert">
          {t(
            'The browser did not allow sound. Press “Turn on sound” again.',
            '浏览器未允许播放提示音，请再次点击「开启提示音」。',
          )}
        </p>
      )}
      {speech?.status === 'unavailable' && (
        <p className="tv-sync-notice" role="alert">
          {t(
            'No local voice is available for this language. Check the device voice settings and try again.',
            '此语言没有可用的本地语音，请检查设备语音设置后重试。',
          )}
        </p>
      )}
      {speech?.status === 'failed' && (
        <p className="tv-sync-notice" role="alert">
          {t(
            'Voice playback failed. Check the device and turn voice on again.',
            '语音播放失败，请检查设备后重新开启语音。',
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
      {rows.length === 0 && waiting.length === 0 && unlisted.length === 0 ? (
        <p className="pickup-status">
          {t('No students on the attendance roster.', '出勤名单暂无学生。')}
        </p>
      ) : (
        <ul
          className="tv-roster"
          data-grouped-only={
            (detailedRows.length === 0 && waiting.length === 0) || undefined
          }
          role="list"
          aria-label={t('Attendance roster', '出勤名单')}
        >
          {detailedRows.map(
            ({ group: { key, label }, child: { id, displayName } }) => {
              const arrivedAt =
                key === 'pickedUp' ? undefined : arrivalsByChild.get(id);
              const expectedAt =
                key === 'pickedUp' ? undefined : estimatesByChild.get(id);
              const reportedAt =
                key === 'pickedUp' ? undefined : records[id]?.parentCollectedAt;
              const remaining = expectedAt
                ? pickupSecondsRemaining(expectedAt, now)
                : 0;
              const lastClockOut = lastClockOutFor(id);
              const latestClockIn = latestClockInFor(id);
              const showCheckInLabel =
                key !== 'checkedIn' || lastClockOut !== undefined;
              return (
                <li className="tv-student" data-status={key} key={id}>
                  <strong className="tv-student-name">{displayName}</strong>
                  <div className="tv-attendance-info">
                    <p className="tv-student-status">
                      {groupLabel(key, label)}
                      {key === 'pickedUp' && ` · ${t('Clocked out', '已签退')}`}
                    </p>
                    {(latestClockIn !== undefined ||
                      lastClockOut !== undefined) && (
                      <div className="tv-attendance-times">
                        {latestClockIn !== undefined && (
                          <span>
                            <span
                              className={
                                showCheckInLabel ? undefined : 'visually-hidden'
                              }
                            >
                              {t('Latest check-in', '最新签到')}
                            </span>{' '}
                            <SchoolTime at={latestClockIn} shortZone />
                          </span>
                        )}
                        {lastClockOut !== undefined && (
                          <span>
                            {t('Last clock-out', '最后签退')}{' '}
                            <SchoolTime at={lastClockOut} shortZone />
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {reportedAt !== undefined ? (
                    <div className="tv-pickup-detail tv-pickup-arrival">
                      <SchoolTime at={reportedAt} shortZone />
                      <strong>
                        {t(
                          'Awaiting staff confirmation',
                          '等待工作人员确认接领',
                        )}
                      </strong>
                    </div>
                  ) : arrivedAt ? (
                    <div className="tv-pickup-detail tv-pickup-arrival">
                      <SchoolTime at={arrivedAt} shortZone />
                      <strong>
                        {relationshipByChild.get(id)
                          ? t(
                              `${relationshipByChild.get(id)} arrived`,
                              `${relationshipByChild.get(id)}已到园`,
                            )
                          : w('tvArrived')}
                      </strong>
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
                              : t('Expected', '预计到园')}{' '}
                            <SchoolTime at={expectedAt} shortZone />
                          </span>
                          <span className="tv-expected-guardian">
                            {t(
                              `Pickup: ${expectedGuardian.get(id)}`,
                              `预计接领人：${expectedGuardian.get(id)}`,
                            )}
                          </span>
                        </span>
                        <strong
                          className="tv-countdown"
                          role="timer"
                          aria-label={t(
                            `Time remaining for ${displayName}`,
                            `${displayName} 的${w('tvCountdown')}`,
                          )}
                        >
                          {formatPickupCountdown(remaining)}
                        </strong>
                      </div>
                    )
                  )}
                </li>
              );
            },
          )}
          {waiting.map(({ id, displayName }) => (
            <li className="tv-student" data-status="loading" key={id}>
              <strong className="tv-student-name">{displayName}</strong>
              <p className="tv-student-status tv-attendance-info">
                {t('Attendance pending', '出勤待同步')}
              </p>
            </li>
          ))}
          {unlisted.length > 0 && (
            <li className="tv-absent-group">
              <p className="tv-absent-heading">
                {t('Unscheduled drop-offs', '名单外送园')}
              </p>
              <ul className="tv-absent-list" role="list">
                {unlisted.map((child) => renderNotArrived(child, 'unlisted'))}
              </ul>
            </li>
          )}
          {absentStudents.length > 0 && (
            <li className="tv-absent-group">
              <p className="tv-absent-heading">
                {localize(notArrivedLabel)}{' '}
                <strong>{absentStudents.length}</strong>
              </p>
              <ul
                className="tv-absent-list"
                role="list"
                aria-label={t('Students awaiting check-in', '待签到学生')}
              >
                {absentStudents.map((child) =>
                  renderNotArrived(child, 'notArrived'),
                )}
              </ul>
            </li>
          )}
          {leaveStudents.length > 0 && (
            <li className="tv-absent-group" data-status="onLeave">
              <p className="tv-absent-heading">
                {localize(onLeaveLabel)} <strong>{leaveStudents.length}</strong>
              </p>
              <ul
                className="tv-absent-list"
                role="list"
                aria-label={t('Students on leave', '请假学生')}
              >
                {leaveStudents.map((child) => (
                  <li
                    className="tv-absent-student"
                    data-status="onLeave"
                    key={child.id}
                  >
                    {renderAbsentName?.(child) ?? child.displayName}
                  </li>
                ))}
              </ul>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
