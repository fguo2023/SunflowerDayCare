import {
  collection,
  onSnapshot,
  query,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { useEffect, useId, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  createTeacherAccount,
  approveTeacherApplication,
  normalizeTeacherUsername,
  saveTeacherNote,
  teacherNoteLimit,
  TeacherUsernameTakenError,
  updateTeacher,
} from './teacherAccess';

import { TeacherRecoveryPanel } from './TeacherRecoveryPanel';

export type Teacher = {
  id: string;
  displayName: string;
  accessAccount: boolean;
  active: boolean;
  username?: string;
  /** The administrator's private note; teachers cannot read it. */
  note?: string;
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
  const [newNote, setNewNote] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [managedId, setManagedId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const credentials = useRef<HTMLDivElement>(null);
  const [issued, setIssued] =
    useState<Awaited<ReturnType<typeof createTeacherAccount>>>();
  // The note being edited. Administrators no longer rename teachers; each
  // teacher changes their own name (owner, 2026-12-25).
  const [editing, setEditing] = useState<{ id: string; note: string }>();
  const [action, setAction] = useState<{
    id: string;
    kind: 'disable' | 'enable' | 'delete';
  }>();
  const [updating, setUpdating] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<'saved' | 'failed'>();
  const [reissue, setReissue] = useState<{
    id: string;
    username: string;
    requestId?: string;
  }>();
  const [reissueStatus, setReissueStatus] = useState<
    | 'saving'
    | 'invalid-username'
    | 'username-taken'
    | 'failed'
    | 'reissued'
    | 'old-not-disabled'
  >();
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
            const note: unknown = record.data().note;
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
              ...(typeof note === 'string' && note ? { note } : {}),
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

  useEffect(() => {
    if (issued) credentials.current?.focus();
  }, [issued]);

  const busy = updating || status === 'saving' || reissueStatus === 'saving';
  const term = search.trim().toLowerCase();
  const visibleTeachers = teachers?.filter(
    (teacher) =>
      (filter === 'all' || teacherStatus(teacher) === filter) &&
      (teacher.displayName.toLowerCase().includes(term) ||
        teacher.username?.toLowerCase().includes(term)),
  );

  function manageTeacher(id?: string) {
    setManagedId(id);
    setEditing(undefined);
    setAction(undefined);
    setReissue(undefined);
    setUpdateStatus(undefined);
  }

  async function saveTeacher(
    id: string,
    change: { note: string } | { active: boolean } | 'delete',
  ) {
    if (updating) return;
    setUpdating(true);
    setUpdateStatus(undefined);
    try {
      if (typeof change === 'object' && 'note' in change)
        await saveTeacherNote(school, id, change.note);
      else await updateTeacher(school, reviewerUid, id, change);
      setEditing(undefined);
      setAction(undefined);
      setUpdateStatus('saved');
    } catch {
      setUpdateStatus('failed');
    } finally {
      setUpdating(false);
    }
  }

  async function reissueTeacher(
    teacher: Teacher,
    username: string,
    requestId?: string,
  ) {
    if (reissueStatus === 'saving' || issued) return;
    try {
      normalizeTeacherUsername(username);
    } catch {
      setReissueStatus('invalid-username');
      return;
    }
    setReissueStatus('saving');
    setUpdateStatus(undefined);
    setStatus(undefined);
    try {
      const result = await createTeacherAccount(
        school,
        reviewerUid,
        teacher.displayName,
        username,
        undefined,
        { requestId, teacherId: teacher.id },
      );
      setIssued(result);
      setReissue(undefined);
      if (!result.authorizationConfirmed) {
        setReissueStatus(undefined);
        setStatus('unconfirmed');
        return;
      }
      if (teacher.active) {
        try {
          await updateTeacher(
            school,
            reviewerUid,
            teacher.id,
            { active: false },
            requestId,
          );
        } catch {
          setReissueStatus('old-not-disabled');
          return;
        }
      }
      setReissueStatus('reissued');
    } catch (error) {
      setReissueStatus(
        error instanceof TeacherUsernameTakenError
          ? 'username-taken'
          : 'failed',
      );
    }
  }

  function renderReissueForm(teacher: Teacher) {
    if (!reissue || reissue.id !== teacher.id) return null;
    return (
      <form
        key={teacher.id}
        onSubmit={(event) => {
          event.preventDefault();
          void reissueTeacher(teacher, reissue.username, reissue.requestId);
        }}
      >
        <p>
          {t(
            'Use this when the teacher forgot their username or password. A new username and one-time password are issued, and the old account is disabled. Attendance history is kept.',
            '用于教师忘记登录名或密码。系统将生成新的登录名和一次性密码，并停用旧账号；历史出勤记录保留。',
          )}
        </p>
        <label className="family-field">
          {t('New username', '新登录名')}
          <input
            required
            maxLength={32}
            minLength={3}
            pattern="[A-Za-z0-9](?:[A-Za-z0-9_]|-){2,31}"
            autoComplete="off"
            value={reissue.username}
            disabled={reissueStatus === 'saving'}
            onChange={(event) => {
              setReissue({
                ...reissue,
                username: event.currentTarget.value,
              });
              setReissueStatus(undefined);
            }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            required
            disabled={reissueStatus === 'saving'}
          />{' '}
          {t(
            reissue.requestId
              ? 'I verified this teacher in person and matched the request number.'
              : 'I verified this teacher in person.',
            reissue.requestId
              ? '我已当面核验教师本人，并核对请求编号。'
              : '我已当面核验教师本人。',
          )}
        </label>
        <div className="confirm-actions">
          <button
            className="primary-button"
            type="submit"
            disabled={reissueStatus === 'saving'}
          >
            {reissueStatus === 'saving'
              ? t('Issuing…', '正在开通…')
              : t('Issue new account', '开通新账号')}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={reissueStatus === 'saving'}
            onClick={() => {
              setReissue(undefined);
              setReissueStatus(undefined);
            }}
          >
            {t('Cancel', '取消')}
          </button>
        </div>
        {reissueStatus === 'invalid-username' && (
          <p role="alert">
            {t('Enter a valid username.', '请输入有效的教师登录名。')}
          </p>
        )}
        {reissueStatus === 'username-taken' && (
          <p role="alert">
            {t(
              'This username is already in use. Choose another.',
              '该登录名已被使用，请更换。',
            )}
          </p>
        )}
        {reissueStatus === 'failed' && (
          <p role="alert">
            {t(
              'Could not issue the account. The old account was not changed. Try again.',
              '无法开通账号，旧账号未作更改，请重试。',
            )}
          </p>
        )}
      </form>
    );
  }

  const selectedTeacher =
    reissue?.requestId && !loadFailed
      ? teachers?.find(
          (teacher) =>
            teacher.id === reissue.id &&
            teacher.active &&
            teacher.accessAccount,
        )
      : undefined;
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
          disabled={busy || !!issued || !!reissue?.requestId}
          onClick={() => {
            if (adding) setNewNote('');
            manageTeacher();
            setAdding(!adding);
            setStatus(undefined);
          }}
        >
          {adding ? t('Close form', '关闭表单') : t('Add teacher', '添加教师')}
        </button>
      </div>
      <div className="teacher-tools">
        <TeacherApplications school={school} reviewerUid={reviewerUid} />
        <TeacherRecoveryPanel
          school={school}
          reviewerUid={reviewerUid}
          teachers={loadFailed ? undefined : teachers}
          busy={busy || !!issued}
          selection={
            reissue?.requestId
              ? { requestId: reissue.requestId, teacherId: reissue.id }
              : undefined
          }
          onSelect={(requestId, teacher) => {
            manageTeacher();
            setAdding(false);
            setNewNote('');
            setReissueStatus(undefined);
            if (teacher && teachers)
              setReissue({
                id: teacher.id,
                requestId,
                username: teacher.username
                  ? nextTeacherUsername(teacher.username, teachers)
                  : '',
              });
          }}
        >
          {selectedTeacher && renderReissueForm(selectedTeacher)}
        </TeacherRecoveryPanel>
        <details className="teacher-fold">
          <summary>{t('Account guide', '账号开通与找回')}</summary>
          <p>
            {t(
              'When an administrator adds a teacher, the generated password is shown only once; share it securely.',
              '管理员添加教师时，系统生成的密码仅显示一次，请安全交给教师。',
            )}
          </p>
          <p>
            {t(
              'Open Password reset requests and verify the teacher in person against the request number. Select the teacher by name and username. For walk-ins, use Manage → Reissue account. The teacher gets a new username and a one-time password; the old account is disabled. Ask the teacher to change the password under Edit profile after signing in.',
              '展开「重置密码请求」，当面核验教师本人和请求编号，按姓名和登录名选择教师。未提交请求时，可点「管理」→「重新开通账号」。系统为教师生成新的登录名和一次性密码，并停用旧账号。请提醒教师登录后在「更改资料」中改成自己的密码。',
            )}
          </p>
        </details>
      </div>
      {adding && (
        <form
          id={formId}
          className="family-form teacher-add-form"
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
                newNote,
              );
              setIssued(result);
              setName('');
              setUsername('');
              setNewNote('');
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
          <label className="family-field teacher-new-note">
            {t(
              `Note (optional, administrators only, up to ${teacherNoteLimit} characters)`,
              `教师备注（选填，仅管理员可见，最多 ${teacherNoteLimit} 字）`,
            )}
            <textarea
              rows={2}
              maxLength={teacherNoteLimit}
              value={newNote}
              disabled={status === 'saving' || !!issued}
              onChange={(event) => setNewNote(event.currentTarget.value)}
            />
          </label>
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
        <div
          className="teacher-credentials"
          role="status"
          tabIndex={-1}
          ref={credentials}
        >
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
            onClick={() => {
              setIssued(undefined);
              if (status === 'saved') setStatus(undefined);
              if (reissueStatus === 'reissued') setReissueStatus(undefined);
            }}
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
      {reissueStatus === 'reissued' && (
        <p role="status">
          {t(
            'New account issued and the old account disabled.',
            '已开通新账号，旧账号已停用。',
          )}
        </p>
      )}
      {reissueStatus === 'old-not-disabled' && (
        <p role="alert">
          {t(
            'The new account was issued, but the old account could not be disabled. Disable it in the list below.',
            '新账号已开通，但旧账号未能停用，请在下方名单中手动停用。',
          )}
        </p>
      )}
      {updateStatus === 'saved' && (
        <p role="status">{t('Teacher updated.', '教师资料已更新。')}</p>
      )}
      {updateStatus === 'failed' && (
        <p role="alert">
          {t(
            'Could not update the teacher. Check the connection and try again.',
            '无法更新教师资料，请检查网络后重试。',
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
          <div className="teacher-filters">
            <input
              type="search"
              aria-label={t('Search by name or username', '搜索姓名或登录名')}
              placeholder={t('Search by name or username', '搜索姓名或登录名')}
              value={search}
              disabled={busy || !!reissue?.requestId}
              onChange={(event) => {
                setSearch(event.currentTarget.value);
                manageTeacher();
              }}
            />
            <select
              aria-label={t('Account status', '账号状态')}
              value={filter}
              disabled={busy || !!reissue?.requestId}
              onChange={(event) => {
                setFilter(event.currentTarget.value);
                manageTeacher();
              }}
            >
              <option value="all">
                {t('All', '全部')} ({teachers.length})
              </option>
              <option value="enabled">{t('Enabled', '已启用')}</option>
              <option value="disabled">{t('Disabled', '已停用')}</option>
              <option value="listed">{t('Roster only', '仅名单')}</option>
            </select>
          </div>
          {visibleTeachers?.length === 0 && (
            <p role="status">
              {t('No matching teachers.', '没有符合条件的教师。')}
            </p>
          )}
          <ul className="teacher-list" aria-labelledby="teacher-roster-heading">
            {visibleTeachers?.map((teacher) => (
              <li key={teacher.id}>
                <div className="teacher-summary">
                  <div className="teacher-identity">
                    <strong>{teacher.displayName}</strong>
                    {teacher.username && (
                      <span>
                        {t('Username', '登录名')} · {teacher.username}
                      </span>
                    )}
                    {teacher.note && (
                      <span className="teacher-note">
                        {t('Note', '备注')} · {teacher.note}
                      </span>
                    )}
                  </div>
                  <span
                    className="teacher-badge"
                    data-state={teacherStatus(teacher)}
                  >
                    {!teacher.active
                      ? t('Disabled', '已停用')
                      : teacher.accessAccount && teacher.username
                        ? t('Enabled', '已启用')
                        : t('Roster only', '仅名单')}
                  </span>
                  <button
                    className="secondary-button"
                    type="button"
                    aria-expanded={managedId === teacher.id}
                    aria-label={
                      managedId === teacher.id
                        ? t(
                            `Close ${teacher.displayName}`,
                            `收起 ${teacher.displayName}`,
                          )
                        : t(
                            `Manage ${teacher.displayName}`,
                            `管理 ${teacher.displayName}`,
                          )
                    }
                    disabled={
                      busy || adding || !!issued || !!reissue?.requestId
                    }
                    onClick={() =>
                      manageTeacher(
                        managedId === teacher.id ? undefined : teacher.id,
                      )
                    }
                  >
                    {managedId === teacher.id
                      ? t('Close', '收起')
                      : t('Manage', '管理')}
                  </button>
                </div>
                {managedId === teacher.id && (
                  <div className="teacher-management">
                    {editing?.id !== teacher.id &&
                      action?.id !== teacher.id &&
                      reissue?.id !== teacher.id && (
                        <div className="teacher-actions">
                          <button
                            className="secondary-button"
                            type="button"
                            disabled={updating}
                            onClick={() => {
                              setEditing({
                                id: teacher.id,
                                note: teacher.note ?? '',
                              });
                              setAction(undefined);
                              setUpdateStatus(undefined);
                            }}
                          >
                            {teacher.note
                              ? t('Edit note', '修改备注')
                              : t('Add note', '添加备注')}
                          </button>
                          <button
                            className="secondary-button"
                            type="button"
                            disabled={
                              updating ||
                              (!teacher.active &&
                                teacher.accessAccount &&
                                !teacher.username)
                            }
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
                          {teacher.accessAccount && (
                            <button
                              className="secondary-button"
                              type="button"
                              disabled={updating || reissueStatus === 'saving'}
                              onClick={() => {
                                setReissue({
                                  id: teacher.id,
                                  username: teacher.username
                                    ? nextTeacherUsername(
                                        teacher.username,
                                        teachers,
                                      )
                                    : '',
                                });
                                setEditing(undefined);
                                setAction(undefined);
                                setUpdateStatus(undefined);
                                setReissueStatus(undefined);
                              }}
                            >
                              {t('Reissue account', '重新开通账号')}
                            </button>
                          )}
                          <button
                            className="secondary-button teacher-delete"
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
                    {!reissue?.requestId && renderReissueForm(teacher)}
                    {editing?.id === teacher.id && (
                      <form
                        key="note"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void saveTeacher(teacher.id, {
                            note: editing.note,
                          });
                        }}
                      >
                        <label className="family-field">
                          {t(
                            `Note (administrators only, up to ${teacherNoteLimit} characters)`,
                            `备注（仅管理员可见，最多 ${teacherNoteLimit} 字）`,
                          )}
                          <textarea
                            rows={3}
                            maxLength={teacherNoteLimit}
                            value={editing.note}
                            disabled={updating}
                            onChange={(event) =>
                              setEditing({
                                id: teacher.id,
                                note: event.currentTarget.value,
                              })
                            }
                          />
                        </label>
                        <p className="pickup-status">
                          {t(
                            'Teachers change their own names. Leave the note empty to remove it.',
                            '教师姓名由教师本人在「更改资料」中修改。清空备注即可删除。',
                          )}
                        </p>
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
                              ? teacher.accessAccount && teacher.username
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

function teacherStatus(teacher: Teacher) {
  if (!teacher.active) return 'disabled';
  return teacher.accessAccount && teacher.username ? 'enabled' : 'listed';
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
      className="teacher-fold teacher-applications"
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
        <ul className="teacher-list">
          {applications.map((application) => (
            <li key={application.uid}>
              <div>
                <p>
                  <strong>{application.displayName}</strong> ·{' '}
                  {t('Username', '登录名')}: {application.username}
                </p>
                <p>
                  {t('Application number', '申请编号')}:{' '}
                  <code>{application.uid}</code>
                </p>
              </div>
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

export function nextTeacherUsername(
  username: string,
  teachers: readonly { username?: string }[],
) {
  const taken = new Set(
    teachers.flatMap((teacher) =>
      teacher.username ? [teacher.username.toLowerCase()] : [],
    ),
  );
  const stripped = username.toLowerCase().replace(/\d+$/, '');
  const base = stripped.length >= 2 ? stripped : username.toLowerCase();
  for (let number = 2; ; number++) {
    const suffix = String(number);
    const candidate = `${base.slice(0, 32 - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}
