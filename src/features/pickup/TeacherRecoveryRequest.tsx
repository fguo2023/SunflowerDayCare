import { confirmPasswordReset, type Auth } from 'firebase/auth';
import { collection, doc, type DocumentReference } from 'firebase/firestore';
import { useState } from 'react';
import { useLocale } from '../../app/locale';
import { firebaseEmulator } from '../../config/firebaseEmulator';
import { submitTeacherRecoveryRequest } from '../admin/teacherRecovery';

export function TeacherRecoveryRequest({
  school,
  auth,
  onBack,
}: {
  school: DocumentReference;
  auth: Auth;
  onBack: () => void;
}) {
  const { t } = useLocale();
  const [requestId, setRequestId] = useState<string>();
  const [status, setStatus] = useState<
    'invalid' | 'saving' | 'sent' | 'unconfirmed'
  >();
  const [resetStatus, setResetStatus] = useState<
    'saving' | 'done' | 'failed'
  >();
  return (
    <section className="panel family-panel account-access-panel">
      <h2>{t('Recover teacher account', '找回教师账号')}</h2>
      {!requestId ? (
        <form
          className="family-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (status === 'saving') return;
            const name = String(
              new FormData(event.currentTarget).get('name') ?? '',
            ).trim();
            if (!name) {
              setStatus('invalid');
              return;
            }
            const request = doc(collection(school, 'teacherRecoveryRequests'));
            setRequestId(request.id);
            setStatus('saving');
            void submitTeacherRecoveryRequest(request, name)
              .then(() => setStatus('sent'))
              .catch(() => setStatus('unconfirmed'));
          }}
        >
          <label className="family-field">
            {t('Teacher name', '教师姓名')}
            <input
              name="name"
              required
              maxLength={100}
              pattern=".*\S.*"
              autoComplete="name"
            />
          </label>
          <button type="submit" className="primary-button">
            {t('Request help', '提交申请')}
          </button>
          {status === 'invalid' && (
            <p role="alert">{t('Enter your name.', '请输入姓名。')}</p>
          )}
        </form>
      ) : (
        <>
          <p>
            {t('Request number', '申请编号')}: <code>{requestId}</code>
          </p>
          {status === 'saving' && (
            <p role="status">{t('Submitting…', '正在提交…')}</p>
          )}
          {status === 'sent' && (
            <p role="status">
              {t(
                'Contact the administrator with this number to verify your identity.',
                '请将编号提供给管理员核验身份。',
              )}
            </p>
          )}
          {status === 'unconfirmed' && (
            <p role="alert">
              {t(
                'Submission could not be confirmed. Ask the administrator to check this number before trying again.',
                '无法确认申请是否提交，请先让管理员检查此编号。',
              )}
            </p>
          )}
        </>
      )}
      <form
        className="family-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (resetStatus === 'saving') return;
          const form = event.currentTarget;
          const fields = new FormData(form);
          const link = String(fields.get('resetLink') ?? '').trim();
          const password = String(fields.get('newPassword') ?? '');
          setResetStatus('saving');
          void (async () => {
            const url = new URL(link);
            if (
              url.origin !==
                `http://${firebaseEmulator.host}:${firebaseEmulator.authPort}` ||
              url.pathname !== '/emulator/action' ||
              url.searchParams.get('mode') !== 'resetPassword'
            )
              throw new Error('Invalid emulator reset link.');
            const code = url.searchParams.get('oobCode');
            if (!code || password.length < 6)
              throw new Error('Invalid reset code or password.');
            await confirmPasswordReset(auth, code, password);
          })()
            .then(() => {
              form.reset();
              setResetStatus('done');
            })
            .catch(() => setResetStatus('failed'));
        }}
      >
        <h3>{t('Reset password', '重置密码')}</h3>
        <label className="family-field">
          {t('Reset link from administrator', '管理员提供的重置链接')}
          <input name="resetLink" type="url" required autoComplete="off" />
        </label>
        <label className="family-field">
          {t('New password', '新密码')}
          <input
            name="newPassword"
            type="password"
            minLength={6}
            autoComplete="new-password"
            required
          />
        </label>
        <button type="submit" disabled={resetStatus === 'saving'}>
          {t('Reset password', '重置密码')}
        </button>
        {resetStatus === 'done' && (
          <p role="status">
            {t(
              'Password reset. Sign in and show your account number to the administrator.',
              '密码已重置，请登录并向管理员出示账号编号。',
            )}
          </p>
        )}
        {resetStatus === 'failed' && (
          <p role="alert">
            {t(
              'Could not reset the password. Check the link or ask the administrator for a new one.',
              '密码重置失败，请检查链接或联系管理员重新获取。',
            )}
          </p>
        )}
      </form>
      <button
        type="button"
        className="secondary-button"
        disabled={status === 'saving'}
        onClick={onBack}
      >
        {t('Back to sign-in', '返回登录')}
      </button>
    </section>
  );
}
