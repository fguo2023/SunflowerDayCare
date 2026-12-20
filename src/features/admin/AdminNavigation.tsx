import { useLocale } from '../../app/locale';

export type AdminTool = 'settings' | 'access' | 'manual';

export function AdminTools({
  active,
  onChange,
}: {
  active?: AdminTool;
  onChange: (tool: AdminTool) => void;
}) {
  const { t } = useLocale();
  const tools = [
    { id: 'settings', label: t('School settings', '园所设置') },
    { id: 'access', label: t('Print role links', '打印各端入口') },
    { id: 'manual', label: t('Guide', '使用手册') },
  ] as const;
  return (
    <nav
      className="admin-tools"
      aria-label={t('School settings and tools', '园所设置与工具')}
    >
      {tools.map(({ id, label }) => (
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
    </nav>
  );
}

export function AdminSchoolSelector({
  school,
  selected,
  onChange,
}: {
  school: { id: string; name: string };
  selected: string;
  onChange: (id: string) => void;
}) {
  const { t } = useLocale();
  return (
    <label className="family-field admin-school-select">
      {t('Select school', '选择园所')}
      <select
        value={selected}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" disabled>
          {t('Choose a school', '请选择园所')}
        </option>
        <option value={school.id}>{school.name}</option>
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
