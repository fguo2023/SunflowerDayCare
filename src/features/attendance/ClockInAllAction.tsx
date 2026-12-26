import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';

/**
 * Checks in every student in the awaiting list at once (owner, 2026-12-25),
 * for a morning when the whole group arrives together. Students on leave
 * are never in the list. Each check-in is still its own checked write.
 */
export function ClockInAllAction({
  students,
  onConfirm,
  remaining = false,
}: {
  /** The teacher’s All view combines normal and make-up check-ins. */
  remaining?: boolean;
  students: { id: string; name: string }[];
  onConfirm: (ids: string[]) => Promise<void>;
}) {
  const { t } = useLocale();
  const [saving, setSaving] = useState(false);
  if (students.length === 0) return null;
  const names = students.map(({ name }) => name).join(t(', ', '、'));
  const label = remaining
    ? t(
        `Clock in remaining students (${students.length})`,
        `签到剩余学员（${students.length}）`,
      )
    : t(`Clock in all (${students.length})`, `全部签到（${students.length}）`);

  return (
    <div className="board-links clock-in-all">
      <AttendanceConfirmationAction
        className="secondary-button"
        label={label}
        question={t(
          `Clock in all ${students.length} students not yet checked in?`,
          `为未签到的 ${students.length} 名学员全部签到？`,
        )}
        instruction={t(
          `Confirm that each child is here: ${names}.`,
          `请确认每个孩子都已到园：${names}。`,
        )}
        confirmLabel={
          remaining
            ? t('Confirm clock-in', '确认签到')
            : t('Clock in all', '全部签到')
        }
        disabled={saving}
        onConfirm={() => {
          setSaving(true);
          void onConfirm(students.map(({ id }) => id)).finally(() =>
            setSaving(false),
          );
        }}
      >
        {label}
      </AttendanceConfirmationAction>
      {saving && (
        <p className="pickup-status" role="status">
          {t('Clocking in…', '正在签到…')}
        </p>
      )}
    </div>
  );
}
