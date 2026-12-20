import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from './AttendanceConfirmationAction';

export function AttendanceResetAction({
  onReset,
}: {
  onReset: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [outcome, setOutcome] = useState<'saving' | 'success' | 'failure'>();
  const label = t('Reset today’s attendance', '重置今日出勤');

  function reset() {
    setOutcome('saving');
    void onReset().then(
      () => setOutcome('success'),
      () => setOutcome('failure'),
    );
  }

  return (
    <div className="board-links">
      <AttendanceConfirmationAction
        className="secondary-button"
        label={label}
        question={t(
          'Archive and reset today’s attendance?',
          '先归档再重置今日出勤？',
        )}
        instruction={t(
          'The current attendance will be saved for reports before students return to awaiting check-in. Pickup requests and their history are retained. Verify any unfinished handoff in person; this reset does not confirm a pickup.',
          '当前出勤会先归档供报表使用，再将学生恢复为待签到。接领请求及历史会保留。未完成交接须当面核实；重置不代表确认接领。',
        )}
        confirmLabel={t('Archive and reset', '归档并重置')}
        onConfirm={reset}
        disabled={outcome === 'saving'}
      >
        {label}
      </AttendanceConfirmationAction>
      {outcome === 'saving' && (
        <p className="pickup-status" role="status">
          {t('Archiving and resetting attendance…', '正在归档并重置出勤…')}
        </p>
      )}
      {outcome === 'success' && (
        <p className="pickup-status" role="status">
          {t(
            'Attendance was archived and reset. Pickup requests were retained.',
            '出勤已归档并重置，接领请求已保留。',
          )}
        </p>
      )}
      {outcome === 'failure' && (
        <p className="pickup-status" role="alert">
          {t(
            'The attendance archive and reset did not complete. Refresh the current data before trying again.',
            '归档和重置未完成。请先刷新当前数据，再重试。',
          )}
        </p>
      )}
    </div>
  );
}
