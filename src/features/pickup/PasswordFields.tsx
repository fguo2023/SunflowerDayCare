import { useState } from 'react';
import { useLocale } from '../../app/locale';

export function PasswordVisibility({
  visible,
  onChange,
  multiple = false,
}: {
  visible: boolean;
  onChange: (visible: boolean) => void;
  multiple?: boolean;
}) {
  const { t } = useLocale();
  return (
    <label className="password-visibility">
      <input
        type="checkbox"
        checked={visible}
        onChange={(event) => onChange(event.target.checked)}
      />
      {t(multiple ? 'Show passwords' : 'Show password', '显示密码')}
    </label>
  );
}

export function ChangePasswordFields() {
  const { t } = useLocale();
  const [showPasswords, setShowPasswords] = useState(false);
  return (
    <>
      <label className="family-field">
        {t('Current password', '当前密码')}
        <input
          name="current"
          type={showPasswords ? 'text' : 'password'}
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="current-password"
          required
        />
      </label>
      <label className="family-field">
        {t('New password (at least 6 characters)', '新密码（至少 6 个字符）')}
        <input
          name="password"
          type={showPasswords ? 'text' : 'password'}
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="new-password"
          minLength={6}
          required
        />
      </label>
      <label className="family-field">
        {t('Confirm new password', '确认新密码')}
        <input
          name="confirm"
          type={showPasswords ? 'text' : 'password'}
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="new-password"
          minLength={6}
          required
        />
      </label>
      <PasswordVisibility
        visible={showPasswords}
        onChange={setShowPasswords}
        multiple
      />
    </>
  );
}
