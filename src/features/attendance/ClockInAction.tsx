import { useState, type ReactNode } from 'react';
import { schoolDayAt, schoolTimeOn } from '../pickup/schoolPickupTime';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';

export function ClockInAction({
  child,
  onClockIn,
  showName = false,
  pickupLabel,
  mode = 'normal',
  note,
}: {
  child: { id: string; name: string };
  onClockIn: (childId: string, checkInAt?: number) => void;
  pickupLabel?: string;
  showName?: boolean;
  mode?: 'normal' | 'again' | 'makeup';
  /** A short status shown under the name, such as on leave. */
  note?: ReactNode;
}) {
  const { t } = useLocale();
  const [time, setTime] = useState('');
  const [now, setNow] = useState(Date.now);
  const makeUpAt =
    mode === 'makeup' && time
      ? schoolTimeOn(schoolDayAt(now), time)
      : undefined;
  const invalid =
    mode === 'makeup' &&
    time !== '' &&
    (makeUpAt === undefined || makeUpAt > now);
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
      className={
        showName
          ? 'teacher-student-action'
          : pickupLabel
            ? 'secondary-button'
            : undefined
      }
      label={
        pickupLabel ??
        (mode === 'normal' && !showName
          ? t(`Clock in ${child.name}`, `为 ${child.name} 签到`)
          : t(`${action}: ${child.name}`, `${action} ${child.name}`))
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
      onOpen={() => {
        setTime('');
        setNow(Date.now());
      }}
      fields={
        mode === 'makeup' && (
          <label className="family-field">
            {t(
              'Check-in time today (optional, Los Angeles)',
              '今日签到时间（选填，洛杉矶时间）',
            )}
            <input
              type="time"
              step={60}
              value={time}
              aria-invalid={invalid}
              onChange={(event) => {
                setTime(event.currentTarget.value);
                setNow(Date.now());
              }}
            />
            {invalid && (
              <span role="alert">
                {t(
                  'Choose a valid time today up to now.',
                  '请选择今天已过去的有效时间。',
                )}
              </span>
            )}
          </label>
        )
      }
      instruction={
        mode === 'makeup'
          ? t(
              'Verify attendance first. Leave blank to use the current time. Verify the pickup person separately before clock-out.',
              '请核实孩子今天确实到园。留空会记录当前时间。交接时还需核验接领人身份并签退。',
            )
          : undefined
      }
      confirmDisabled={invalid}
      onConfirm={() => onClockIn(child.id, makeUpAt)}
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
