import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { emulatorBrowser } from '../../config/firebaseEmulatorBrowser';
import { changeAccountPassword } from './teacherAccess';

export function AdminPasswordChange() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);
  const [status, setStatus] = useState<
    'saving' | 'mismatch' | 'failed' | 'saved'
  >();
  const busy = status === 'saving';
  return (
    <section className="admin-password-panel" data-open={open}>
      <button
        type="button"
        className="secondary-button"
        aria-expanded={open}
        disabled={busy}
        onClick={() => {
          setOpen(!open);
          setShowPasswords(false);
          setStatus(undefined);
        }}
      >
        {open ? t('Close', '关闭') : t('Change password', '更改密码')}
      </button>
      {open && (
        <form
          className="family-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            const form = event.currentTarget;
            const fields = new FormData(form);
            const current = String(fields.get('current') ?? '');
            const password = String(fields.get('password') ?? '');
            if (password !== fields.get('confirm')) {
              setStatus('mismatch');
              return;
            }
            setStatus('saving');
            void changeAccountPassword(emulatorBrowser.auth, current, password)
              .then(() => {
                form.reset();
                setOpen(false);
                setShowPasswords(false);
                setStatus('saved');
              })
              .catch(() => setStatus('failed'));
          }}
        >
          <label className="family-field">
            {t('Current password', '当前密码')}
            <input
              name="current"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="current-password"
              required
            />
          </label>
          <label className="family-field">
            {t(
              'New password (at least 6 characters)',
              '新密码（至少 6 个字符）',
            )}
            <input
              name="password"
              type={showPasswords ? 'text' : 'password'}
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
              autoComplete="new-password"
              minLength={6}
              required
            />
          </label>
          <label className="password-visibility">
            <input
              type="checkbox"
              checked={showPasswords}
              onChange={(event) => setShowPasswords(event.target.checked)}
            />
            {t('Show passwords', '显示密码')}
          </label>
          <button className="primary-button" type="submit" disabled={busy}>
            {t('Save password', '保存密码')}
          </button>
          {status === 'mismatch' && (
            <p role="alert">
              {t('The new passwords do not match.', '两次输入的新密码不一致。')}
            </p>
          )}
          {status === 'failed' && (
            <p role="alert">
              {t(
                'Could not change the password. Check the current password and connection.',
                '无法更改密码，请检查当前密码和网络连接。',
              )}
            </p>
          )}
        </form>
      )}
      {status === 'saved' && (
        <p role="status">{t('Password updated.', '密码已更新。')}</p>
      )}
    </section>
  );
}
