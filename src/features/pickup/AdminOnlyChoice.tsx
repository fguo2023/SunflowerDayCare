import { useId } from 'react';
import { useLocale } from '../../app/locale';

/**
 * The parent may keep a message from teachers (owner, 2026-12-28): when
 * ticked, only administrators can read it. The rules enforce it.
 */
export function AdminOnlyChoice({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="admin-only-choice">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label htmlFor={id}>
        <strong>{t('Administrators only', '仅管理员可见')}</strong>
        <span>
          {t(
            'Tick to hide this message from teachers.',
            '勾选后老师看不到这条留言，只有管理员能看到。',
          )}
        </span>
      </label>
    </div>
  );
}

/** A small tag beside a message marked for administrators only. */
export function AdminOnlyTag() {
  const { t } = useLocale();
  return (
    <span className="admin-only-tag">
      {t('Administrators only', '仅管理员可见')}
    </span>
  );
}
