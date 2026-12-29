import { useLocale } from '../../app/locale';
import type { DropoffEstimate } from '../pickup/dropoffEstimates';
import { isExpectedToday, type AbsenceWindow } from './absenceWindow';
import type { DemoAttendance } from './demoAttendance';
import { DropoffEstimateNote } from './PickupReadyAction';

/**
 * The morning half of 葵籽送接 (owner, 2026-12-28): children on today's list
 * whose parent sent a drop-off time or message and who are not checked in
 * yet, soonest first. A notice is not a check-in: staff still check each
 * child in on the attendance list.
 */
export function ExpectedDropoffs({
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
  if (!dropoffs) return <p role="status">{t('Loading…', '正在读取…')}</p>;
  const last = Number.MAX_SAFE_INTEGER;
  const rows = roster
    .flatMap(({ id, name }) => {
      const estimate = dropoffs.get(id);
      return estimate &&
        !records[id] &&
        !absenceWindow.onLeave?.has(id) &&
        isExpectedToday(absenceWindow, id)
        ? [{ id, name, estimate }]
        : [];
    })
    .sort(
      (a, b) =>
        (a.estimate.expectedAt ?? last) - (b.estimate.expectedAt ?? last),
    );
  return (
    <section className="panel attendance-panel expected-dropoffs">
      <h3>{t('Expected this morning', '今天预计到园')}</h3>
      {rows.length === 0 ? (
        <p className="board-empty">
          {t(
            'No drop-off times for children not yet checked in.',
            '暂无未签到孩子的到园时间。',
          )}
        </p>
      ) : (
        <ul className="attendance-roster">
          {rows.map(({ id, name, estimate }) => (
            <li key={id} className="attendance-row">
              <strong>{name}</strong>
              <DropoffEstimateNote estimate={estimate} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
