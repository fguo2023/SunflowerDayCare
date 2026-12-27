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

/**
 * TEST ONLY, remove before launch (owner, 2026-12-27): clears today's
 * attendance and pickups with no archive, back to before opening.
 */
export function TestDayClearAction({
  onClear,
}: {
  onClear: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  const [outcome, setOutcome] = useState<
    'clearing' | 'success' | 'off' | 'failure'
  >();
  const label = t('Test: reset student attendance', '测试重置学生出勤');

  function clear() {
    setOutcome('clearing');
    void onClear().then(
      () => setOutcome('success'),
      (error: unknown) =>
        setOutcome(
          error instanceof Error && error.name === 'TestToolsOffError'
            ? 'off'
            : 'failure',
        ),
    );
  }

  return (
    <div className="board-links test-only-action">
      <AttendanceConfirmationAction
        className="secondary-button"
        label={label}
        question={t(
          'Test: reset today’s student attendance and pickups?',
          '测试重置今天的学生出勤和接领状态？',
        )}
        instruction={t(
          'Deletes today’s check-ins, clock-outs, saved or reset report, arrival notices and pickup estimates, with no archive and no undo. Every student goes back to awaiting check-in, as before opening. For testing only.',
          '删除今天的签到、签退、已保存或重置的报表、到园通知和预计到园时间，不归档，不能撤销。所有学员回到开园前的待签到状态。仅用于测试。',
        )}
        confirmLabel={t('Reset for testing', '确认测试重置')}
        onConfirm={clear}
        disabled={outcome === 'clearing'}
      >
        {label}
      </AttendanceConfirmationAction>
      <p className="pickup-status test-only-note">
        {t(
          'For testing only. Remove before real use.',
          '仅用于测试，正式使用时删除。',
        )}
      </p>
      {outcome === 'clearing' && (
        <p className="pickup-status" role="status">
          {t('Resetting for testing…', '正在测试重置…')}
        </p>
      )}
      {outcome === 'success' && (
        <p className="pickup-status" role="status">
          {t(
            'Reset for testing. Every student is awaiting check-in.',
            '测试重置完成，所有学员回到待签到。',
          )}
        </p>
      )}
      {outcome === 'off' && (
        <p className="pickup-status" role="alert">
          {t(
            'Test tools are off for this school. Set testTools to true on the school record in the console first.',
            '本园未开启测试工具。请先在控制台把园所记录的 testTools 设为 true。',
          )}
        </p>
      )}
      {outcome === 'failure' && (
        <p className="pickup-status" role="alert">
          {t(
            'The test reset did not finish; part of today may already be cleared. Refresh and try again.',
            '测试重置未完成，部分数据可能已删除。请刷新后重试。',
          )}
        </p>
      )}
    </div>
  );
}
