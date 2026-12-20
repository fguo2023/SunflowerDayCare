import {
  collection,
  onSnapshot,
  query,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import { TeacherRecoveryPanel } from './TeacherRecoveryPanel';
import {
  createTeacherAccount,
  approveTeacherApplication,
  normalizeTeacherUsername,
  TeacherUsernameTakenError,
  updateTeacher,
} from './teacherAccess';

type Teacher = {
  id: string;
  displayName: string;
  accessAccount: boolean;
  active: boolean;
  username?: string;
};

export function TeacherRoster({
  school,
  reviewerUid,
}: {
  school: DocumentReference;
  reviewerUid: string;
}) {
  const { t } = useLocale();
  const formId = useId();
  const [teachers, setTeachers] = useState<Teacher[]>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [adding, setAdding] = useState(false);
  const [issued, setIssued] =
    useState<Awaited<ReturnType<typeof createTeacherAccount>>>();
  const [editing, setEditing] = useState<{ id: string; name: string }>();
  const [action, setAction] = useState<{
    id: string;
    kind: 'disable' | 'enable' | 'delete';
  }>();
  const [updating, setUpdating] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<'saved' | 'failed'>();
  const [status, setStatus] = useState<
    | 'saving'
    | 'saved'
    | 'invalid'
    | 'invalid-username'
    | 'username-taken'
    | 'failed'
    | 'unconfirmed'
  >();

  useEffect(
    () =>
      onSnapshot(
        collection(school, 'teacherRoster'),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.metadata.fromCache) {
            setTeachers(undefined);
            return;
          }
          const records: Teacher[] = [];
          for (const record of snapshot.docs) {
            const displayName: unknown = record.data().displayName;
            const username: unknown = record.data().username;
            if (
              typeof displayName !== 'string' ||
              !displayName.trim() ||
              (username !== undefined && typeof username !== 'string')
            ) {
              setLoadFailed(true);
              return;
            }
            records.push({
              id: record.id,
              displayName,
              accessAccount: record.data().accessAccount === true,
              active: record.data().active !== false,
              ...(typeof username === 'string' ? { username } : {}),
            });
          }
          setLoadFailed(false);
          setTeachers(
            records.sort((a, b) => a.displayName.localeCompare(b.displayName)),
          );
        },
        () => setLoadFailed(true),
      ),
    [school],
  );

  async function saveTeacher(
    id: string,
    change: { displayName: string } | { active: boolean } | 'delete',
  ) {
    if (updating) return;
    setUpdating(true);
    setUpdateStatus(undefined);
    try {
      await updateTeacher(school, reviewerUid, id, change);
      setEditing(undefined);
      setAction(undefined);
      setUpdateStatus('saved');
    } catch {
      setUpdateStatus('failed');
    } finally {
      setUpdating(false);
    }
  }

  return (
    <section
      className="panel family-panel"
      aria-labelledby="teacher-roster-heading"
    >
      <div className="parent-child-heading">
        <h2 id="teacher-roster-heading">{t('Teacher roster', '教师名单')}</h2>
        <button
          className="primary-button"
          type="button"
          aria-expanded={adding}
          aria-controls={adding ? formId : undefined}
          disabled={status === 'saving' || !!issued}
          onClick={() => {
            setAdding(!adding);
            setStatus(undefined);
          }}
        >
          {adding ? t('Close form', '关闭表单') : t('Add teacher', '添加教师')}
        </button>
      </div>
      <details className="teacher-fold">
        <summary>{t('About adding teachers', '添加教师须知')}</summary>
        <p>
          {t(
            'When an administrator adds a teacher, the generated password is shown only once; share it securely.',
            '管理员添加教师时，系统生成的密码仅显示一次，请安全交给教师。',
          )}
        </p>
      </details>
      <TeacherApplications school={school} reviewerUid={reviewerUid} />
      <TeacherRecoveryPanel
        school={school}
        reviewerUid={reviewerUid}
        teachers={teachers}
      />
      {adding && (
        <form
          id={formId}
          className="family-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (status === 'saving' || issued) return;
            const displayName = name.trim();
            if (!displayName || displayName.length > 100) {
              setStatus('invalid');
              return;
            }
            try {
              normalizeTeacherUsername(username);
            } catch {
              setStatus('invalid-username');
              return;
            }
            setStatus('saving');
            try {
              const result = await createTeacherAccount(
                school,
                reviewerUid,
                displayName,
                username,
              );
              setIssued(result);
              setName('');
              setUsername('');
              setAdding(false);
              setStatus(
                result.authorizationConfirmed ? 'saved' : 'unconfirmed',
              );
            } catch (error) {
              setStatus(
                error instanceof TeacherUsernameTakenError
                  ? 'username-taken'
                  : 'failed',
              );
            }
          }}
        >
          <label className="family-field">
            {t('Teacher name', '教师姓名')}
            <input
              required
              autoFocus
              maxLength={100}
              value={name}
              disabled={status === 'saving' || !!issued}
              onChange={(event) => {
                setName(event.currentTarget.value);
                setStatus(undefined);
              }}
            />
          </label>
          <label className="family-field">
            {t('Teacher username', '教师登录名')}
            <input
              required
              maxLength={32}
              minLength={3}
              pattern="[A-Za-z0-9](?:[A-Za-z0-9_]|-){2,31}"
              autoComplete="off"
              value={username}
              disabled={status === 'saving' || !!issued}
              onChange={(event) => {
                setUsername(event.currentTarget.value);
                setStatus(undefined);
              }}
            />
          </label>
          <p className="pickup-status">
            {t(
              '3–32 letters, numbers, underscores or hyphens; start with a letter or number.',
              '3–32 位字母、数字、下划线或连字符，须以字母或数字开头。',
            )}
          </p>
          <button
            className="primary-button"
            type="submit"
            disabled={status === 'saving' || !!issued}
          >
            {status === 'saving'
              ? t('Saving…', '正在保存…')
              : t('Save teacher', '保存教师')}
          </button>
          {status === 'invalid' && (
            <p role="alert">{t('Enter a teacher name.', '请输入教师姓名。')}</p>
          )}
          {status === 'invalid-username' && (
            <p role="alert">
              {t('Enter a valid username.', '请输入有效的教师登录名。')}
            </p>
          )}
          {status === 'username-taken' && (
            <p role="alert">
              {t(
                'This username is already in use. Choose another.',
                '该登录名已被使用，请更换。',
              )}
            </p>
          )}
          {status === 'failed' && (
            <p role="alert">
              {t(
                'Could not add the teacher. Try again.',
                '无法添加教师，请重试。',
              )}
            </p>
          )}
        </form>
      )}
      {status === 'saved' && (
        <p role="status">
          {t('Teacher added to the roster.', '教师已加入名单。')}
        </p>
      )}
      {status === 'unconfirmed' && (
        <p role="alert">
          {issued?.accountCreationConfirmed
            ? t(
                'Authorization could not be confirmed. Record the username and password and check the roster and teacher login before trying again. An unused account may remain.',
                '无法确认授权是否成功。请先记下登录名和密码，并检查教师名单及登录后再重试；系统可能留下未授权账号。',
              )
            : t(
                'Account creation could not be confirmed; authorization was not attempted. An unused account may remain. Contact the emulator operator before retrying.',
                '无法确认账号是否创建，尚未尝试授权；系统可能留下未授权账号。重试前请联系模拟器管理员。',
              )}
        </p>
      )}
      {issued && (
        <div role="status">
          <p>
            {t(
              'Teacher login (password shown once):',
              '教师登录信息（密码仅显示一次）：',
            )}
          </p>
          <p>
            {t('Username', '登录名')}: <strong>{issued.username}</strong>
          </p>
          <p>
            {t('Password', '密码')}: <code>{issued.password}</code>
          </p>
          <p>
            {t(
              'Leaving this page will hide the password permanently.',
              '离开此页面后将无法再次查看此密码。',
            )}
          </p>
          <button
            className="primary-button"
            type="button"
            onClick={() => setIssued(undefined)}
          >
            {t('I have recorded the password', '我已记下密码')}
          </button>
          {issued.signOutFailed && (
            <p role="alert">
              {t(
                'Could not close the temporary account session. Reload this page after recording the password.',
                '无法关闭临时账号会话，请记下密码后刷新页面。',
              )}
            </p>
          )}
        </div>
      )}
      {updateStatus === 'saved' && (
        <p role="status">{t('Teacher updated.', '教师资料已更新。')}</p>
      )}
      {updateStatus === 'failed' && (
        <p role="alert">
          {t(
            'Could not update the teacher. Check the name and try again.',
            '无法更新教师资料，请检查姓名后重试。',
          )}
        </p>
      )}
      {loadFailed ? (
        <p role="alert">
          {t('Could not load the teacher roster.', '无法读取教师名单。')}
        </p>
      ) : teachers === undefined ? (
        <p role="status">{t('Loading teachers…', '正在读取教师名单…')}</p>
      ) : teachers.length === 0 ? (
        <p>{t('No teachers in the roster.', '教师名单为空。')}</p>
      ) : (
        <>
          <ul className="profile-children">
            {teachers.map((teacher) => (
              <li key={teacher.id}>
                <div>
                  <strong>{teacher.displayName}</strong> —{' '}
                  {teacher.username && (
                    <span>
                      {t('Username', '登录名')}: {teacher.username} ·{' '}
                    </span>
                  )}
                  {!teacher.active
                    ? t('Access disabled', '已停用')
                    : teacher.accessAccount
                      ? t('Access account created', '已创建访问账号')
                      : t(
                          'Roster only; no access account',
                          '仅为名单，尚无访问账号',
                        )}
                </div>
                {editing?.id !== teacher.id && action?.id !== teacher.id && (
                  <div className="board-links">
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={updating}
                      onClick={() => {
                        setEditing({
                          id: teacher.id,
                          name: teacher.displayName,
                        });
                        setAction(undefined);
                        setUpdateStatus(undefined);
                      }}
                    >
                      {t('Rename', '改名')}
                    </button>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={updating}
                      onClick={() => {
                        setAction({
                          id: teacher.id,
                          kind: teacher.active ? 'disable' : 'enable',
                        });
                        setEditing(undefined);
                        setUpdateStatus(undefined);
                      }}
                    >
                      {teacher.active
                        ? t('Disable', '停用')
                        : t('Enable', '启用')}
                    </button>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={updating}
                      onClick={() => {
                        setAction({ id: teacher.id, kind: 'delete' });
                        setEditing(undefined);
                        setUpdateStatus(undefined);
                      }}
                    >
                      {t('Delete', '删除')}
                    </button>
                  </div>
                )}
                {editing?.id === teacher.id && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveTeacher(teacher.id, {
                        displayName: editing.name,
                      });
                    }}
                  >
                    <label>
                      {t('Teacher name', '教师姓名')}
                      <input
                        required
                        maxLength={100}
                        value={editing.name}
                        disabled={updating}
                        onChange={(event) =>
                          setEditing({
                            id: teacher.id,
                            name: event.currentTarget.value,
                          })
                        }
                      />
                    </label>
                    <div className="confirm-actions">
                      <button
                        className="primary-button"
                        type="submit"
                        disabled={updating}
                      >
                        {t('Save', '保存')}
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        disabled={updating}
                        onClick={() => setEditing(undefined)}
                      >
                        {t('Cancel', '取消')}
                      </button>
                    </div>
                  </form>
                )}
                {action?.id === teacher.id && (
                  <div>
                    <p>
                      {action.kind === 'delete'
                        ? t(
                            'Delete this teacher and revoke access? The account cannot be restored; attendance history remains.',
                            '删除该教师并撤销权限？教师记录无法恢复，历史出勤将保留。',
                          )
                        : action.kind === 'enable'
                          ? teacher.accessAccount
                            ? t(
                                'Enable this teacher? Their existing login will work again.',
                                '启用该教师？原登录方式将重新生效。',
                              )
                            : t(
                                'Enable this roster entry? It has no access account.',
                                '启用该名单记录？该教师尚无访问账号。',
                              )
                          : t(
                              'Disable this teacher’s access?',
                              '停用该教师的访问权限？',
                            )}
                    </p>
                    <div className="confirm-actions">
                      <button
                        className="primary-button"
                        type="button"
                        disabled={updating}
                        onClick={() =>
                          void saveTeacher(
                            teacher.id,
                            action.kind === 'delete'
                              ? 'delete'
                              : { active: action.kind === 'enable' },
                          )
                        }
                      >
                        {t('Confirm', '确认')}
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        disabled={updating}
                        onClick={() => setAction(undefined)}
                      >
                        {t('Cancel', '取消')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function TeacherApplications({
  school,
  reviewerUid,
}: {
  school: DocumentReference;
  reviewerUid: string;
}) {
  const { t } = useLocale();
  const [applications, setApplications] =
    useState<{ uid: string; displayName: string; username: string }[]>();
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'approved' | 'unconfirmed'>();
  useEffect(
    () =>
      onSnapshot(
        query(
          collection(school, 'teacherApplications'),
          where('status', '==', 'pending'),
        ),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.metadata.fromCache) {
            setApplications(undefined);
            return;
          }
          const records: {
            uid: string;
            displayName: string;
            username: string;
          }[] = [];
          for (const record of snapshot.docs) {
            const { displayName, username } = record.data();
            if (
              typeof displayName !== 'string' ||
              typeof username !== 'string'
            ) {
              setFailed(true);
              return;
            }
            records.push({ uid: record.id, displayName, username });
          }
          setFailed(false);
          setApplications(
            records.sort((a, b) => a.displayName.localeCompare(b.displayName)),
          );
        },
        () => setFailed(true),
      ),
    [school],
  );
  return (
    <details
      className="teacher-fold"
      aria-label={t('Teacher applications', '教师申请')}
    >
      <summary>
        {t('Pending teacher applications', '待审核教师申请')}
        {applications && (
          <span
            className="teacher-fold-count"
            data-pending={applications.length > 0}
          >
            {applications.length}
          </span>
        )}
      </summary>
      <p>
        {t(
          'Verify the teacher’s identity independently and match the application number on their signed-in page. The displayed username is not independently verified.',
          '请独立核验教师身份，并核对其登录页面显示的申请编号；显示的登录名未经独立验证。',
        )}
      </p>
      {failed ? (
        <p role="alert">
          {t('Could not load applications.', '无法读取教师申请。')}
        </p>
      ) : !applications ? (
        <p role="status">{t('Loading applications…', '正在读取教师申请…')}</p>
      ) : applications.length === 0 ? (
        <p>{t('No pending teacher applications.', '暂无待审核教师申请。')}</p>
      ) : (
        <ul className="profile-children">
          {applications.map((application) => (
            <li key={application.uid}>
              <p>
                <strong>{application.displayName}</strong> ·{' '}
                {t('Username', '登录名')}: {application.username}
              </p>
              <p>
                {t('Application number', '申请编号')}:{' '}
                <code>{application.uid}</code>
              </p>
              {selected === application.uid ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (busy) return;
                    setBusy(true);
                    setResult(undefined);
                    void approveTeacherApplication(
                      school,
                      application.uid,
                      reviewerUid,
                    )
                      .then(() => {
                        setSelected(undefined);
                        setResult('approved');
                      })
                      .catch(() => setResult('unconfirmed'))
                      .finally(() => setBusy(false));
                  }}
                >
                  <label>
                    <input type="checkbox" required disabled={busy} />{' '}
                    {t(
                      'I verified the teacher’s identity and matched this application number.',
                      '我已核验教师身份并核对申请编号。',
                    )}
                  </label>
                  <div className="confirm-actions">
                    <button
                      className="primary-button"
                      type="submit"
                      disabled={busy}
                    >
                      {busy
                        ? t('Approving…', '正在批准…')
                        : t('Confirm approval', '确认批准')}
                    </button>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busy}
                      onClick={() => setSelected(undefined)}
                    >
                      {t('Cancel', '取消')}
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSelected(application.uid);
                    setResult(undefined);
                  }}
                >
                  {t('Review', '审核')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {result === 'approved' && (
        <p role="status">{t('Teacher approved.', '教师已获批准。')}</p>
      )}
      {result === 'unconfirmed' && (
        <p role="alert">
          {t(
            'Approval could not be confirmed. Check the application and roster before retrying.',
            '无法确认审批结果，请先检查申请和教师名单再重试。',
          )}
        </p>
      )}
    </details>
  );
}
