import { browserSessionPersistence } from 'firebase/auth';
import { SchoolNameHeading } from '../admin/SchoolNameHeading';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import teacherIllustration from '../../assets/teacher-sunflower.png';
import {
  createEmulatorClient,
  localSchoolId,
} from '../../config/firebaseEmulator';
import {
  changeTeacherPassword,
  isTeacherAccessEmail,
  isTeacherUsernameEmail,
  submitTeacherApplication,
  teacherLoginEmail,
} from '../admin/teacherAccess';
import EmulatorAccountAccess from '../pickup/EmulatorAccountAccess';
import { EmulatorAttendance } from './EmulatorAttendance';
import { useStudentRoster } from './useStudentRoster';
import { StudentLeavePanel, useStudentLeaves } from './StudentLeavePanel';
import { ProgramDayPanel } from './ProgramDayPanel';

const teacherClient = createEmulatorClient(
  'sunflower-local-teacher',
  browserSessionPersistence,
);
const school = doc(teacherClient.firestore, 'schools', localSchoolId);

export default function EmulatorTeacher({
  allowAdminSignIn = true,
}: {
  allowAdminSignIn?: boolean;
}) {
  return (
    <EmulatorAccountAccess
      role="teacher"
      auth={teacherClient.auth}
      teacherSchool={school}
      allowAdminSignIn={allowAdminSignIn}
    >
      {(uid, email, _displayName, signOutButton) => (
        <TeacherRoster
          key={uid}
          uid={uid}
          email={email}
          signOutButton={signOutButton}
        />
      )}
    </EmulatorAccountAccess>
  );
}

type TeacherMembership =
  { name: string } | 'missing' | 'inactive' | 'denied' | undefined;

function TeacherRoster({
  uid,
  email,
  signOutButton,
}: {
  uid: string;
  email: string;
  signOutButton: ReactNode;
}) {
  const { t } = useLocale();
  const [membership, setMembership] = useState<TeacherMembership>();
  useEffect(
    () =>
      onSnapshot(
        doc(school, 'members', uid),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.metadata.fromCache) {
            setMembership(undefined);
            return;
          }
          const member = snapshot.data();
          setMembership(
            !snapshot.exists()
              ? 'missing'
              : member?.role === 'TEACHER' && member.active === false
                ? 'inactive'
                : (member?.role === 'TEACHER' || member?.role === 'ADMIN') &&
                    member.active === true &&
                    typeof member.displayName === 'string' &&
                    member.displayName.trim()
                  ? { name: member.displayName }
                  : 'denied',
          );
        },
        () => setMembership('denied'),
      ),
    [uid],
  );
  let content: ReactNode;
  if (membership === 'missing' && isTeacherUsernameEmail(email))
    content = <TeacherApplicationStatus uid={uid} email={email} />;
  else if (membership === 'inactive' && isTeacherUsernameEmail(email)) {
    content = (
      <section className="panel family-panel">
        <p role="status">
          {t(
            'Teacher access is disabled. Show this account number to the administrator.',
            '教师权限已停用，请向管理员出示此账号编号。',
          )}
        </p>
        <p>
          {t('Account number', '账号编号')}: <code>{uid}</code>
        </p>
      </section>
    );
  } else if (
    membership === 'denied' ||
    membership === 'missing' ||
    membership === 'inactive'
  ) {
    content = (
      <p role="alert">
        {t(
          'Could not open the school roster. Sign in with an authorized school account.',
          '无法打开学生名册，请使用本园授权账号登录。',
        )}
      </p>
    );
  } else if (!membership) {
    content = (
      <p role="status">
        {t('Connecting to the school roster…', '正在连接本园学生名册…')}
      </p>
    );
  } else {
    content = <TeacherWorkspace uid={uid} name={membership.name} />;
  }
  return (
    <>
      <TeacherAccountControls
        email={email}
        canChangePassword={typeof membership === 'object'}
        signOutButton={signOutButton}
      />
      {content}
    </>
  );
}

function TeacherWorkspace({ uid, name }: { uid: string; name: string }) {
  const { t } = useLocale();
  const students = useStudentRoster(school);
  if (students === 'denied')
    return (
      <p role="alert">
        {t('Could not open the school roster.', '无法打开学生名册。')}
      </p>
    );
  if (!students)
    return (
      <p role="status">
        {t('Connecting to the school roster…', '正在连接本园学生名册…')}
      </p>
    );
  return (
    <>
      <p className="pickup-status">
        {t('Signed in', '已登录')}：{name}
      </p>
      <EmulatorAttendance
        school={school}
        role="teacher"
        students={students}
        actorUid={uid}
      />
      <TeacherLeave uid={uid} students={students} />
      <details className="panel family-panel teacher-leave">
        <summary>
          <h2>{t('Weekend / holiday day lists', '周末班 / 假期班名单')}</h2>
        </summary>
        <ProgramDayPanel
          school={school}
          actorUid={uid}
          students={students.filter(({ active }) => active !== false)}
        />
      </details>
    </>
  );
}

function TeacherLeave({
  uid,
  students,
}: {
  uid: string;
  students: { id: string; name: string; active?: boolean }[];
}) {
  const { t } = useLocale();
  const leaves = useStudentLeaves(school);
  return (
    <details className="panel family-panel teacher-leave">
      <summary>
        <h2>{t('Leave', '请假')}</h2>
      </summary>
      <StudentLeavePanel
        school={school}
        actorUid={uid}
        students={students.filter(({ active }) => active !== false)}
        leaves={leaves}
      />
    </details>
  );
}

function TeacherApplicationStatus({
  uid,
  email,
}: {
  uid: string;
  email: string;
}) {
  const { t } = useLocale();
  const [application, setApplication] = useState<
    'missing' | 'pending' | 'approved' | 'failed'
  >();
  const [submission, setSubmission] = useState<
    'saving' | 'username' | 'failed'
  >();
  useEffect(
    () =>
      onSnapshot(
        doc(school, 'teacherApplications', uid),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.metadata.fromCache) {
            setApplication(undefined);
            return;
          }
          const status: unknown = snapshot.data()?.status;
          setApplication(
            !snapshot.exists()
              ? 'missing'
              : status === 'pending' || status === 'approved'
                ? status
                : 'failed',
          );
        },
        () => setApplication('failed'),
      ),
    [uid],
  );
  return (
    <section className="panel family-panel">
      <h2>{t('Teacher application', '教师申请')}</h2>
      <p>
        {t('Application number', '申请编号')}: <code>{uid}</code>
      </p>
      {!application && (
        <p role="status">{t('Checking application…', '正在查询申请…')}</p>
      )}
      {application === 'pending' && (
        <p role="status">
          {t(
            'Waiting for administrator approval. Contact the school to verify your identity and application number.',
            '等待管理员审核，请联系园方核验身份和申请编号。',
          )}
        </p>
      )}
      {application === 'approved' && (
        <p role="alert">
          {t(
            'This application was approved, but the account has no current access. Contact the administrator.',
            '该申请曾获批准，但账号目前没有访问权限，请联系管理员。',
          )}
        </p>
      )}
      {application === 'failed' && (
        <p role="alert">
          {t('Could not check the application.', '无法查询申请状态。')}
        </p>
      )}
      {application === 'missing' && (
        <form
          className="family-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (submission === 'saving') return;
            const fields = new FormData(event.currentTarget);
            const name = String(fields.get('displayName') ?? '');
            const username = String(fields.get('username') ?? '');
            setSubmission('saving');
            void (async () => {
              try {
                if ((await teacherLoginEmail(school.id, username)) !== email) {
                  setSubmission('username');
                  return;
                }
                await submitTeacherApplication(school, uid, name, username);
                setSubmission(undefined);
              } catch {
                setSubmission('failed');
              }
            })();
          }}
        >
          <p>
            {t(
              'No application was confirmed. Enter your name and login username to submit it.',
              '尚未确认申请，请输入姓名和登录名以提交申请。',
            )}
          </p>
          <label className="family-field">
            {t('Teacher name', '教师姓名')}
            <input
              name="displayName"
              required
              maxLength={100}
              pattern=".*\S.*"
            />
          </label>
          <label className="family-field">
            {t('Teacher username', '教师登录名')}
            <input
              name="username"
              required
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9](?:[A-Za-z0-9_]|-){2,31}"
            />
          </label>
          <button
            type="submit"
            className="primary-button"
            disabled={submission === 'saving'}
          >
            {submission === 'saving'
              ? t('Submitting…', '正在提交…')
              : t('Submit application', '提交申请')}
          </button>
          {submission === 'username' && (
            <p role="alert">
              {t(
                'Enter the username used to sign in.',
                '请输入当前账号的登录名。',
              )}
            </p>
          )}
          {submission === 'failed' && (
            <p role="alert">
              {t(
                'Submission could not be confirmed. Check the connection and application status before retrying.',
                '无法确认申请是否提交，请检查连接和申请状态后再重试。',
              )}
            </p>
          )}
        </form>
      )}
    </section>
  );
}

function TeacherAccountControls({
  email,
  canChangePassword,
  signOutButton,
}: {
  email: string;
  canChangePassword: boolean;
  signOutButton: ReactNode;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<
    'saving' | 'mismatch' | 'failed' | 'saved'
  >();
  const formId = useId();
  const canEdit = canChangePassword && isTeacherUsernameEmail(email);
  const busy = status === 'saving';
  return (
    <section className="panel teacher-account-controls">
      <SchoolNameHeading school={school} />
      <div className="teacher-account-heading">
        <div className="board-links">
          {canEdit && (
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
          )}
          {signOutButton}
        </div>
        <img
          className="teacher-account-illustration"
          src={teacherIllustration}
          alt=""
          width={468}
          height={512}
        />
      </div>
      {canChangePassword &&
        isTeacherAccessEmail(email) &&
        !isTeacherUsernameEmail(email) && (
          <p className="pickup-status">
            {t(
              'Older access-code accounts cannot change their password here.',
              '旧访问码账号暂不支持在此更改密码。',
            )}
          </p>
        )}
      {canEdit && open && (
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
            void changeTeacherPassword(teacherClient.auth, current, password)
              .then(() => {
                form.reset();
                setOpen(false);
                setStatus('saved');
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
      {canEdit && status === 'saved' && (
        <p role="status">{t('Password updated.', '密码已更新。')}</p>
      )}
    </section>
  );
}
