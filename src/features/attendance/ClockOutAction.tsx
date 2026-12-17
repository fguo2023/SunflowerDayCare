import type { ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';

export function ClockOutAction({
  child,
  onClockOut,
  makeUpCheckIn = false,
  className,
  children,
}: {
  child: { id: string; name: string };
  onClockOut: (childId: string) => void;
  makeUpCheckIn?: boolean;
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
      instruction={
        makeUpCheckIn
          ? t(
              'Confirm the child attended today, you verified the pickup person’s identity in person, and you completed the handoff. This records both the missed check-in and the clock-out.',
              '请确认孩子今天确实在园、您已当面核验接领人身份，并已完成交接。确认后会补签到并签退。',
            )
          : t(
              'Confirm that you verified the pickup person’s identity in person and handed over the child.',
              '请确认您已当面核验接领人的身份，并已完成孩子的交接。',
            )
      }
      instructionClassName="handoff-reminder"
      confirmLabel={
        makeUpCheckIn
          ? t('Make up check-in and clock out', '补签到并签退')
          : t('Confirm clock out', '确认签退')
      }
      onConfirm={() => onClockOut(child.id)}
    >
      {children ?? t('Confirm pickup and clock out', '确认接领并签退')}
    </AttendanceConfirmationAction>
  );
}
