import { useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from './SchoolTime';

const presets = [5, 10, 15, 20, 30, 45, 60];

/**
 * Morning drop-off (owner, 2026-12-27): before check-in a parent tells the
 * teachers how many minutes until arrival. "Sent" shows only once the
 * server confirmed it; nothing is queued offline.
 */
export function DropoffTimePanel({
  childName,
  expectedAt,
  onSend,
  onCancel,
}: {
  childName: string;
  /** The estimate the server holds, if any. */
  expectedAt: number | undefined;
  onSend: (minutes: number) => Promise<void>;
  onCancel: () => Promise<void>;
}) {
  const { t } = useLocale();
  const headingId = useId();
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>(
    'idle',
  );
  async function run(action: () => Promise<void>) {
    if (state === 'saving') return;
    setState('saving');
    try {
      await action();
      setState('saved');
    } catch {
      setState('failed');
    }
  }
  const busy = state === 'saving';
  return (
    <section className="dropoff-time-panel" aria-labelledby={headingId}>
      <h3 id={headingId}>
        {t(
          `Drop-off: minutes until you arrive with ${childName}?`,
          `送园：您还有几分钟送${childName}到园？`,
        )}
      </h3>
      {expectedAt !== undefined ? (
        <p className="pickup-status" role="status">
          {t('Teachers see your estimate: ', '老师已看到预计到园时间：')}
          <SchoolTime at={expectedAt} />
        </p>
      ) : (
        <p className="pickup-status">
          {t(
            'Optional. Teachers see it on the attendance list.',
            '可选，老师会在出勤列表中看到。',
          )}
        </p>
      )}
      <div className="pickup-minute-options">
        {presets.map((minutes) => (
          <button
            key={minutes}
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => void run(() => onSend(minutes))}
          >
            {t(`${minutes} min`, `${minutes} 分钟`)}
          </button>
        ))}
      </div>
      {expectedAt !== undefined && (
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() => void run(onCancel)}
        >
          {t('Withdraw estimate', '撤回预计时间')}
        </button>
      )}
      {state === 'saving' && (
        <p className="pickup-status" role="status">
          {t('Sending…', '正在发送…')}
        </p>
      )}
      {state === 'failed' && (
        <p className="pickup-status" role="alert">
          {t(
            'Not confirmed by the school service. Check the connection and try again.',
            '园所服务未确认，请检查网络后重试。',
          )}
        </p>
      )}
    </section>
  );
}
