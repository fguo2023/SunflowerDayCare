import {
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
} from 'firebase/auth';
import { doc, type DocumentReference } from 'firebase/firestore';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import parentIllustration from '../../assets/parent-hero.svg';
import teacherIllustration from '../../assets/teacher-sunflower.png';
import {
  emulatorBrowser,
  localSchoolId,
} from '../../config/firebaseEmulatorBrowser';
import { requestPasswordReset } from './passwordReset';
import { submitParentApplication } from './parentAccountData';
import { PhoneInput } from './PhoneInput';
import { TeacherRecoveryRequest } from './TeacherRecoveryRequest';
import { resetAdminPassword } from '../admin/adminRecovery';
import {
  isTeacherAccessEmail,
  submitTeacherApplication,
  teacherCredentials,
  teacherLoginEmail,
} from '../admin/teacherAccess';

const accessIllustrations = {
  parent: { src: parentIllustration, width: 280, height: 250 },
  teacher: { src: teacherIllustration, width: 468, height: 512 },
};

async function checkEmailVerification(auth: Auth) {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  if (!user.emailVerified || auth.currentUser !== user) return false;
  await user.getIdToken(true);
  return true;
}

export function AdminRecoveryGuidance({
  auth = emulatorBrowser.auth,
}: { auth?: Auth } = {}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<
    'saving' | 'mismatch' | 'failed' | 'done'
  >();
  const busy = status === 'saving';
  return (
    <details className="admin-recovery-guidance">
      <summary>{t('Forgot password?', '忘记密码？')}</summary>
      <p>
        {t(
          'Contact the school’s Firebase project owner for identity verification. Do not send your password.',
          '请联系园所 Firebase 项目所有者核验身份，请勿发送密码。',
        )}
      </p>
      <ol>
        <li>
          {t(
            'The owner verifies your identity and checks the original email against their protected records outside the app.',
            '项目所有者核验您的身份，并查看应用外受保护记录中的最初邮箱。',
          )}
        </li>
        <li>
          {t(
            'The owner compares it with the current Firebase Authentication email. If they differ, the record is unavailable, or identity cannot be verified, stop and do not change the email.',
            '项目所有者核对 Firebase Authentication 中的当前邮箱。如不一致、找不到记录或无法核验身份，应停止处理，不要更改邮箱。',
          )}
        </li>
        <li>
          {t(
            'If they match, the owner generates a local reset link and delivers it privately to the verified original mailbox holder.',
            '邮箱一致时，项目所有者生成本机重置链接，并将链接安全交给已核验的最初邮箱持有人。',
          )}
        </li>
      </ol>
      <p>
        {t(
          'This app does not send an administrator reset email. The local emulator cannot send real email. Manual checks do not prevent other authentication requests or email changes.',
          '本应用不会发送管理员重置邮件，本地模拟器也不会发送真实邮件。人工核对无法阻止其他认证请求或邮箱变更。',
        )}
      </p>
      {status === 'done' ? (
        <p role="status">
          {t(
            'Password reset. Sign in with your new password.',
            '密码已重置，请使用新密码登录。',
          )}
        </p>
      ) : (
        <form
          className="family-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            const form = event.currentTarget;
            const fields = new FormData(form);
            const password = String(fields.get('newPassword') ?? '');
            if (password !== fields.get('confirmPassword')) {
              setStatus('mismatch');
              return;
            }
            setStatus('saving');
            void resetAdminPassword(
              auth,
              String(fields.get('resetLink') ?? '').trim(),
              String(fields.get('originalEmail') ?? ''),
              password,
            )
              .then(() => {
                form.reset();
                setStatus('done');
              })
              .catch(() => setStatus('failed'));
          }}
        >
          <h3>
            {t(
              'Reset with a link from the project owner',
              '使用项目所有者提供的链接重置',
            )}
          </h3>
          <label className="family-field">
            {t('Original login email', '最初登记的登录邮箱')}
            <input
              name="originalEmail"
              type="email"
              maxLength={254}
              autoComplete="email"
              required
            />
          </label>
          <label className="family-field">
            {t('Reset link from project owner', '项目所有者提供的重置链接')}
            <input name="resetLink" type="url" autoComplete="off" required />
          </label>
          <label className="family-field">
            {t(
              'New password (at least 6 characters)',
              '新密码（至少 6 个字符）',
            )}
            <input
              name="newPassword"
              type="password"
              minLength={6}
              autoComplete="new-password"
              required
            />
          </label>
          <label className="family-field">
            {t('Confirm new password', '确认新密码')}
            <input
              name="confirmPassword"
              type="password"
              minLength={6}
              autoComplete="new-password"
              required
            />
          </label>
          <button type="submit" className="primary-button" disabled={busy}>
            {busy
              ? t('Resetting…', '正在重置…')
              : t('Reset password', '重置密码')}
          </button>
          {status === 'mismatch' && (
            <p role="alert">
              {t('The new passwords do not match.', '两次输入的新密码不一致。')}
            </p>
          )}
          {status === 'failed' && (
            <p role="alert">
              {t(
                'Could not reset the password. Check the original email and link, or contact the project owner for a new link.',
                '密码重置失败。请核对最初邮箱和链接，或联系项目所有者获取新链接。',
              )}
            </p>
          )}
        </form>
      )}
    </details>
  );
}

export default function EmulatorAccountAccess({
  role,
  auth = emulatorBrowser.auth,
  teacherSchool,
  children,
}: {
  role: 'parent' | 'admin' | 'teacher';
  auth?: Auth;
  teacherSchool?: DocumentReference;
  children: (
    uid: string,
    email: string,
    displayName: string | null,
    signOutButton: ReactNode,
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
  const [legacyTeacherLogin, setLegacyTeacherLogin] = useState(false);
  const [adminTeacherLogin, setAdminTeacherLogin] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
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
    role !== 'parent' &&
    account?.verified === false &&
    !(role === 'teacher' && isTeacherAccessEmail(account.email));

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
      ? t('Sunflower Gardeners', '向日葵园丁')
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
          setShowAdminPassword(false);
        }, 'action-error')
      }
    >
      {t('Sign out', '退出登录')}
    </button>
  );

  return (
    <>
      {(role !== 'parent' || !account) &&
        !(role === 'teacher' && account && !awaitingStaffVerification) && (
          <section className={`pickup-hero ${role}-access-hero`}>
            {role === 'parent' ? (
              <h1 className="visually-hidden">{heading}</h1>
            ) : (
              <div className="account-access-heading">
                <h1
                  className={
                    role === 'teacher' && account
                      ? 'visually-hidden'
                      : undefined
                  }
                >
                  {heading}
                </h1>
                {account && <div className="board-links">{signOutButton}</div>}
              </div>
            )}
            {role !== 'admin' && (
              <img
                className="account-access-illustration"
                {...accessIllustrations[role]}
                alt=""
              />
            )}
          </section>
        )}
      {role === 'teacher' && account && !awaitingStaffVerification && (
        <h1 className="visually-hidden">{heading}</h1>
      )}
      {account === undefined && (
        <p role="status">{t('Checking sign-in…', '正在检查登录状态…')}</p>
      )}
      {account === null && !resettingPassword && (
        <section className="panel family-panel">
          <h2>
            {registering
              ? role === 'teacher'
                ? t('Apply for teacher access', '申请教师账号')
                : t('Create a parent account', '创建家长账号')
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
              const enteredPassword = String(fields.get('password') ?? '');
              const username = String(fields.get('teacherUsername') ?? '');
              const legacyCredentials =
                role === 'teacher' && !adminTeacherLogin && legacyTeacherLogin
                  ? teacherCredentials(enteredPassword)
                  : undefined;
              const password = legacyCredentials?.password ?? enteredPassword;
              const contact = {
                email: String(fields.get('contactEmail') ?? '').trim(),
                phone: String(fields.get('phone') ?? '').trim(),
              };
              if (registering && !displayName) return;
              void run(async () => {
                const email =
                  role === 'teacher' && !adminTeacherLogin
                    ? legacyTeacherLogin
                      ? (legacyCredentials?.email ??
                        `teacher.${localSchoolId}@example.test`)
                      : await teacherLoginEmail(localSchoolId, username)
                    : String(fields.get('email') ?? '').trim();
                if (registering) {
                  registeringAccount.current = true;
                  try {
                    const { user } = await createUserWithEmailAndPassword(
                      auth,
                      email,
                      password,
                    );
                    try {
                      if (role === 'teacher') {
                        if (!teacherSchool)
                          throw new Error('Teacher school is missing.');
                        await submitTeacherApplication(
                          teacherSchool,
                          user.uid,
                          displayName,
                          username,
                        );
                      } else {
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
                      }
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
                  setShowAdminPassword(false);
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
            {(role !== 'teacher' || adminTeacherLogin) && (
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
            {role === 'teacher' &&
              !adminTeacherLogin &&
              !legacyTeacherLogin && (
                <label className="family-field">
                  {t('Teacher username', '教师登录名')}
                  <input
                    name="teacherUsername"
                    autoComplete="username"
                    minLength={3}
                    maxLength={32}
                    pattern="[A-Za-z0-9](?:[A-Za-z0-9_]|-){2,31}"
                    required
                  />
                </label>
              )}
            {registering && role === 'parent' && (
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
              {role === 'teacher' && !adminTeacherLogin && legacyTeacherLogin
                ? t('Teacher access code', '教师访问码')
                : t('Password', '密码')}
              <input
                name="password"
                type={
                  role === 'admin' && showAdminPassword ? 'text' : 'password'
                }
                autoComplete={registering ? 'new-password' : 'current-password'}
                minLength={registering ? 6 : undefined}
                required
              />
            </label>
            {role === 'admin' && (
              <label className="password-visibility">
                <input
                  type="checkbox"
                  checked={showAdminPassword}
                  onChange={(event) =>
                    setShowAdminPassword(event.target.checked)
                  }
                />
                {t('Show password', '显示密码')}
              </label>
            )}
            {registering && (
              <p className="pickup-status">
                {role === 'teacher'
                  ? t(
                      'Use at least 6 password characters. The school must verify your identity and application number before granting access.',
                      '密码至少 6 个字符。园方须核验您的身份和申请编号后才会授权。',
                    )
                  : t(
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
              {(role === 'parent' ||
                (role === 'teacher' &&
                  !adminTeacherLogin &&
                  !legacyTeacherLogin)) && (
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
                    : role === 'teacher'
                      ? t('Apply for access', '申请教师账号')
                      : t('Register', '注册家长账号')}
                </button>
              )}
              {role === 'teacher' && !adminTeacherLogin && !registering && (
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setLegacyTeacherLogin(!legacyTeacherLogin);
                    setFeedback(undefined);
                  }}
                >
                  {legacyTeacherLogin
                    ? t('Use username and password', '使用登录名和密码')
                    : t('Use existing access code', '使用已有访问码')}
                </button>
              )}
              {role === 'teacher' && !registering && (
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAdminTeacherLogin(!adminTeacherLogin);
                    setLegacyTeacherLogin(false);
                    setFeedback(undefined);
                  }}
                >
                  {adminTeacherLogin
                    ? t('Use teacher sign-in', '使用教师登录')
                    : t('Administrator sign-in', '管理员登录')}
                </button>
              )}
              {!registering &&
                (role === 'parent' ||
                  (role === 'teacher' &&
                    !adminTeacherLogin &&
                    !legacyTeacherLogin)) && (
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setResettingPassword(true);
                      setFeedback(undefined);
                    }}
                  >
                    {role === 'teacher'
                      ? t('Forgot username or password?', '忘记用户名或密码？')
                      : t('Forgot password?', '忘记密码？')}
                  </button>
                )}
            </div>
          </form>
          {role === 'admin' && <AdminRecoveryGuidance auth={auth} />}
        </section>
      )}
      {account === null &&
        role === 'teacher' &&
        resettingPassword &&
        (teacherSchool ? (
          <TeacherRecoveryRequest
            school={teacherSchool}
            auth={auth}
            onBack={() => {
              setResettingPassword(false);
              setFeedback(undefined);
            }}
          />
        ) : (
          <p role="alert">
            {t('Could not open account recovery.', '无法打开账号找回。')}
          </p>
        ))}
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
              const identity = String(
                new FormData(event.currentTarget).get('identity') ?? '',
              ).trim();
              void run(async () => {
                await requestPasswordReset(auth, identity);
                setFeedback('reset-requested');
              }, 'reset-error');
            }}
          >
            <label className="family-field">
              {t('Login email', '登录邮箱')}
              <input
                name="identity"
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
        children(
          account.uid,
          account.email,
          account.displayName,
          signOutButton,
        )}
    </>
  );
}
