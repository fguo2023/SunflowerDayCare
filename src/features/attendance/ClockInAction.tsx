import type { ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';

export function ClockInAction({
  child,
  onClockIn,
  showName = false,
  mode = 'normal',
  note,
}: {
  child: { id: string; name: string };
  onClockIn: (childId: string) => void;
  showName?: boolean;
  mode?: 'normal' | 'again' | 'makeup';
  /** A short status shown under the name, such as on leave. */
  note?: ReactNode;
}) {
  const { t } = useLocale();
  const action =
    mode === 'again'
      ? t('Clock in again', '再次签到')
      : mode === 'makeup'
        ? t('Make up check-in', '补签到')
        : t('Clock in', '签到');
  // On a name card the line reads as a status (owner, 2026-12-25): the
  // child is waiting to be clocked in; tapping the card does it.
  const cardStatus =
    mode === 'normal' ? t('Waiting to clock in', '待签到') : action;
  return (
    <AttendanceConfirmationAction
      className={showName ? 'teacher-student-action' : undefined}
      label={
        mode === 'normal' && !showName
          ? t(`Clock in ${child.name}`, `为 ${child.name} 签到`)
          : t(`${action}: ${child.name}`, `${action} ${child.name}`)
      }
      question={
        mode === 'again'
          ? t(
              `Clock in ${child.name} again?`,
              `确定为 ${child.name} 再次签到吗？`,
            )
          : mode === 'makeup'
            ? t(
                `Make up check-in for ${child.name}?`,
                `确定为 ${child.name} 补签到吗？`,
              )
            : t(`Clock in ${child.name}?`, `确定为 ${child.name} 签到吗？`)
      }
      confirmLabel={
        mode === 'again'
          ? t('Confirm clock-in', '确认再次签到')
          : mode === 'makeup'
            ? t('Confirm make-up check-in', '确认补签到')
            : t('Confirm clock-in', '确认签到')
      }
      onConfirm={() => onClockIn(child.id)}
    >
      {showName ? (
        <>
          <strong>{child.name}</strong>
          {note && <span className="teacher-student-note">{note}</span>}
          <span>{cardStatus}</span>
        </>
      ) : (
        action
      )}
    </AttendanceConfirmationAction>
  );
}
