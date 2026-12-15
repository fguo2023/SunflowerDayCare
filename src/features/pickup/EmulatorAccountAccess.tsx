import {
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import { emulatorBrowser } from '../../config/firebaseEmulatorBrowser';

const { auth } = emulatorBrowser;

export default function EmulatorAccountAccess({
  role,
  children,
}: {
  role: 'parent' | 'admin';
  children: (uid: string, email: string) => ReactNode;
}) {
  const { t } = useLocale();
  const [account, setAccount] = useState<{
    uid: string;
    email: string;
    verified: boolean;
  } | null>();
  const [registering, setRegistering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<
    'auth-error' | 'action-error' | 'verification-sent' | 'not-verified'
  >();

  useEffect(() => {
    let version = 0;
    const stop = onIdTokenChanged(auth, async (user) => {
      const event = ++version;
      if (!user?.email) {
        setAccount(null);
        return;
      }
      try {
        const { claims } = await user.getIdTokenResult();
        if (event !== version) return;
        setAccount({
          uid: user.uid,
          email: user.email,
          verified: claims.email_verified === true,
        });
      } catch {
        if (event !== version) return;
        setAccount({ uid: user.uid, email: user.email, verified: false });
        setFeedback('action-error');
      }
    });
    return () => {
      version += 1;
      stop();
    };
  }, []);

  async function run(action: () => Promise<void>, error: typeof feedback) {
    setFeedback(undefined);
    setBusy(true);
    try {
      await action();
    } catch {
      setFeedback(error);
    } finally {
      setBusy(false);
    }
  }

  async function sendVerification() {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
    setFeedback('verification-sent');
  }

  const heading =
    role === 'parent'
      ? t('Parent account', '家长账号')
      : t('Admin access', '管理员入口');

  return (
    <>
      <section className="pickup-hero">
        <h1>{heading}</h1>
        <p>{t('Local Firebase test', '本机 Firebase 测试')}</p>
        {account && (
          <div className="board-links">
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await signOut(auth);
                  setRegistering(false);
                }, 'action-error')
              }
            >
              {t('Sign out', '退出登录')}
            </button>
          </div>
        )}
      </section>
      {account === undefined && (
        <p role="status">{t('Checking sign-in…', '正在检查登录状态…')}</p>
      )}
      {account === null && (
        <section className="panel family-panel">
          <h2>
            {registering
              ? t('Create a parent account', '创建家长账号')
              : t('Sign in', '登录')}
          </h2>
          <form
            className="family-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (busy) return;
              const fields = new FormData(event.currentTarget);
              const email = String(fields.get('email') ?? '').trim();
              const password = String(fields.get('password') ?? '');
              void run(async () => {
                if (registering) {
                  await createUserWithEmailAndPassword(auth, email, password);
                  try {
                    await sendVerification();
                  } catch {
                    setFeedback('action-error');
                  }
                } else {
                  await signInWithEmailAndPassword(auth, email, password);
                }
              }, 'auth-error');
            }}
          >
            <label className="family-field">
              {t('Login email', '登录邮箱')}
              <input
                name="email"
                type="email"
                autoComplete="username"
                maxLength={254}
                required
              />
            </label>
            <label className="family-field">
              {t('Password', '密码')}
              <input
                name="password"
                type="password"
                autoComplete={registering ? 'new-password' : 'current-password'}
                minLength={registering ? 6 : undefined}
                required
              />
            </label>
            <div className="board-links">
              <button className="primary-button" disabled={busy} type="submit">
                {registering
                  ? t('Create account', '创建账号')
                  : t('Sign in', '登录')}
              </button>
              {role === 'parent' && (
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setRegistering(!registering);
                    setFeedback(undefined);
                  }}
                >
                  {registering
                    ? t('Back to sign-in', '返回登录')
                    : t('Register', '注册家长账号')}
                </button>
              )}
            </div>
          </form>
        </section>
      )}
      {account && !account.verified && (
        <section className="panel family-panel">
          <h2>{t('Verify your email', '验证邮箱')}</h2>
          <p>
            {t(
              'Open the verification link printed in the Auth emulator terminal, then check again here.',
              '请打开 Auth 模拟器终端打印的验证链接，然后回到此页检查验证状态。',
            )}
          </p>
          <div className="board-links">
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const user = auth.currentUser;
                  if (!user) return;
                  await user.reload();
                  await user.getIdToken(true);
                  if (!user.emailVerified) setFeedback('not-verified');
                }, 'action-error')
              }
            >
              {t('Check verification', '检查验证状态')}
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void run(sendVerification, 'action-error')}
            >
              {t('Resend verification link', '重新生成验证链接')}
            </button>
          </div>
        </section>
      )}
      {feedback === 'auth-error' && (
        <p role="alert">
          {registering
            ? t(
                'Could not create the account. Check your details and try again.',
                '无法创建账号，请检查输入后重试。',
              )
            : t(
                'Could not sign in. Check your credentials and emulator connection.',
                '无法登录，请检查账号、密码和模拟器连接。',
              )}
        </p>
      )}
      {feedback === 'action-error' && (
        <p role="alert">
          {t(
            'Could not complete this action. Try again.',
            '操作未完成，请重试。',
          )}
        </p>
      )}
      {feedback === 'verification-sent' && account && !account.verified && (
        <p role="status">
          {t('Verification link generated.', '验证链接已生成。')}
        </p>
      )}
      {feedback === 'not-verified' && account && !account.verified && (
        <p role="status">
          {t('This email is awaiting verification.', '该邮箱尚待验证。')}
        </p>
      )}
      {account?.verified && children(account.uid, account.email)}
    </>
  );
}
