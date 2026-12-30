import { useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import type { DropoffInbox } from './useDropoffMessages';
import { relationshipLabel } from '../pickup/guardianRelationship';
import { SchoolTime } from '../pickup/SchoolTime';
import { AdminOnlyTag } from '../pickup/AdminOnlyChoice';
import {
  AlreadyRepliedError,
  maximumReplyCharacters,
  validReply,
  type MessageReply,
} from '../pickup/privateMessages';

/** Messages shown before Show more. */
const shownFirst = 3;

export function DropoffReminder({ count }: { count: number }) {
  const { t } = useLocale();
  if (count === 0) return null;
  return (
    <span
      className="dropoff-unread"
      data-count={count}
      role="status"
      aria-atomic="true"
    >
      {t(
        count === 1 ? '1 unread message' : count + ' unread messages',
        count + ' 条留言待读',
      )}
    </span>
  );
}

/**
 * Today's unread messages of one kind (owner, 2026-12-28): drop-off messages
 * on Attendance, pickup messages on Pickup. Read closes a message on this
 * device; Delete removes it for everyone after a second tap. Staff may reply
 * once, in up to 20 characters; sending a reply also marks it read.
 */
export function DropoffMessageInbox({
  names,
  unread,
  markSeen,
  readOnly = false,
  kind = 'dropoff',
  onDelete,
  replies,
  onReply,
}: DropoffInbox & {
  readOnly?: boolean;
  kind?: 'dropoff' | 'pickup';
  onDelete?: (studentId: string) => Promise<void>;
  replies?: ReadonlyMap<string, MessageReply>;
  onReply?: (
    studentId: string,
    messageAt: number,
    reply: string,
  ) => Promise<void>;
}) {
  const { t, localize, w } = useLocale();
  const [confirming, setConfirming] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [replying, setReplying] = useState<string>();
  const formPrefix = useId();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyFailed, setReplyFailed] = useState<'taken' | 'failed'>();
  // A long list shows its first few; the rest open on request, so the
  // inbox does not push the page down (owner, 2026-12-28).
  const [expanded, setExpanded] = useState(false);
  if (unread.length === 0) return null;
  const title =
    kind === 'pickup' ? w('unreadPickupMessages') : w('unreadDropoffMessages');

  async function remove(id: string) {
    if (!onDelete || deleting) return;
    setDeleting(id);
    setFailed(false);
    try {
      await onDelete(id);
      setConfirming(undefined);
    } catch {
      setFailed(true);
    } finally {
      setDeleting(undefined);
    }
  }

  async function sendReply(entry: (typeof unread)[number]) {
    const [id, estimate] = entry;
    if (!onReply || sending || estimate.messageAt === undefined) return;
    setSending(true);
    setReplyFailed(undefined);
    try {
      await onReply(id, estimate.messageAt, draft.trim());
      setReplying(undefined);
      setDraft('');
      markSeen([entry]);
    } catch (error) {
      setReplyFailed(error instanceof AlreadyRepliedError ? 'taken' : 'failed');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="panel dropoff-inbox" aria-label={title}>
      <div className="dropoff-inbox-head">
        <h2>
          {title} <strong>{unread.length}</strong>
        </h2>
        {!readOnly && unread.length > 1 && (
          <button
            type="button"
            className="secondary-button"
            onClick={() => markSeen(unread)}
          >
            {t('Mark all read', '全部已读')}
          </button>
        )}
      </div>
      <ul className="dropoff-inbox-list">
        {(expanded ? unread : unread.slice(0, shownFirst)).map((entry) => {
          const [id, estimate] = entry;
          const name = names.get(id)!;
          const reply = replies?.get(id);
          const answered =
            reply !== undefined && reply.messageAt === estimate.messageAt;
          const canReply =
            onReply !== undefined &&
            estimate.messageAt !== undefined &&
            !answered;
          const replyingHere = replying === id && canReply;
          const formId = `${formPrefix}-reply-${id}`;
          return (
            <li key={id}>
              <p className="dropoff-inbox-meta">
                <strong>{name}</strong>
                {' · '}
                {relationshipLabel(
                  estimate.messageRelationship ?? estimate.relationship,
                  localize,
                )}
                {estimate.expectedAt !== undefined && (
                  <>
                    {estimate.arrived
                      ? t(' arrived at ', '已到园 · ')
                      : t(' expected at ', ' 预计 ')}
                    <SchoolTime at={estimate.expectedAt} />
                    {!estimate.arrived && t('', ' 到园')}
                  </>
                )}
              </p>
              <p className="dropoff-message">
                <span className="dropoff-message-label">
                  {t('Message: ', '留言：')}
                  {estimate.adminOnly && <AdminOnlyTag />}
                </span>
                <bdi>{estimate.message}</bdi>
              </p>
              {answered && (
                <p className="dropoff-message dropoff-reply">
                  <span className="dropoff-message-label">
                    {t('Replied: ', '已回复：')}
                  </span>
                  <bdi>{reply.reply}</bdi>
                </p>
              )}
              {!readOnly && replyingHere && (
                <form
                  id={formId}
                  className="dropoff-reply-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void sendReply(entry);
                  }}
                >
                  {/* size 1: Safari otherwise gives the field a width of
                      about 20 characters that can push past a narrow card. */}
                  <input
                    size={1}
                    value={draft}
                    maxLength={maximumReplyCharacters}
                    disabled={sending}
                    aria-label={t(
                      `Reply to ${name}’s message (up to 20 characters)`,
                      `回复${name}的留言（最多 20 字）`,
                    )}
                    placeholder={t('Up to 20 characters', '最多 20 字')}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      setReplyFailed(undefined);
                    }}
                  />
                  {replyFailed && (
                    <p role="alert">
                      {replyFailed === 'taken'
                        ? t(
                            'This message already has a reply.',
                            '这条留言已有回复。',
                          )
                        : t(
                            'The reply was not sent. Check the connection and try again.',
                            '回复未能发送，请检查网络后重试。',
                          )}
                    </p>
                  )}
                </form>
              )}
              {!readOnly && (
                <div
                  className={
                    replyingHere && confirming !== id
                      ? 'dropoff-inbox-actions dropoff-inbox-actions-reply'
                      : 'dropoff-inbox-actions'
                  }
                >
                  {confirming === id ? (
                    <>
                      <button
                        type="button"
                        className="secondary-button dropoff-delete"
                        disabled={deleting !== undefined}
                        aria-label={t(
                          `Delete ${name}’s message for everyone`,
                          `确认删除${name}的留言`,
                        )}
                        onClick={() => void remove(id)}
                      >
                        {deleting === id
                          ? t('Deleting…', '正在删除…')
                          : t('Confirm delete', '确认删除')}
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={deleting !== undefined}
                        onClick={() => setConfirming(undefined)}
                      >
                        {t('Cancel', '取消')}
                      </button>
                    </>
                  ) : (
                    <>
                      {/* Send and Cancel share the row with Read and Delete
                        (owner, 2026-12-28); Send submits the form above. */}
                      {replyingHere && (
                        <>
                          <button
                            type="submit"
                            form={formId}
                            className="secondary-button dropoff-send"
                            aria-label={t(
                              `Send reply to ${name}`,
                              `发送对${name}的回复`,
                            )}
                            disabled={sending || !validReply(draft)}
                          >
                            {/* Short, so the four buttons are one size. */}
                            {sending
                              ? t('Sending', '发送中')
                              : t('Send', '发送')}
                          </button>
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={sending}
                            onClick={() => {
                              setReplying(undefined);
                              setReplyFailed(undefined);
                            }}
                          >
                            {t('Cancel', '取消')}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="secondary-button"
                        aria-label={t(
                          `Mark ${name}’s message read`,
                          `${name}的留言标为已读`,
                        )}
                        onClick={() => markSeen([[id, estimate]])}
                      >
                        {t('Read', '已读')}
                      </button>
                      {canReply && !replyingHere && (
                        <button
                          type="button"
                          className="secondary-button"
                          aria-label={t(
                            `Reply to ${name}’s message`,
                            `回复${name}的留言`,
                          )}
                          onClick={() => {
                            setReplying(id);
                            setDraft('');
                            setReplyFailed(undefined);
                          }}
                        >
                          {t('Reply', '回复')}
                        </button>
                      )}
                      {onDelete && (
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={deleting !== undefined}
                          aria-label={t(
                            `Delete ${name}’s message`,
                            `删除${name}的留言`,
                          )}
                          onClick={() => {
                            setConfirming(id);
                            setFailed(false);
                          }}
                        >
                          {t('Delete', '删除')}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {failed && (
        <p role="alert">
          {t(
            'The message was not deleted. Check the connection and try again.',
            '留言未能删除，请检查网络后重试。',
          )}
        </p>
      )}
      {unread.length > shownFirst && (
        <button
          type="button"
          className="secondary-button dropoff-inbox-more"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? t('Show fewer', '收起')
            : t(
                `Show ${unread.length - shownFirst} more`,
                `显示其余 ${unread.length - shownFirst} 条`,
              )}
        </button>
      )}
    </section>
  );
}
