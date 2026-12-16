import {
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
} from 'firebase/auth';
import { doc } from 'firebase/firestore';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import {
  emulatorBrowser,
  localSchoolId,
} from '../../config/firebaseEmulatorBrowser';
import { requestPasswordReset } from './passwordReset';
import { submitParentApplication } from './parentAccountData';
import { PhoneInput } from './PhoneInput';

async function checkEmailVerification(auth: Auth) {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  if (!user.emailVerified || auth.currentUser !== user) return false;
  await user.getIdToken(true);
  return true;
}

export default function EmulatorAccountAccess({
  role,
  auth = emulatorBrowser.auth,
  children,
}: {
  role: 'parent' | 'admin' | 'teacher';
  auth?: Auth;
  children: (
    uid: string,
    email: string,
    displayName: string | null,
  ) => ReactNode;
}) {
  const { t } = useLocale();
  const [account, setAccount] = useState<{
    uid: string;
    email: string;
    displayName: string | null;
    verified: boolean;
  } | null>();
  const [registering, setRegistering] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const registeringAccount = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<
    | 'auth-error'
    | 'action-error'
    | 'verification-sent'
    | 'not-verified'
    | 'reset-requested'
    | 'reset-error'
    | 'registration-incomplete'
  >();

  useEffect(() => {
    let version = 0;
    const stop = onIdTokenChanged(auth, async (user) => {
      const event = ++version;
      if (!user?.email) {
        setAccount(null);
        return;
      }
      if (registeringAccount.current) return;
      try {
        const { claims } = await user.getIdTokenResult();
        if (event !== version || registeringAccount.current) return;
        setAccount({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          verified: claims.email_verified === true,
        });
      } catch {
        if (event !== version) return;
        setAccount({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          verified: false,
        });
        setFeedback('action-error');
      }
    });
    return () => {
      version += 1;
      stop();
    };
  }, [auth]);

  const awaitingStaffVerification =
    role !== 'parent' && account?.verified === false;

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
      : role === 'teacher'
        ? t('Teacher access', '教师入口')
        : t('Admin access', '管理员入口');
  const signOutButton = (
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
  );

  return (
    <>
      <section className="pickup-hero">
        <h1>{heading}</h1>
        <p>{t('Local Firebase test', '本机 Firebase 测试')}</p>
        {account && <div className="board-links">{signOutButton}</div>}
      </section>
      {account === undefined && (
        <p role="status">{t('Checking sign-in…', '正在检查登录状态…')}</p>
      )}
      {account === null && !resettingPassword && (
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
              const displayName = String(
                fields.get('displayName') ?? '',
              ).trim();
              const email =
                role === 'teacher'
                  ? `teacher.${localSchoolId}@example.test`
                  : String(fields.get('email') ?? '').trim();
              const password = String(fields.get('password') ?? '');
              const contact = {
                email: String(fields.get('contactEmail') ?? '').trim(),
                phone: String(fields.get('phone') ?? '').trim(),
              };
              if (registering && !displayName) return;
              void run(async () => {
                if (registering) {
                  registeringAccount.current = true;
                  try {
                    const { user } = await createUserWithEmailAndPassword(
                      auth,
                      email,
                      password,
                    );
                    try {
                      await updateProfile(user, { displayName });
                      await submitParentApplication(
                        doc(
                          emulatorBrowser.firestore,
                          'schools',
                          localSchoolId,
                        ),
                        user.uid,
                        displayName,
                        email,
                        contact,
                      );
                    } catch {
                      setFeedback('registration-incomplete');
                    }
                    if (auth.currentUser === user) {
                      setAccount({
                        uid: user.uid,
                        email: user.email ?? email,
                        displayName: user.displayName,
                        verified: user.emailVerified,
                      });
                    }
                  } finally {
                    registeringAccount.current = false;
                  }
                } else {
                  await signInWithEmailAndPassword(auth, email, password);
                }
              }, 'auth-error');
            }}
          >
            {registering && (
              <label className="family-field">
                {t('Name (required)', '姓名（必填）')}
                <input
                  name="displayName"
                  autoComplete="name"
                  maxLength={100}
                  required
                  pattern=".*\S.*"
                />
              </label>
            )}
            {role !== 'teacher' && (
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
            )}
            {registering && (
              <>
                <label className="family-field">
                  {t('Contact email (optional)', '联系邮箱（选填）')}
                  <input
                    name="contactEmail"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                  />
                </label>
                <label className="family-field">
                  {t('Phone number (required)', '联系电话（必填）')}
                  <PhoneInput required />
                </label>
              </>
            )}
            <label className="family-field">
              {role === 'teacher'
                ? t('Teacher access code', '教师访问码')
                : t('Password', '密码')}
              <input
                name="password"
                type="password"
                autoComplete={registering ? 'new-password' : 'current-password'}
                minLength={registering ? 6 : undefined}
                required
              />
            </label>
            {registering && (
              <p className="pickup-status">
                {t(
                  'The school will review your name and login email before linking any children.',
                  '注册后，园方会核验您的身份及登录账号，再为您关联孩子。',
                )}
              </p>
            )}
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
              {role === 'parent' && !registering && (
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setResettingPassword(true);
                    setFeedback(undefined);
                  }}
                >
                  {t('Forgot password?', '忘记密码？')}
                </button>
              )}
            </div>
          </form>
        </section>
      )}
      {account === null && role === 'parent' && resettingPassword && (
        <section className="panel family-panel">
          <h2>{t('Reset password', '重置密码')}</h2>
          <p>
            {t(
              'Enter your login email. The Auth emulator does not send real email; if the account exists, find the reset link in the emulator terminal.',
              '请输入登录邮箱。Auth 模拟器不会发送真实邮件；如果账号存在，请在模拟器终端查看重置链接。',
            )}
          </p>
          <form
            className="family-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (busy) return;
              const email = String(
                new FormData(event.currentTarget).get('email') ?? '',
              ).trim();
              void run(async () => {
                await requestPasswordReset(auth, email);
                setFeedback('reset-requested');
              }, 'reset-error');
            }}
          >
            <label className="family-field">
              {t('Login email', '登录邮箱')}
              <input
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
              />
            </label>
            <div className="board-links">
              <button className="primary-button" disabled={busy} type="submit">
                {t('Request reset link', '获取重置链接')}
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={busy}
                onClick={() => {
                  setResettingPassword(false);
                  setFeedback(undefined);
                }}
              >
                {t('Back to sign-in', '返回登录')}
              </button>
            </div>
          </form>
        </section>
      )}
      {awaitingStaffVerification && (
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
                  if (!(await checkEmailVerification(auth)))
                    setFeedback('not-verified');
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
      {feedback === 'registration-incomplete' && (
        <p role="alert">
          {t(
            'The account was created, but the application was not confirmed. Complete the application below.',
            '账号已创建，但关联申请尚未确认，请在下方完成申请。',
          )}
        </p>
      )}
      {feedback === 'reset-requested' &&
        account === null &&
        resettingPassword && (
          <p role="status">
            {t(
              'If this email belongs to an account, a reset link can be obtained. Check the emulator terminal.',
              '如果该邮箱对应账号，可以获取重置链接。请检查模拟器终端。',
            )}
          </p>
        )}
      {feedback === 'reset-error' && account === null && resettingPassword && (
        <p role="alert">
          {t(
            'Could not submit the reset request. Check the emulator connection and try again. If requests are limited, try later.',
            '无法提交重置请求，请检查模拟器连接后重试；如果请求过多，请稍后再试。',
          )}
        </p>
      )}
      {feedback === 'verification-sent' && awaitingStaffVerification && (
        <p role="status">
          {t('Verification link generated.', '验证链接已生成。')}
        </p>
      )}
      {feedback === 'not-verified' && awaitingStaffVerification && (
        <p role="status">
          {t('This email is awaiting verification.', '该邮箱尚待验证。')}
        </p>
      )}
      {account &&
        !awaitingStaffVerification &&
        children(account.uid, account.email, account.displayName)}
    </>
  );
}
