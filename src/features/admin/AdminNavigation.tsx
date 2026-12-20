import { useLocale } from '../../app/locale';

export function AdminNavigation<T extends string>({
  items,
  active,
  onChange,
}: {
  items: readonly { id: T; label: string }[];
  active: T;
  onChange: (id: T) => void;
}) {
  const { t } = useLocale();
  return (
    <nav className="admin-views" aria-label={t('Admin views', '管理视图')}>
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
        {t('Admin views', '管理视图')}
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
