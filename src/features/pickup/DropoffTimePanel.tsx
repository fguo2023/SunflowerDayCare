import { useEffect, useId, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from './SchoolTime';
import {
  maximumDropoffCharacters,
  validDropoffMessage,
  type DropoffEstimate,
} from './dropoffEstimates';

const presets = [5, 10, 15, 20, 30, 45, 60];

/**
 * Morning drop-off (owner, 2026-12-27): before check-in a parent can send
 * the minutes until arrival, one message of up to 20 characters, or both;
 * a message needs no time. "Sent" shows only once the server confirmed it;
 * nothing is queued offline. Once sent, the panel folds to a summary.
 */
export function DropoffTimePanel({
  childName,
  estimate,
  onSaveMessage,
  onSend,
  onCancel,
  initiallyOpen = false,
}: {
  childName: string;
  /** What the server holds, if anything. */
  estimate?: DropoffEstimate;
  /** Sends, changes or (with '') deletes the one message. */
  onSaveMessage?: (
    estimate: DropoffEstimate | undefined,
    message: string,
  ) => Promise<void>;
  onSend: (minutes: number) => Promise<void>;
  /** Withdraws the time; a message stays. */
  onCancel: () => Promise<void>;
  /** Opens a sent estimate on first render, as after tapping Change. */
  initiallyOpen?: boolean;
}) {
  const { t } = useLocale();
  const headingId = useId();
  const inputId = useId();
  const hintId = useId();
  const [draft, setDraft] = useState<string>();
  const saved = estimate?.message ?? '';
  const message = draft ?? saved;
  const trimmed = message.trim();
  const count = Array.from(message).length;
  const valid = validDropoffMessage(message);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>(
    'idle',
  );
  const [editing, setEditing] = useState(initiallyOpen);
  // Stays set until the record is gone, so the panel does not reopen while
  // the confirmed snapshot is on its way.
  const [sent, setSent] = useState(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const folded = (estimate !== undefined || sent) && !editing;
  const timed = estimate?.expectedAt !== undefined;
  const busy = state === 'saving';

  async function run(action: () => Promise<void>, leaves: boolean) {
    if (busy) return;
    setState('saving');
    try {
      await action();
      setDraft(undefined);
      setState('saved');
      setSent(!leaves);
      setEditing(false);
    } catch {
      setState('failed');
    }
  }
  const withdrawTime = () => run(onCancel, !estimate?.message);
  const deleteMessage = () =>
    onSaveMessage && run(() => onSaveMessage(estimate, ''), !timed);

  useEffect(() => {
    if (folded && state === 'saved') changeButton.current?.focus();
  }, [folded, state]);

  const failure = state === 'failed' && (
    <p className="pickup-status" role="alert">
      {t(
        'Not confirmed by the school service. Check the connection and try again.',
        '园所服务未确认，请检查网络后重试。',
      )}
    </p>
  );

  if (folded)
    return (
      <section
        className="dropoff-time-panel"
        data-folded="true"
        aria-labelledby={headingId}
      >
        <h3 id={headingId}>{t('Drop-off', '送园')}</h3>
        {timed && (
          <p className="pickup-status" role="status">
            {t('Sent: expected at ', '已发送：预计 ')}
            <SchoolTime at={estimate!.expectedAt!} />
            {t('', ' 到园')}
          </p>
        )}
        {saved && (
          <p className="pickup-status" role="status">
            {t('Message sent: ', '已发送留言：')}
            <bdi>{saved}</bdi>
          </p>
        )}
        {!estimate && (
          <p className="pickup-status" role="status">
            {t('Sent.', '已发送。')}
          </p>
        )}
        <div className="board-links">
          <button
            ref={changeButton}
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setEditing(true);
              setState('idle');
            }}
          >
            {t('Change', '修改')}
          </button>
          {saved && onSaveMessage && (
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void deleteMessage()}
            >
              {t('Delete message', '删除留言')}
            </button>
          )}
          {timed && (
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void withdrawTime()}
            >
              {t('Withdraw estimate', '撤回预计时间')}
            </button>
          )}
        </div>
        {failure}
      </section>
    );

  return (
    <section className="dropoff-time-panel" aria-labelledby={headingId}>
      <h3 id={headingId}>
        {t(
          `Drop-off: minutes until you arrive with ${childName}?`,
          `送园：您还有几分钟送${childName}到园？`,
        )}
      </h3>
      {timed ? (
        <p className="pickup-status" role="status">
          {t('Estimated arrival sent: ', '已发送预计到园时间：')}
          <SchoolTime at={estimate!.expectedAt!} />
        </p>
      ) : (
        <p className="pickup-status">
          {t(
            'Optional. Teachers, administrators and the school display see it.',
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
            onClick={() => void run(() => onSend(minutes), false)}
          >
            {t(`${minutes} min`, `${minutes} 分钟`)}
          </button>
        ))}
      </div>
      {onSaveMessage && (
        <form
          className="dropoff-message-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!valid || trimmed === saved) return;
            void run(
              () => onSaveMessage(estimate, trimmed),
              trimmed === '' && !timed,
            );
          }}
        >
          <label htmlFor={inputId}>
            {t(
              'Drop-off message (optional, no time needed)',
              '送园留言（选填，可不选时间）',
            )}
          </label>
          <span aria-live="polite">
            {count}/{maximumDropoffCharacters}
          </span>
          <input
            id={inputId}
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
            disabled={busy || !valid || trimmed === saved}
          >
            {saved
              ? trimmed
                ? t('Update message', '更新留言')
                : t('Delete message', '删除留言')
              : t('Send message', '发送留言')}
          </button>
          <p id={hintId} className="pickup-status">
            {t(
              'One message a day, up to 20 characters; you can update or delete it. Teachers, administrators, the school display and the child’s other linked guardians can see it. Avoid private details.',
              '每天一条，最多20个字，发送后可更新或删除。老师、管理员、园内显示屏和孩子的其他关联家长可见，请勿填写隐私信息。',
            )}
          </p>
          {!valid && (
            <p role="alert">
              {t(
                'Use one line of up to 20 characters.',
                '请用单行文字，最多20个字。',
              )}
            </p>
          )}
        </form>
      )}
      {estimate && (
        <div className="board-links">
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(undefined);
              setEditing(false);
              setState('idle');
            }}
          >
            {t('Close', '收起')}
          </button>
          {timed && (
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void withdrawTime()}
            >
              {t('Withdraw estimate', '撤回预计时间')}
            </button>
          )}
        </div>
      )}
      {state === 'saving' && (
        <p className="pickup-status" role="status">
          {t('Sending…', '正在发送…')}
        </p>
      )}
      {failure}
    </section>
  );
}
