import { useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from './SchoolTime';
import {
  maximumDropoffCharacters,
  validDropoffMessage,
  type DropoffEstimate,
} from './dropoffEstimates';

const presets = [5, 10, 15, 20, 30, 45, 60];

/**
 * Morning drop-off (owner, 2026-12-27): before check-in a parent tells the
 * teachers how many minutes until arrival. "Sent" shows only once the
 * server confirmed it; nothing is queued offline.
 */
export function DropoffTimePanel({
  childName,
  estimate,
  onSaveMessage,
  onSend,
  onCancel,
}: {
  childName: string;
  /** The estimate the server holds, if any. */
  estimate?: DropoffEstimate;
  onSaveMessage?: (estimate: DropoffEstimate, message: string) => Promise<void>;
  onSend: (minutes: number) => Promise<void>;
  onCancel: () => Promise<void>;
}) {
  const { t } = useLocale();
  const headingId = useId();
  const hintId = useId();
  const [draft, setDraft] = useState<string>();
  const message = draft ?? estimate?.message ?? '';
  const count = Array.from(message).length;
  const valid = validDropoffMessage(message);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>(
    'idle',
  );
  async function run(action: () => Promise<void>) {
    if (state === 'saving') return;
    setState('saving');
    try {
      await action();
      setDraft(undefined);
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
      {estimate ? (
        <p className="pickup-status" role="status">
          {t('Estimated arrival sent: ', '已发送预计到园时间：')}
          <SchoolTime at={estimate.expectedAt} />
        </p>
      ) : (
        <p className="pickup-status">
          {t(
            'Optional. Staff and the school display show the estimate.',
            '选填。老师、管理员和园内显示屏可见。',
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
      {estimate && onSaveMessage && (
        <form
          className="dropoff-message-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && message.trim() !== (estimate.message ?? ''))
              void run(() => onSaveMessage(estimate, message.trim()));
          }}
        >
          <label htmlFor={hintId + '-input'}>
            {t('Drop-off message (optional)', '送园留言（选填）')}
          </label>
          <span aria-live="polite">
            {count}/{maximumDropoffCharacters}
          </span>
          <input
            id={hintId + '-input'}
            autoComplete="off"
            value={message}
            disabled={busy}
            aria-describedby={hintId}
            aria-invalid={!valid}
            placeholder={t('e.g. 5 min late', '例如：可能会迟到5分钟')}
            onChange={(event) => {
              setDraft(event.target.value);
              setState('idle');
            }}
          />
          <button
            type="submit"
            className="secondary-button"
            disabled={
              busy || !valid || message.trim() === (estimate.message ?? '')
            }
          >
            {estimate.message
              ? message.trim()
                ? t('Update', '更新留言')
                : t('Remove', '删除留言')
              : t('Send', '发送留言')}
          </button>
          <p id={hintId} className="pickup-status">
            {t(
              'Up to 10 characters. Teachers, administrators, the school display and other linked guardians can see it. Avoid private details.',
              '最多10个字。老师、管理员、园内显示屏和孩子的其他关联家长可见，请勿填写隐私信息。',
            )}
          </p>
          {!valid && (
            <p role="alert">
              {t(
                'Use one line of up to 10 characters.',
                '请用单行文字，最多10个字。',
              )}
            </p>
          )}
          {estimate.message && (
            <p className="pickup-status" role="status">
              {t('Sent: ', '已发送：')}
              <bdi>{estimate.message}</bdi>
            </p>
          )}
        </form>
      )}
      {estimate && (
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
