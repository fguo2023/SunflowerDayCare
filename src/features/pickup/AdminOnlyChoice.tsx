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
      {/* The label alone: the hint text was removed (owner, 2026-12-28). */}
      <label htmlFor={id}>
        <strong>{t('Administrators only', '仅管理员可见')}</strong>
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

/** The school's reply under the parent's own message (owner, 2026-12-28). */
/**
 * The school's reply under the sender's message, or, before any reply, that
 * a teacher or administrator has read it (owner, 2026-12-28).
 */
export function SchoolReply({
  reply,
  seen = false,
}: {
  reply?: string;
  seen?: boolean;
}) {
  const { t } = useLocale();
  if (!reply)
    return seen ? (
      <p className="message-seen" role="status">
        {t('Read by the school, no reply yet', '园方已读，暂未回复')}
      </p>
    ) : null;
  return (
    <p className="dropoff-message dropoff-reply">
      <span className="dropoff-message-label">
        {t('School reply: ', '园方回复：')}
      </span>
      <bdi>{reply}</bdi>
    </p>
  );
}
