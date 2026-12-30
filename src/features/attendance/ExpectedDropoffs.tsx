import { useLocale } from '../../app/locale';
import type { DropoffEstimate } from '../pickup/dropoffEstimates';
import { isExpectedToday, type AbsenceWindow } from './absenceWindow';
import type { DemoAttendance } from './demoAttendance';
import { DropoffEstimateNote } from './PickupReadyAction';

type DropoffRowsInput = {
  roster: readonly { id: string; name: string }[];
  records: DemoAttendance;
  absenceWindow: AbsenceWindow;
  dropoffs?: ReadonlyMap<string, DropoffEstimate>;
  unreadMessages?: ReadonlySet<string>;
};

/**
 * Children whose parent sent a drop-off time or message and who are not
 * checked in yet, soonest first. A message still in the unread inbox is not
 * repeated. 葵籽送接 also uses the count to open or fold 追光入园.
 */
export function expectedDropoffRows({
  roster,
  records,
  absenceWindow,
  dropoffs,
  unreadMessages,
}: DropoffRowsInput) {
  const last = Number.MAX_SAFE_INTEGER;
  return roster
    .flatMap(({ id, name }) => {
      const estimate = dropoffs?.get(id);
      if (!estimate || records[id] || absenceWindow.onLeave?.has(id)) return [];
      const shown = unreadMessages?.has(id)
        ? { ...estimate, message: undefined }
        : estimate;
      // A message already shown above, with no time, has nothing left here.
      if (shown.expectedAt === undefined && !shown.message) return [];
      return [
        {
          id,
          name,
          estimate: shown,
          listed: isExpectedToday(absenceWindow, id),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(Boolean(b.estimate.arrived)) -
          Number(Boolean(a.estimate.arrived)) ||
        (a.estimate.expectedAt ?? last) - (b.estimate.expectedAt ?? last),
    );
}

/**
 * The morning half of 葵籽送接 (owner, 2026-12-28), one compact line per
 * child. A child not on today's list is tagged; the notice never adds them
 * to check-in. Staff still check each child in on the list.
 */
export function ExpectedDropoffs(input: DropoffRowsInput) {
  const { t, w } = useLocale();
  if (!input.dropoffs) return <p role="status">{t('Loading…', '正在读取…')}</p>;
  const rows = expectedDropoffRows(input);
  return (
    <section className="panel expected-dropoffs" aria-live="polite">
      <h3>{w('expectedDropoffs')}</h3>
      {rows.length === 0 ? (
        <p className="board-empty">
          {t(
            'No drop-off times for children not yet checked in.',
            '暂无未签到孩子的到园时间。',
          )}
        </p>
      ) : (
        <ul className="expected-dropoff-list">
          {rows.map(({ id, name, estimate, listed }) => (
            <li key={id}>
              <strong>{name}</strong>
              {!listed && (
                <span className="expected-dropoff-tag">{w('offList')}</span>
              )}
              <DropoffEstimateNote estimate={estimate} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
