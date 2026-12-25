import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';
import { lastLeaveDay, onLeaveDay, type LeaveRange } from './studentLeaves';

/** Ending leave makes check-in available. It never records attendance. */
export function EarlyReturnAction({
  name,
  leave,
  today,
  onReturn,
  className = 'secondary-button',
}: {
  name: string;
  className?: string;
  leave: LeaveRange;
  today: string;
  onReturn: (returnDay: string) => Promise<void>;
}) {
  const { t } = useLocale();
  const earliest = today > leave.startDate ? today : leave.startDate;
  const [returnDay, setReturnDay] = useState(earliest);
  const last = onLeaveDay(leave, returnDay) && lastLeaveDay(returnDay, today);
  const [status, setStatus] = useState<'saving' | 'saved' | 'failed'>();
  async function confirm() {
    if (!last) return;
    setStatus('saving');
    try {
      await onReturn(returnDay);
      setStatus('saved');
    } catch {
      setStatus('failed');
    }
  }
  return (
    <span className="leave-return">
      <AttendanceConfirmationAction
        className={className}
        label={t(`Early return for ${name}`, `为 ${name} 办理提前返园`)}
        question={t(`When will ${name} return?`, `${name} 哪天返园？`)}
        onOpen={() => {
          setReturnDay(earliest);
          setStatus(undefined);
        }}
        fields={
          <label className="family-field">
            {t('Early return date', '提前返园日期')}
            <input
              type="date"
              required
              min={earliest}
              max={leave.endDate}
              value={returnDay}
              onChange={(event) => setReturnDay(event.currentTarget.value)}
            />
          </label>
        }
        instruction={
          !last
            ? t(
                `Choose a date from ${earliest} through ${leave.endDate}.`,
                `请选择 ${earliest} 至 ${leave.endDate} 之间的日期。`,
              )
            : returnDay === leave.startDate
              ? t(
                  'Returning on the first day cancels this leave. Check in separately on arrival.',
                  '返园日为请假首日，将取消本次请假。学员到园后仍需单独签到。',
                )
              : t(
                  `Leave continues through ${last}. Check in separately on arrival on ${returnDay}.`,
                  `请假保留至 ${last}。${returnDay} 到园后仍需单独签到。`,
                )
        }
        confirmDisabled={!last}
        confirmLabel={t('Confirm return date', '确认返园日期')}
        disabled={status === 'saving'}
        onConfirm={() => void confirm()}
      >
        {status === 'saving'
          ? t('Saving…', '正在保存…')
          : t('Early return', '提前返园')}
      </AttendanceConfirmationAction>
      {status === 'saved' && (
        <span role="status">
          {t(`Return date saved: ${returnDay}`, `已保存返园日期：${returnDay}`)}
        </span>
      )}
      {status === 'failed' && (
        <span role="alert">
          {t(
            'Could not end leave. Check the dates, student status and connection.',
            '未能结束请假，请核对日期、学员状态和网络连接。',
          )}
        </span>
      )}
    </span>
  );
}
