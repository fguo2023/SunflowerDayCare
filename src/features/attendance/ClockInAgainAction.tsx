import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';

export function ClockInAgainAction({
  child,
  onClockIn,
  showName = false,
}: {
  child: { id: string; name: string };
  onClockIn: (childId: string) => void;
  showName?: boolean;
}) {
  const { t } = useLocale();
  const action = t('Clock in again', '再次签到');
  return (
    <AttendanceConfirmationAction
      className={showName ? 'teacher-student-action' : undefined}
      label={t(`Clock in again: ${child.name}`, `再次签到 ${child.name}`)}
      question={t(
        `Clock in ${child.name} again?`,
        `确定为 ${child.name} 再次签到吗？`,
      )}
      confirmLabel={t('Confirm clock-in', '确认再次签到')}
      onConfirm={() => onClockIn(child.id)}
    >
      {showName ? (
        <>
          <strong>{child.name}</strong>
          <span>{action}</span>
        </>
      ) : (
        action
      )}
    </AttendanceConfirmationAction>
  );
}
