import { useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';

export function SettingsHeading({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <div className="settings-heading">
      <h2 id={id}>{title}</h2>
      <button
        type="button"
        className="secondary-button"
        aria-expanded={open}
        aria-controls={`${id}-help`}
        aria-label={t(`${title} help`, `${title}说明`)}
        onClick={() => setOpen(!open)}
      >
        {open ? t('Hide', '收起') : t('Help', '说明')}
      </button>
      <div
        className="settings-help pickup-status"
        id={`${id}-help`}
        hidden={!open}
      >
        {children}
      </div>
    </div>
  );
}
