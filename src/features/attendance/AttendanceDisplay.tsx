import { LanguageToggle, useLocale } from '../../app/locale';
import type { DemoPickup, DemoPickupPlan } from '../pickup/PickupDemo';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  formatPickupCountdown,
  pickupSecondsRemaining,
} from '../pickup/schoolPickupTime';
import { usePickupClock } from '../pickup/usePickupClock';
import type { DemoAttendance } from './demoAttendance';

type DisplayChild = { id: string; displayName: string };

const groups = [
  { key: 'checkedIn', label: ['Checked in', '已签到'] },
  { key: 'notArrived', label: ['Not arrived', '未到园'] },
  { key: 'pickedUp', label: ['Picked up', '已接走'] },
] as const;

export function AttendanceDisplay({
  roster,
  records,
  arrivals,
  upcoming,
}: {
  roster: DisplayChild[];
  records: DemoAttendance;
  arrivals: DemoPickup[];
  upcoming: DemoPickupPlan[];
}) {
  const { t, localize } = useLocale();
  const now = usePickupClock();
  const arrivalsByChild = new Map(
    arrivals.map(({ child, arrivedAt }) => [child.id, arrivedAt]),
  );
  const estimatesByChild = new Map(
    upcoming.map(({ child, expectedAt }) => [child.id, expectedAt]),
  );
  const visibleChildren = new Map(roster.map((child) => [child.id, child]));
  for (const { child } of arrivals) {
    if (!visibleChildren.has(child.id)) visibleChildren.set(child.id, child);
  }
  const childrenByGroup: Record<
    (typeof groups)[number]['key'],
    DisplayChild[]
  > = { checkedIn: [], notArrived: [], pickedUp: [] };

  for (const child of visibleChildren.values()) {
    const entry = records[child.id];
    if (!entry) childrenByGroup.notArrived.push(child);
    else if (entry.clockOut || entry.handoffAt !== undefined)
      childrenByGroup.pickedUp.push(child);
    else childrenByGroup.checkedIn.push(child);
  }

  return (
    <section className="tv-attendance" aria-labelledby="attendance-heading">
      <header className="tv-attendance-heading">
        <h1 id="attendance-heading">{t('Attendance', '考勤')}</h1>
        <ul
          className="tv-attendance-counts"
          role="list"
          aria-label={t('Attendance totals', '考勤统计')}
        >
          {groups.map(({ key, label }) => (
            <li data-status={key} key={key}>
              {localize(label)} <strong>{childrenByGroup[key].length}</strong>
            </li>
          ))}
        </ul>
        <LanguageToggle />
      </header>
      {visibleChildren.size === 0 ? (
        <p className="pickup-status">
          {t('No students on the attendance roster.', '考勤名单暂无学生。')}
        </p>
      ) : (
        <ul
          className="tv-roster"
          role="list"
          aria-label={t('Attendance roster', '考勤名单')}
        >
          {groups.flatMap(({ key, label }) =>
            childrenByGroup[key].map(({ id, displayName }) => {
              const arrivedAt = arrivalsByChild.get(id);
              const expectedAt = estimatesByChild.get(id);
              const remaining = expectedAt
                ? pickupSecondsRemaining(expectedAt, now)
                : 0;
              return (
                <li className="tv-student" data-status={key} key={id}>
                  <strong className="tv-student-name">{displayName}</strong>
                  <p className="tv-student-status">
                    {localize(label)}
                    {key === 'pickedUp' && (
                      <>
                        {' '}
                        ·{' '}
                        {records[id]?.clockOut
                          ? t('Clocked out', '已签退')
                          : t('Awaiting clock-out', '等待签退')}
                      </>
                    )}
                  </p>
                  {arrivedAt ? (
                    <div className="tv-pickup-detail">
                      <strong>{t('Pickup arrived', '接领人已到园')}</strong>
                      <SchoolTime at={arrivedAt} shortZone />
                    </div>
                  ) : (
                    expectedAt && (
                      <div
                        className="tv-pickup-detail tv-pickup-estimate"
                        data-due={remaining === 0}
                      >
                        <span>
                          {remaining === 0
                            ? t('Time reached', '时间已到')
                            : t('Expected', '预计到园')}
                        </span>
                        <SchoolTime at={expectedAt} shortZone />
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
            }),
          )}
        </ul>
      )}
    </section>
  );
}
