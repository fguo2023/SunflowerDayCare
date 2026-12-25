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
 * (attendance and the rest), or to Add school when none is chosen.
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

export function AdminSchoolSelector({
  schools,
  selected,
  onChange,
  allowAdd = false,
}: {
  schools: readonly { id: string; name: string; deleting?: boolean }[];
  selected: string;
  onChange: (id: string) => void;
  /** Off in the guide and role links: there the list only switches school. */
  allowAdd?: boolean;
}) {
  const { t } = useLocale();
  return (
    <label className="family-field admin-school-select">
      {t('Select school', '选择园所')}
      <select
        value={selected}
        onChange={(event) => onChange(event.target.value)}
      >
        {/* Choosing no school opens the Add school form. */}
        {allowAdd ? (
          <option value="">{t('Add school', '添加园所')}</option>
        ) : (
          selected === '' && (
            <option value="" disabled>
              {t('Choose a school', '请选择园所')}
            </option>
          )
        )}
        {schools.map(({ id, name, deleting }) => (
          <option key={id} value={id}>
            {deleting
              ? t(
                  `${name || id} (deletion unfinished)`,
                  `${name || id}（删除未完成）`,
                )
              : name || t('Unnamed school', '未命名园所')}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AdminNavigation<T extends string>({
  items,
  active,
  onChange,
  label,
}: {
  items: readonly { id: T; label: string }[];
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
        {items.map(({ id, label }) => (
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
      </div>
      <label className="family-field admin-view-select">
        {name}
        <select
          value={active}
          onChange={(event) => {
            const selected = items.find(({ id }) => id === event.target.value);
            if (selected) onChange(selected.id);
          }}
        >
          {items.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
