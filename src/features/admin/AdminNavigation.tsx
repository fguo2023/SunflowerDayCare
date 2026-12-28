import { useLocale } from '../../app/locale';
import type { ReactNode } from 'react';

export type AdminTool = 'access' | 'manual';

export function AdminTools({
  active,
  onChange,
  signOutButton,
  schoolOpen = true,
}: {
  active?: AdminTool;
  onChange: (tool: AdminTool) => void;
  signOutButton?: ReactNode;
  /** Role links belong to a school: hidden until one is chosen. */
  schoolOpen?: boolean;
}) {
  const { t } = useLocale();
  const tools = [
    { id: 'access', label: t('Print role links', '打印各端入口') },
    { id: 'manual', label: t('Guide', '使用手册') },
  ] as const;
  return (
    <nav
      className={
        signOutButton ? 'admin-tools admin-header-actions' : 'admin-tools'
      }
      aria-label={
        signOutButton
          ? t('Account and help', '账号与帮助')
          : t('Printing and help', '打印与帮助')
      }
    >
      {tools
        .filter(({ id }) => schoolOpen || id !== 'access')
        .map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className="secondary-button"
            aria-pressed={active === id}
            onClick={() => onChange(id)}
          >
            {label}
          </button>
        ))}
      {signOutButton}
    </nav>
  );
}

/**
 * Leaves the guide or the role links and returns to the school's own pages
 * (attendance and the rest).
 */
export function AdminToolBack({
  tool,
  schoolChosen,
  onBack,
}: {
  tool: AdminTool;
  schoolChosen: boolean;
  onBack: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="admin-tool-back">
      <button className="secondary-button" type="button" onClick={onBack}>
        <span aria-hidden="true">← </span>
        {schoolChosen
          ? t('Back to school pages', '返回园所页面')
          : t('Back', '返回')}
      </button>
      <span className="pickup-status">
        {tool === 'manual'
          ? t('Reading the guide', '正在查看使用手册')
          : t('Printing role links', '正在打印各端入口')}
      </span>
    </div>
  );
}

// The same pictograms identify a view in both languages. The button text
// remains its accessible name, even when the pending count changes.
const viewIcons: Record<string, string> = {
  settings:
    'M3 6h3m5 0h10M3 17h10m5 0h3M6 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0m7 11a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  attendance:
    'M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M8 3h8v4H8zM8 14l3 3 5-6',
  leaveRequests:
    'M7 3v4m10-4v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8 15h8',
  pickup: 'M3 11l2.5-6h13l2.5 6v7H3zM3 11h18M6 14.5h2m8 0h2M5 18v2m14-2v2',
  teachers:
    'M3 3h18v13h-6m-4-9h6m-4 4h3M4 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2 21a5 5 0 0 1 10 0',
  students: 'M2 8l10-5 10 5-10 5zM6 10v6q6 5 12 0v-6M22 8v8',
  directory:
    'M5 3h15v18H5zM3 7h3m-3 5h3m-3 5h3M10 9a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M9 16q3.5-5 7 0',
  pending: 'M5 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0M2 20a7 6 0 0 1 14 0m3-12v6m-3-3h6',
  linked:
    'M4 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0M2 20a6 6 0 0 1 12 0m1-8 2.5 2.5L22 9',
  reports: 'M3 3v17h18M8 16v-5m5 5V5m5 11V8',
  // A megaphone, and a speech bubble: teacher notes are words, not a
  // rating (owner, 2026-12-28).
  announcements: 'M3 10v4h3l7 5V5L6 10zM16 9q2 3 0 6m3-9q4 6 0 12',
  evaluations: 'M4 4h16v12H10l-5 4v-4H4zM8 8.5h8M8 12h5',
  activity: 'M3 5v5h5M3 10a9 9 0 1 1 1.5 7M12 7v5l3 2',
};

export function AdminNavigation<T extends string>({
  items,
  active,
  onChange,
  label,
}: {
  /** A badge counts what waits in that view (e.g. pending requests). */
  items: readonly {
    id: T;
    label: string;
    badge?: number;
    detail?: ReactNode;
  }[];
  active: T;
  onChange: (id: T) => void;
  /** Names the menu; defaults to the admin views. */
  label?: string;
}) {
  const { t } = useLocale();
  const name = label ?? t('Admin views', '管理视图');
  return (
    <nav className="admin-views" aria-label={name}>
      <div className="admin-view-tabs">
        {items.map(({ id, label, badge, detail }) => (
          <button
            key={id}
            type="button"
            className="secondary-button"
            aria-pressed={active === id}
            onClick={() => onChange(id)}
          >
            {viewIcons[id] && (
              <svg
                className="admin-view-icon"
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="20"
                height="20"
              >
                <path d={viewIcons[id]} />
              </svg>
            )}
            <span className="admin-view-label">
              {label}
              {detail}
            </span>
            {badge !== undefined && badge > 0 && (
              <span
                className="admin-view-badge"
                aria-label={t(`, ${badge} waiting`, `，${badge} 项待处理`)}
              >
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>
    </nav>
  );
}
