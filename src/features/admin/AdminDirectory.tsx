import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import { AttendanceConfirmationAction } from '../attendance/AttendanceConfirmationAction';
import {
  directoryName,
  type DirectoryDetails,
  type DirectoryEntry,
  type DirectoryRole,
} from './demoDirectory';

const groups = [
  { role: 'teacher', label: ['Teachers', '教师'] },
  { role: 'parent', label: ['Parents', '家长'] },
  { role: 'student', label: ['Students', '学生'] },
] as const;

const roleNames = { teacher: '教师', parent: '家长', student: '学生' };

const noticeActions = {
  saved: ['saved', '已保存'],
  deactivated: ['deactivated', '已停用'],
  reactivated: ['reactivated', '已恢复'],
} as const;

function directoryDetail(entry: DirectoryEntry) {
  if (entry.role === 'student') return entry.classroom;
  if (entry.role === 'parent') return entry.email;
  return '';
}

function DirectoryEditor({
  directory,
  role,
  entry,
  onSave,
  onCancel,
}: {
  directory: DirectoryEntry[];
  role: DirectoryRole;
  entry: DirectoryEntry | undefined;
  onSave: (details: DirectoryDetails, id?: string) => void;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<'name' | 'duplicate-email' | null>(null);
  const student = entry?.role === 'student' ? entry : undefined;
  const account = entry && entry.role !== 'student' ? entry : undefined;
  const actionTitle = entry
    ? t(`Edit ${role}`, `编辑${roleNames[role]}`)
    : t(`Add ${role}`, `添加${roleNames[role]}`);

  useEffect(() => {
    formRef.current?.querySelector('input')?.focus();
  }, []);

  return (
    <form
      className="directory-editor"
      ref={formRef}
      aria-label={actionTitle}
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const name = String(fields.get('name') ?? '').trim();
        if (!name) {
          setError('name');
          return;
        }
        if (role === 'student') {
          onSave(
            {
              role,
              firstName: name,
              lastName: String(fields.get('lastName') ?? '').trim(),
              preferredName: String(fields.get('preferredName') ?? '').trim(),
              classroom: String(fields.get('classroom') ?? '').trim(),
              ...(student && {
                guardianIds: fields.getAll('guardianIds').map(String),
              }),
            },
            entry?.id,
          );
          return;
        }

        if (role === 'teacher') {
          onSave({ role, name }, entry?.id);
          return;
        }

        const email = String(fields.get('email') ?? '')
          .trim()
          .toLowerCase();
        if (
          directory.some(
            (person) =>
              person.role === 'parent' &&
              person.id !== entry?.id &&
              person.email === email,
          )
        ) {
          setError('duplicate-email');
          return;
        }
        onSave({ role, name, email }, entry?.id);
      }}
    >
      <h3>{actionTitle}</h3>
      <div className="family-fields">
        <label className="family-field">
          {role === 'student' ? t('First name', '名') : t('Name', '姓名')}
          <input
            name="name"
            maxLength={role === 'student' ? 50 : 100}
            required
            defaultValue={student?.firstName ?? account?.name ?? ''}
            onChange={() => setError(null)}
          />
        </label>
        {role === 'student' ? (
          <>
            <label className="family-field">
              {t('Last name (optional)', '姓（选填）')}
              <input
                name="lastName"
                maxLength={50}
                defaultValue={student?.lastName ?? ''}
              />
            </label>
            <label className="family-field">
              {t(
                'Preferred name (display name, optional)',
                'Preferred Name（显示名，选填）',
              )}
              <input
                name="preferredName"
                maxLength={100}
                defaultValue={student?.preferredName ?? ''}
              />
            </label>
            <label className="family-field">
              {t('Classroom (optional)', '班级（选填）')}
              <input
                name="classroom"
                maxLength={70}
                defaultValue={student?.classroom ?? ''}
              />
            </label>
          </>
        ) : role === 'parent' ? (
          <label className="family-field">
            {t('Email address', '电子邮箱')}
            <input
              name="email"
              type="email"
              maxLength={254}
              required
              defaultValue={entry?.role === 'parent' ? entry.email : ''}
              onChange={() => setError(null)}
            />
          </label>
        ) : null}
      </div>
      {student && (
        <fieldset className="directory-guardians">
          <legend>{t('Authorized caregivers', '获授权接领人')}</legend>
          {directory.flatMap((person) =>
            person.role === 'parent' ? (
              <label key={person.id}>
                <input
                  type="checkbox"
                  name="guardianIds"
                  value={person.id}
                  defaultChecked={student.guardianIds?.includes(person.id)}
                />
                {person.name} {!person.active && t('(Inactive)', '（已停用）')}
              </label>
            ) : (
              []
            ),
          )}
        </fieldset>
      )}
      {error === 'name' && (
        <p role="alert">
          {role === 'student'
            ? t('Enter a first name.', '请输入名。')
            : t('Enter a name.', '请输入姓名。')}
        </p>
      )}
      {error === 'duplicate-email' && (
        <p role="alert">
          {t(
            'This email is already in the demo directory.',
            '这个邮箱已存在于演示名册中。',
          )}
        </p>
      )}
      <div className="board-links">
        <button className="primary-button" type="submit">
          {entry
            ? t('Save changes', '保存更改')
            : t(`Save ${role}`, `保存${roleNames[role]}资料`)}
        </button>
        <button className="secondary-button" type="button" onClick={onCancel}>
          {t('Cancel', '取消')}
        </button>
      </div>
    </form>
  );
}

export function AdminDirectory({
  directory,
  onSave,
  onStatusChange,
  graduatedStudentIds,
}: {
  directory: DirectoryEntry[];
  onSave: (details: DirectoryDetails, id?: string) => void;
  onStatusChange: (id: string, active: boolean, graduated?: boolean) => void;
  graduatedStudentIds: ReadonlySet<string>;
}) {
  const { t, localize } = useLocale();
  const [role, setRole] = useState<DirectoryRole>('teacher');
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<DirectoryEntry | 'create' | null>(null);
  const [notice, setNotice] = useState<{
    name: string;
    action: keyof typeof noticeActions;
  } | null>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const search = query.trim().toLowerCase();
  const matching = directory.filter((entry) => {
    if (entry.role !== role) return false;
    return `${directoryName(entry)} ${directoryDetail(entry)}`
      .toLowerCase()
      .includes(search);
  });

  function closeEditor() {
    setEditor(null);
    addButtonRef.current?.focus();
  }

  return (
    <section
      className="panel admin-directory"
      aria-labelledby="directory-heading"
    >
      <h2 id="directory-heading">{t('People', '人员名册')}</h2>
      <div
        className="directory-groups"
        role="group"
        aria-label={t('Directory category', '名册类别')}
      >
        {groups.map(({ role: category, label }) => (
          <button
            className="secondary-button"
            type="button"
            key={category}
            aria-pressed={role === category}
            onClick={() => {
              if (category === role) return;
              setRole(category);
              setQuery('');
              setEditor(null);
              setNotice(null);
            }}
          >
            {localize(label)}
          </button>
        ))}
      </div>

      <div className="directory-toolbar">
        <label className="family-field">
          {t(`Search ${role}s`, `搜索${roleNames[role]}`)}
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
        <button
          className="primary-button"
          type="button"
          ref={addButtonRef}
          onClick={() => {
            setEditor('create');
            setNotice(null);
          }}
        >
          {t(`Add ${role}`, `添加${roleNames[role]}`)}
        </button>
      </div>

      {editor && (
        <DirectoryEditor
          key={editor === 'create' ? role : editor.id}
          directory={directory}
          role={role}
          entry={editor === 'create' ? undefined : editor}
          onSave={(details, id) => {
            onSave(details, id);
            setQuery('');
            setNotice({ name: directoryName(details), action: 'saved' });
            closeEditor();
          }}
          onCancel={closeEditor}
        />
      )}
      <p className="directory-notice" role="status">
        {notice &&
          t(
            `${notice.name} ${noticeActions[notice.action][0]} in the demo directory.`,
            `演示名册中${noticeActions[notice.action][1]} ${notice.name} 的资料。`,
          )}
      </p>

      {matching.length > 0 ? (
        <ul
          className="directory-list"
          aria-label={t(`${role} directory`, `${roleNames[role]}名册`)}
        >
          {matching.map((entry) => {
            const name = directoryName(entry);
            const detail = directoryDetail(entry);
            const statusAction = entry.active
              ? t('Deactivate', '停用')
              : t('Reactivate', '恢复');
            return (
              <li className="directory-row" key={entry.id}>
                <div>
                  <h3>{name}</h3>
                  {detail && <p className="pickup-status">{detail}</p>}
                </div>
                <span className="directory-status" data-active={entry.active}>
                  {entry.active
                    ? t('Active', '已启用')
                    : graduatedStudentIds.has(entry.id)
                      ? t('Graduated', '已毕业')
                      : t('Inactive', '已停用')}
                </span>
                <div className="board-links">
                  <button
                    className="secondary-button"
                    type="button"
                    aria-label={t(`Edit ${name}`, `编辑 ${name}`)}
                    onClick={() => {
                      setNotice(null);
                      setEditor(entry);
                    }}
                  >
                    {t('Edit', '编辑')}
                  </button>
                  {entry.role === 'student' && entry.active && (
                    <AttendanceConfirmationAction
                      className="secondary-button"
                      label={t(`Graduate ${name}`, `为 ${name} 办理毕业`)}
                      question={t(`Graduate ${name}?`, `确认 ${name} 毕业？`)}
                      instruction={t(
                        'Attendance and guardian links are kept.',
                        '保留出勤及家长关联。',
                      )}
                      confirmLabel={t('Confirm graduation', '确认毕业')}
                      onConfirm={() => onStatusChange(entry.id, false, true)}
                    >
                      {t('Graduate', '毕业')}
                    </AttendanceConfirmationAction>
                  )}
                  <button
                    className="secondary-button"
                    type="button"
                    aria-label={`${statusAction} ${name}`}
                    onClick={() => {
                      onStatusChange(entry.id, !entry.active);
                      setNotice({
                        name,
                        action: entry.active ? 'deactivated' : 'reactivated',
                      });
                    }}
                  >
                    {statusAction}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="pickup-status">
          {t('No matching demo records.', '没有符合条件的演示记录。')}
        </p>
      )}
    </section>
  );
}
