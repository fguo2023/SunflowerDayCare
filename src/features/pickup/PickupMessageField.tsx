import { useEffect, useId, useRef, useState } from 'react';
import type { MessageReceipt } from './privateMessages';
import { useLocale } from '../../app/locale';
import { maximumDropoffCharacters } from './dropoffEstimates';
import { validPickupMessage, type PickupMessage } from './pickupMessages';
import { relationshipLabel } from './guardianRelationship';
import { SchoolTime } from './SchoolTime';

/**
 * The parent's one pickup message for today (owner, 2026-12-28), with or
 * without a countdown. Teachers and the administrator see it; the display
 * does not. Folds to a summary once the server has it.
 */
export function PickupMessageField({
  saved,
  onSave,
}: {
  saved: MessageReceipt | undefined;
  /** Sends, changes or (with '') deletes the message. */
  onSave: (
    expected: MessageReceipt | undefined,
    message: string,
  ) => Promise<void>;
}) {
  const { t } = useLocale();
  const inputId = useId();
  const hintId = useId();
  const [draft, setDraft] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>(
    'idle',
  );
  const changeButton = useRef<HTMLButtonElement>(null);
  const message = draft ?? '';
  const trimmed = message.trim();
  const valid = validPickupMessage(message);
  const busy = state === 'saving';
  const folded = saved !== undefined && !editing;

  async function save(text: string) {
    if (busy) return;
    setState('saving');
    try {
      await onSave(saved, text);
      setDraft(undefined);
      setEditing(false);
      setState('saved');
    } catch {
      setState('failed');
    }
  }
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
      <div className="pickup-message-field" data-folded="true">
        <h3>{t('Pickup message', '接领留言')}</h3>
        {saved.message && (
          <p className="dropoff-message">
            <span className="dropoff-message-label">
              {t('Your message: ', '您的留言：')}
            </span>
            <bdi>{saved.message}</bdi>
          </p>
        )}
        <p className="pickup-status" role="status">
          {t(
            'Pickup message sent. Only teachers and administrators can read it.',
            '接领留言已发送，仅本园老师和管理员可见。',
          )}
        </p>
        <div className="board-links">
          <button
            ref={changeButton}
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(saved.message);
              setEditing(true);
              setState('idle');
            }}
          >
            {t('Change message', '修改留言')}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => void save('')}
          >
            {t('Delete message', '删除留言')}
          </button>
        </div>
        {failure}
      </div>
    );

  return (
    <form
      className="dropoff-message-form pickup-message-field"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && trimmed) void save(trimmed);
      }}
    >
      <label htmlFor={inputId}>
        {t(
          'Pickup message (optional, no time needed)',
          '接领留言（选填，可不选时间）',
        )}
      </label>
      <span aria-live="polite">
        {Array.from(message).length}/{maximumDropoffCharacters}
      </span>
      <input
        id={inputId}
        autoComplete="off"
        spellCheck={false}
        value={message}
        disabled={busy}
        aria-describedby={hintId}
        aria-invalid={!valid}
        placeholder={
          saved
            ? t('Enter a replacement message', '请输入新留言')
            : t('e.g. Grandma will pick up', '例如：奶奶来接')
        }
        onChange={(event) => {
          setDraft(event.target.value);
          setState('idle');
        }}
      />
      <button
        type="submit"
        className="secondary-button"
        disabled={busy || !valid || !trimmed}
      >
        {saved
          ? t('Update message', '更新留言')
          : t('Send message', '发送留言')}
      </button>
      <p id={hintId} className="pickup-status">
        <strong>
          {t(
            'Only teachers and administrators at this school can read your pickup message.',
            '接领留言仅本园老师和管理员可见。',
          )}
        </strong>
        {t(
          ' Other guardians and the school display cannot see it; you can see what you sent. Up to 20 characters. You can change or delete it. Staff still verify the pickup person in person.',
          '其他家长和园内显示屏都看不到留言，您本人可以看到自己发送的内容。最多20个字，可修改或删除。接领时仍须当面核验身份。',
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
      {saved && (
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
      )}
      {busy && (
        <p className="pickup-status" role="status">
          {t('Sending…', '正在发送…')}
        </p>
      )}
      {failure}
    </form>
  );
}

/** Staff: today's pickup messages, above the pickup queue. */
export function PickupMessageList({
  messages,
  students,
}: {
  messages: ReadonlyMap<string, PickupMessage> | undefined;
  students: readonly { id: string; name: string }[];
}) {
  const { t, localize } = useLocale();
  const names = new Map(students.map(({ id, name }) => [id, name]));
  const shown = [...(messages ?? [])].filter(([id]) => names.has(id));
  if (shown.length === 0) return null;
  return (
    <section
      className="panel pickup-message-list"
      aria-label={t('Pickup messages', '接领留言')}
    >
      <h2>
        {t('Pickup messages', '接领留言')} <strong>{shown.length}</strong>
      </h2>
      <ul>
        {shown.map(([id, { message, submittedAt, relationship }]) => (
          <li key={id}>
            <strong>{names.get(id)}</strong>
            {' · '}
            {relationshipLabel(relationship, localize)}
            {' · '}
            <SchoolTime at={submittedAt} />
            <p className="dropoff-message">
              <span className="dropoff-message-label">
                {t('Message: ', '留言：')}
              </span>
              <bdi>{message}</bdi>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
