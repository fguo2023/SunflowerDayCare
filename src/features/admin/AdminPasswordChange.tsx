import { useState } from 'react';
import { ChangePasswordFields } from '../pickup/PasswordFields';
import { useLocale } from '../../app/locale';
import { emulatorBrowser } from '../../config/firebaseEmulatorBrowser';
import { changeAccountPassword } from './teacherAccess';

export function AdminPasswordChange() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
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
                setStatus('saved');
              })
              .catch(() => setStatus('failed'));
          }}
        >
          <ChangePasswordFields />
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
