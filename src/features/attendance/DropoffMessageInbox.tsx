import { useState } from 'react';
import { useLocale } from '../../app/locale';
import type { DropoffInbox } from './useDropoffMessages';
import { relationshipLabel } from '../pickup/guardianRelationship';
import { SchoolTime } from '../pickup/SchoolTime';
import { AdminOnlyTag } from '../pickup/AdminOnlyChoice';

export function DropoffReminder({ count }: { count: number }) {
  const { t } = useLocale();
  if (count === 0) return null;
  return (
    <span className="dropoff-unread" role="status" aria-atomic="true">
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
 * device; Delete removes it for everyone after a second tap.
 */
export function DropoffMessageInbox({
  names,
  unread,
  markSeen,
  kind = 'dropoff',
  onDelete,
}: DropoffInbox & {
  kind?: 'dropoff' | 'pickup';
  onDelete?: (studentId: string) => Promise<void>;
}) {
  const { t, localize } = useLocale();
  const [confirming, setConfirming] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const [failed, setFailed] = useState(false);
  if (unread.length === 0) return null;
  const title =
    kind === 'pickup'
      ? t('Unread pickup messages', '待读接领留言')
      : t('Unread attendance messages', '待读出勤留言');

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

  return (
    <section className="panel dropoff-inbox" aria-label={title}>
      <h2>
        {title} <strong>{unread.length}</strong>
      </h2>
      <ul className="dropoff-inbox-list">
        {unread.map(([id, estimate]) => {
          const name = names.get(id)!;
          return (
            <li key={id}>
              <p>
                <strong>{name}</strong>
                {' · '}
                {relationshipLabel(estimate.relationship, localize)}
                {estimate.expectedAt !== undefined && (
                  <>
                    {t(' expected at ', ' 预计 ')}
                    <SchoolTime at={estimate.expectedAt} />
                    {t('', ' 到园')}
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
              <div className="dropoff-inbox-actions">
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
      {unread.length > 1 && (
        <button
          type="button"
          className="secondary-button"
          onClick={() => markSeen(unread)}
        >
          {t('Mark all read', '全部已读')}
        </button>
      )}
    </section>
  );
}
