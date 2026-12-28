import { useLocale } from '../../app/locale';
import type { DropoffInbox } from './useDropoffMessages';
import type { DropoffEstimate } from '../pickup/dropoffEstimates';
import { relationshipLabel } from '../pickup/guardianRelationship';
import { SchoolTime } from '../pickup/SchoolTime';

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

/** Keep the preview separate from both the read button and check-in actions. */
export function DropoffPreview({
  name,
  estimate,
}: {
  name?: string;
  estimate: DropoffEstimate;
}) {
  const { t, localize } = useLocale();
  const who = relationshipLabel(estimate.relationship, localize);
  return (
    <details className="dropoff-preview">
      <summary>
        <strong>{name ?? who}</strong>
        {estimate.expectedAt !== undefined && (
          <span className="dropoff-preview-time">
            <SchoolTime at={estimate.expectedAt} />
          </span>
        )}
        <bdi>{estimate.message}</bdi>
      </summary>
      {(name || estimate.expectedAt !== undefined) && (
        <p>
          {estimate.expectedAt === undefined ? (
            who
          ) : (
            <>
              {t(`${who} expects to arrive at `, `${who}预计 `)}
              <SchoolTime at={estimate.expectedAt} />
              {t('', ' 到园')}
            </>
          )}
        </p>
      )}
    </details>
  );
}

export function DropoffMessageInbox({
  names,
  unread,
  markSeen,
  compact = false,
  kind = 'dropoff',
}: DropoffInbox & { compact?: boolean; kind?: 'dropoff' | 'pickup' }) {
  const { t, localize } = useLocale();
  if (unread.length === 0) return null;
  return (
    <section
      className={
        compact ? 'panel dropoff-inbox dropoff-compact' : 'panel dropoff-inbox'
      }
      aria-label={
        kind === 'pickup'
          ? t('Unread pickup messages', '待读接领留言')
          : t('Unread drop-off messages', '待读送园留言')
      }
    >
      <h2>
        {kind === 'pickup'
          ? t('Unread pickup messages', '待读接领留言')
          : t('Unread drop-off messages', '待读送园留言')}{' '}
        <strong>{unread.length}</strong>
      </h2>
      <ul className="dropoff-inbox-list">
        {unread.map(([id, estimate]) => {
          const name = names.get(id)!;
          return (
            <li key={id}>
              {compact ? (
                <DropoffPreview name={name} estimate={estimate} />
              ) : (
                <>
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
                    </span>
                    <bdi>{estimate.message}</bdi>
                  </p>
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
            </li>
          );
        })}
      </ul>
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
