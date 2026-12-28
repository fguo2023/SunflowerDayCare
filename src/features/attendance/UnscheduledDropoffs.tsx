import { useLocale } from '../../app/locale';
import type { DropoffEstimate } from '../pickup/dropoffEstimates';
import { isExpectedToday, type AbsenceWindow } from './absenceWindow';
import type { DemoAttendance } from './demoAttendance';
import { DropoffEstimateNote } from './PickupReadyAction';

/** A parent's notice cannot add a student to the day's check-in list. */
export function UnscheduledDropoffs({
  roster,
  records,
  absenceWindow,
  dropoffs,
}: {
  roster: readonly { id: string; name: string }[];
  records: DemoAttendance;
  absenceWindow: AbsenceWindow;
  dropoffs?: ReadonlyMap<string, DropoffEstimate>;
}) {
  const { t } = useLocale();
  if (!dropoffs?.size) return null;
  const notices = roster.flatMap(({ id, name }) => {
    const estimate = dropoffs.get(id);
    if (
      !estimate ||
      records[id] ||
      absenceWindow.onLeave?.has(id) ||
      isExpectedToday(absenceWindow, id)
    )
      return [];
    return (
      <li key={id} className="attendance-row">
        <strong>{name}</strong>
        <DropoffEstimateNote estimate={estimate} />
      </li>
    );
  });
  if (!notices.length) return null;
  return (
    <section className="panel attendance-panel" aria-live="polite">
      <h3>
        {t('Drop-offs outside today’s roster', '送园通知（未列入今日名单）')}
      </h3>
      <ul className="attendance-roster">{notices}</ul>
    </section>
  );
}
