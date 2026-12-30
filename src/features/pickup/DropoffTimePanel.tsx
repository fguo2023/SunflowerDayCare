import { useEffect, useId, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import { SchoolTime } from './SchoolTime';
import { AttendanceConfirmationAction } from '../attendance/AttendanceConfirmationAction';
import { AdminOnlyChoice, AdminOnlyTag, SchoolReply } from './AdminOnlyChoice';
import {
  maximumDropoffCharacters,
  maximumDropoffMinutes,
  validDropoffMessage,
  type ParentDropoff,
} from './dropoffEstimates';
import { CustomMinutesEditor } from './PickupTimePicker';
import { FunTitle } from '../../app/FunTitle';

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
  /** Arrival time and the sender’s text-free confirmation. */
  estimate?: ParentDropoff;
  /** Sends, changes or (with '') deletes the one message. */
  onSaveMessage?: (
    estimate: ParentDropoff | undefined,
    message: string,
    adminOnly?: boolean,
  ) => Promise<void>;
  onSend: (minutes: number) => Promise<void>;
  /** Withdraws the time; a message stays. */
  onCancel: () => Promise<void>;
  /** Opens a sent estimate on first render, as after tapping Change. */
  initiallyOpen?: boolean;
}) {
  const { t, w } = useLocale();
  const headingId = useId();
  const inputId = useId();
  const hintId = useId();
  const [draft, setDraft] = useState<string>();
  const [adminOnly, setAdminOnly] = useState(
    estimate?.receipt?.adminOnly === true,
  );
  const saved = estimate?.receipt !== undefined;
  const sentAdminOnly = estimate?.receipt?.adminOnly === true;
  const message = draft ?? '';
  const trimmed = message.trim();
  const count = Array.from(message).length;
  const valid = validDropoffMessage(message);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>(
    'idle',
  );
  const [editing, setEditing] = useState(initiallyOpen);
  // Any whole minute up to the server's limit, as for pickup (owner,
  // 2026-12-29); the stepper's Confirm is the confirmation step.
  const [custom, setCustom] = useState(false);
  // A sent message stays folded until Update message is tapped (owner,
  // 2026-12-29); with no message yet the box is open.
  const [messageOpen, setMessageOpen] = useState(false);
  const updateButton = useRef<HTMLButtonElement>(null);
  const messageInput = useRef<HTMLInputElement>(null);
  const customButton = useRef<HTMLButtonElement>(null);
  const returnToCustom = useRef(false);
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
      setCustom(false);
      setMessageOpen(false);
      setState('saved');
      setSent(!leaves);
      setEditing(false);
    } catch {
      setState('failed');
    }
  }
  const withdrawTime = () => run(onCancel, !saved);
  const deleteMessage = () =>
    onSaveMessage && run(() => onSaveMessage(estimate, ''), !timed);

  useEffect(() => {
    if (folded && state === 'saved') changeButton.current?.focus();
  }, [folded, state]);

  useEffect(() => {
    if (messageOpen) messageInput.current?.focus();
  }, [messageOpen]);

  useEffect(() => {
    if (!custom && returnToCustom.current) {
      returnToCustom.current = false;
      customButton.current?.focus();
    }
  }, [custom]);

  const failure = state === 'failed' && (
    <p className="pickup-status" role="alert">
      {t(
        'Not confirmed by the school service. Check the connection and try again.',
        '园所服务未确认，请检查网络后重试。',
      )}
    </p>
  );

  const minuteOptions = custom ? (
    <CustomMinutesEditor
      value={
        estimate?.expectedAt !== undefined
          ? new Date(estimate.expectedAt)
          : null
      }
      maxMinutes={maximumDropoffMinutes}
      busy={busy}
      confirmLabel={t('Send the estimated arrival', '发送预计到园时间')}
      onConfirm={(minutes) => void run(() => onSend(minutes), false)}
      onCancel={() => {
        returnToCustom.current = true;
        setCustom(false);
      }}
    />
  ) : (
    <div className="pickup-minute-options">
      {/* A tap asks first, so a stray tap sends nothing (owner, 2026-12-28). */}
      {presets.map((minutes) => (
        <AttendanceConfirmationAction
          key={minutes}
          className="secondary-button"
          disabled={busy}
          label={t(
            `${minutes} min: send the estimated arrival`,
            `${minutes} 分钟：发送预计到园时间`,
          )}
          question={t(
            `Send: ${childName} arrives in about ${minutes} min?`,
            `确定发送：约 ${minutes} 分钟后送${childName}到园吗？`,
          )}
          instruction={t(
            'Staff and the school display will see the estimated arrival time.',
            '老师和园内显示屏会看到预计到园时间。',
          )}
          confirmLabel={t('Send', '确认发送')}
          onConfirm={() => void run(() => onSend(minutes), false)}
        >
          {t(`${minutes} min`, `${minutes} 分钟`)}
        </AttendanceConfirmationAction>
      ))}
      <button
        ref={customButton}
        className="secondary-button pickup-custom-button"
        type="button"
        disabled={busy}
        aria-label={t('Custom minutes', '自定义分钟数')}
        onClick={() => setCustom(true)}
      >
        {t('Custom', '自定义')}
      </button>
    </div>
  );

  // The message can be sent or changed without opening the panel, also
  // after a time was sent (owner, 2026-12-29).
  const messageForm = onSaveMessage && (
    <form
      className="dropoff-message-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid || !trimmed || busy) return;
        void run(() => onSaveMessage(estimate, trimmed, adminOnly), false);
      }}
    >
      <label htmlFor={inputId}>
        {t(
          'Attendance message (optional, no time needed)',
          `${w('dropoffMessage')}（选填，可不选时间）`,
        )}
      </label>
      <span aria-live="polite">
        {count}/{maximumDropoffCharacters}
      </span>
      <input
        ref={messageInput}
        id={inputId}
        autoComplete="off"
        spellCheck={false}
        placeholder={
          saved
            ? t('Enter a replacement message', '请输入新留言')
            : t('e.g. Traffic', '例如：路上堵车')
        }
        value={message}
        disabled={busy}
        aria-describedby={hintId}
        aria-invalid={!valid}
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
        {saved ? t('Update message', '更新留言') : w('sendDropoffMessage')}
      </button>
      {folded && messageOpen && (
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={() => {
            setDraft(undefined);
            setMessageOpen(false);
            setState('idle');
            requestAnimationFrame(() => updateButton.current?.focus());
          }}
        >
          {t('Cancel', '取消')}
        </button>
      )}
      <AdminOnlyChoice
        checked={adminOnly}
        disabled={busy}
        onChange={(value) => {
          setAdminOnly(value);
          setState('idle');
        }}
      />
      <details className="message-hint">
        <summary>
          {t('Who can see this message?', '谁能看到这条留言？')}
        </summary>
        <p id={hintId}>
          <strong>
            {t(
              'Only teachers and administrators at this school can read your attendance message.',
              '出勤留言仅本园老师和管理员可见。',
            )}
          </strong>
          {t(
            ' Other guardians and the school display cannot see it; you can see what you sent. Up to 20 characters. You can change or delete it.',
            '其他家长和园内显示屏都看不到留言，您本人可以看到自己发送的内容。最多20个字，可修改或删除。',
          )}
        </p>
      </details>
      {!valid && (
        <p role="alert">
          {t(
            'Use one line of up to 20 characters.',
            '请用单行文字，最多20个字。',
          )}
        </p>
      )}
    </form>
  );

  if (folded)
    return (
      <section
        className="dropoff-time-panel"
        data-folded="true"
        aria-labelledby={headingId}
      >
        <h3 id={headingId}>
          <FunTitle emoji="☀️">{w('dropoff')}</FunTitle>
        </h3>
        {/* With only a message sent, the time can still be chosen here,
            above the message (owner, 2026-12-28). */}
        {!timed && (
          <>
            <p className="pickup-status">
              {t('Minutes until you arrive?', `还有几分钟送${childName}到园？`)}
            </p>
            {minuteOptions}
          </>
        )}
        {timed && (
          <p className="pickup-status" role="status">
            {estimate?.arrived
              ? t('Arrived for drop-off at ', '送园已到达：')
              : t('Sent: expected at ', '已发送：预计 ')}
            <SchoolTime at={estimate!.expectedAt!} />
            {!estimate?.arrived && t('', ' 到园')}
          </p>
        )}
        {saved && (
          <p className="pickup-status" role="status">
            {sentAdminOnly
              ? t(
                  'Attendance message sent. Only administrators can read it.',
                  `${w('dropoffMessage')}已发送，仅本园管理员可见。`,
                )
              : t(
                  'Attendance message sent. Only teachers and administrators can read it.',
                  `${w('dropoffMessage')}已发送，仅本园老师和管理员可见。`,
                )}
          </p>
        )}
        {estimate?.receipt?.message && (
          <p className="dropoff-message">
            <span className="dropoff-message-label">
              {t('Your message: ', '您的留言：')}
              {sentAdminOnly && <AdminOnlyTag />}
            </span>
            <bdi>{estimate.receipt.message}</bdi>
          </p>
        )}
        {estimate?.receipt?.message && (
          <SchoolReply
            reply={estimate.receipt.reply}
            seen={estimate.receipt.seen}
          />
        )}
        {!estimate && (
          <p className="pickup-status" role="status">
            {t('Sent.', '已发送。')}
          </p>
        )}
        {(!saved || messageOpen) && messageForm}
        <div className="board-links">
          {/* The message form is already open above, so Change is only
              for the sent time (owner, 2026-12-29). */}
          {timed && !estimate?.arrived && (
            <button
              ref={changeButton}
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft(estimate?.receipt?.message);
                setAdminOnly(sentAdminOnly);
                setEditing(true);
                setState('idle');
              }}
            >
              {t('Change time', '修改时间')}
            </button>
          )}
          {saved && onSaveMessage && !messageOpen && (
            <button
              ref={updateButton}
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft(estimate?.receipt?.message);
                setAdminOnly(sentAdminOnly);
                setMessageOpen(true);
                setState('idle');
              }}
            >
              {t('Update message', '更新留言')}
            </button>
          )}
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
          {timed && !estimate?.arrived && (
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
        {estimate?.arrived
          ? w('dropoff')
          : t(
              `Drop-off: minutes until you arrive with ${childName}?`,
              `送园：您还有几分钟送${childName}到园？`,
            )}
      </h3>
      {timed ? (
        <p className="pickup-status" role="status">
          {estimate?.arrived
            ? t('Arrived for drop-off at ', '送园已到达：')
            : t('Estimated arrival sent: ', '已发送预计到园时间：')}
          <SchoolTime at={estimate!.expectedAt!} />
        </p>
      ) : (
        <p className="pickup-status">
          {t(
            'The optional arrival time is visible on the school display.',
            '预计到园时间选填，园内显示屏会显示时间。',
          )}
        </p>
      )}
      {!estimate?.arrived && minuteOptions}
      {messageForm}
      {estimate && (
        <div className="board-links">
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(undefined);
              setEditing(false);
              setMessageOpen(false);
              setState('idle');
            }}
          >
            {t('Close', '收起')}
          </button>
          {timed && !estimate?.arrived && (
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
