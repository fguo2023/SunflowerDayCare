import { useLocale } from '../../app/locale';
import type { DropoffInbox } from './useDropoffMessages';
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

export function DropoffMessageInbox({ names, unread, markSeen }: DropoffInbox) {
  const { t, localize } = useLocale();
  if (unread.length === 0) return null;
  return (
    <section
      className="panel dropoff-inbox"
      aria-label={t('Unread drop-off messages', '待读留言')}
    >
      <h2>
        {t('Unread messages', '待读留言')} <strong>{unread.length}</strong>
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
                {t('Message: ', '留言：')}
                <bdi>{estimate.message}</bdi>
              </p>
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
