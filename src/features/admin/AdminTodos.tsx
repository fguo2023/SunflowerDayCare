import {
  collection,
  onSnapshot,
  query,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useLocale } from '../../app/locale';

/**
 * Watches how many records in one of the school's request collections are
 * still pending. Undefined until the server answers (a cached count could
 * be stale), and on an error, so nothing claims "nothing to do" unchecked.
 */
export function usePendingCount(
  school: DocumentReference,
  name: 'teacherApplications' | 'teacherRecoveryRequests',
) {
  const [count, setCount] = useState<number>();
  useEffect(
    () =>
      onSnapshot(
        query(collection(school, name), where('status', '==', 'pending')),
        { includeMetadataChanges: true },
        (snapshot) =>
          setCount(snapshot.metadata.fromCache ? undefined : snapshot.size),
        () => setCount(undefined),
      ),
    [school, name],
  );
  return count;
}

/**
 * Shows the number of items waiting for the administrator in the browser
 * tab title, e.g. "(4) Sunflower Connect", and, where the browser offers
 * it, on the icon of the app on the home screen. Cleared when the page
 * closes or nothing waits.
 */
export function usePendingTitle(total: number | undefined) {
  useEffect(() => {
    // Another page owns the title and badge.
    if (total === undefined) return;
    const base = document.title.replace(/^\(\d+\)\s*/, '');
    document.title = total > 0 ? `(${total}) ${base}` : base;
    const badges = navigator as Navigator & {
      setAppBadge?: (count: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    const ignore = () => undefined;
    if (total > 0) badges.setAppBadge?.(total).catch(ignore);
    else badges.clearAppBadge?.().catch(ignore);
    return () => {
      document.title = base;
      badges.clearAppBadge?.().catch(ignore);
    };
  }, [total]);
}

/**
 * One line above the view buttons with how many items wait for the
 * administrator (owner, 2026-12-26): just the total, which drops as each
 * is handled; the view buttons show where they wait. Hidden when nothing
 * waits. Only while the page is open: a notification on a locked phone
 * needs a paid push service.
 */
export function AdminTodoCard({ total }: { total: number }) {
  const { t } = useLocale();
  if (total <= 0) return null;
  return (
    <p className="panel admin-todo" role="status">
      {t('Waiting for you', '待处理')}
      <span className="admin-todo-total">{total}</span>
    </p>
  );
}
