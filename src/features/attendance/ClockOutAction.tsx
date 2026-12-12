import type { ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';

export function ClockOutAction({
  child,
  onClockOut,
  className,
  children,
}: {
  child: { id: string; name: string };
  onClockOut: (childId: string) => void;
  className?: string;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <AttendanceConfirmationAction
      className={className}
      label={t(
        `Confirm pickup and clock out ${child.name}`,
        `确认接领并为 ${child.name} 签退`,
      )}
      question={t(
        `Has ${child.name} been picked up?`,
        `${child.name} 已经被接走了吗？`,
      )}
      instruction={t(
        'Confirm that you verified the pickup person’s identity in person and handed over the child.',
        '请确认您已当面核验接领人的身份，并已完成孩子的交接。',
      )}
      confirmLabel={t('Confirm clock out', '确认签退')}
      onConfirm={() => onClockOut(child.id)}
    >
      {children ?? t('Confirm pickup and clock out', '确认接领并签退')}
    </AttendanceConfirmationAction>
  );
}
