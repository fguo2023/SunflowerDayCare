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
    </nav>
  );
}
