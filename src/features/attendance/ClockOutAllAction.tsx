import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';

/**
 * Clocks out every student still checked in, for when all families collect
 * at once. Staff confirm in person that each child was handed off; arrival
 * notices are never proof of a handoff.
 */
export function ClockOutAllAction({
  students,
  onConfirm,
}: {
  students: { id: string; name: string }[];
  onConfirm: (ids: string[]) => Promise<void>;
}) {
  const { t } = useLocale();
  const [outcome, setOutcome] = useState<'saving' | 'done'>();
  if (students.length === 0 && outcome !== 'done') return null;
  const names = students.map(({ name }) => name).join(t(', ', '、'));
  const label = t(
    `Clock out all remaining (${students.length})`,
    `签退剩余所有学员（${students.length}）`,
  );

  return (
    <div className="board-links clock-out-all">
      {students.length > 0 && (
        <AttendanceConfirmationAction
          className="secondary-button"
          label={label}
          question={t(
            `Clock out all ${students.length} remaining students?`,
            `签退剩余的 ${students.length} 名学员？`,
          )}
          instruction={t(
            `Confirm in person that each child has been handed to an authorized adult: ${names}. An arrival notice is not proof of a handoff.`,
            `请当面确认每个孩子都已交给授权接领人：${names}。到园通知不能作为交接依据。`,
          )}
          instructionClassName="handoff-reminder"
          confirmLabel={t('Clock out all', '全部签退')}
          disabled={outcome === 'saving'}
          onConfirm={() => {
            setOutcome('saving');
            void onConfirm(students.map(({ id }) => id)).finally(() =>
              setOutcome('done'),
            );
          }}
        >
          {label}
        </AttendanceConfirmationAction>
      )}
      {outcome === 'saving' && (
        <p className="pickup-status" role="status">
          {t('Clocking out…', '正在签退…')}
        </p>
      )}
    </div>
  );
}
