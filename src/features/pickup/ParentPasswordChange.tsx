import { useId, useState } from 'react';
import type { Auth } from 'firebase/auth';
import { useLocale } from '../../app/locale';
import { changeAccountPassword } from '../admin/teacherAccess';

/**
 * A parent changes their own password the way teachers do (owner,
 * 2026-12-25): the current password signs them in again, then the new one
 * replaces it. A parent who forgot the password resets it by email from
 * the sign-in page instead.
 */
export function ParentPasswordChange({
  auth,
  onSaved,
}: {
  auth: Auth;
  /** Called once the new password is saved; the page closes the profile. */
  onSaved?: () => void;
}) {
  const { t } = useLocale();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<
    'saving' | 'mismatch' | 'failed' | 'saved'
  >();
  const busy = status === 'saving';
  return (
    <div className="parent-password-change">
      <button
        className="secondary-button"
        type="button"
        disabled={busy}
        aria-expanded={open}
        aria-controls={open ? formId : undefined}
        onClick={() => {
          setOpen(!open);
          setStatus(undefined);
        }}
      >
        {open ? t('Close', '关闭') : t('Change password', '更改密码')}
      </button>
      {open && (
        <form
          id={formId}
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
            void changeAccountPassword(auth, current, password)
              .then(() => {
                form.reset();
                setOpen(false);
                setStatus('saved');
                onSaved?.();
              })
              .catch(() => setStatus('failed'));
          }}
        >
          <label className="family-field">
            {t('Current password', '当前密码')}
            <input
              name="current"
              type="password"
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
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
            />
          </label>
          <label className="family-field">
            {t('Confirm new password', '确认新密码')}
            <input
              name="confirm"
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
            />
          </label>
          <div className="board-links">
            <button className="primary-button" type="submit" disabled={busy}>
              {busy
                ? t('Saving…', '正在保存…')
                : t('Save password', '保存密码')}
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setStatus(undefined);
              }}
            >
              {t('Cancel', '取消')}
            </button>
          </div>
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
      <p className="pickup-status parent-password-note">
        {t(
          'Forgot your password? Sign out, then choose Forgot password? on the sign-in page: a reset link is sent to your login email.',
          '忘记密码时，请退出登录，在登录页点「忘记密码？」，系统会向您的登录邮箱发送重置链接。',
        )}
      </p>
    </div>
  );
}
