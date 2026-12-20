import { collection, doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useId, useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  emulatorBrowser,
  localSchoolId,
} from '../../config/firebaseEmulatorBrowser';
import { EmulatorAttendance } from '../attendance/EmulatorAttendance';
import { AttendanceActivity } from '../attendance/AttendanceActivity';
import { EmulatorAttendanceReports } from '../attendance/EmulatorAttendanceReports';
import { watchAttendanceActivity } from '../attendance/firebaseAttendanceActivity';
import { useSchoolDay } from '../attendance/useSchoolDay';
import {
  useStudentRoster,
  type SchoolStudent as Student,
} from '../attendance/useStudentRoster';
import EmulatorAccountAccess from '../pickup/EmulatorAccountAccess';
import {
  changeParentStudent,
  linkParentStudent,
} from '../pickup/parentAccountData';
import {
  updateParentPhone,
  watchParentContact,
  type ParentContact,
} from '../pickup/parentContact';
import { formatUsPhoneForDisplay, PhoneInput } from '../pickup/PhoneInput';
import type { PickupLocation } from '../pickup/pickupLocation';
import {
  createStudent,
  renameStudent,
  setStudentActive,
} from './studentRoster';
import { AdminNavigation } from './AdminNavigation';
import { AdminPasswordChange } from './AdminPasswordChange';
import { RoleAccess } from './RoleAccess';
import { SchoolSettings } from './SchoolSettings';
import { TeacherRoster } from './TeacherRoster';
import { OpeningTimeSettings } from './OpeningTimeSettings';
import type { SchoolHours } from './openingTime';
import {
  deleteSchoolPickupLocation,
  saveSchoolPickupLocation,
  watchSchoolPickupLocation,
} from './schoolAddress';
import { saveOpeningTime, watchOpeningTime } from './schoolOpeningTime';

const db = emulatorBrowser.firestore;
const school = doc(db, 'schools', localSchoolId);
const watchActivityDay = watchAttendanceActivity.bind(null, school);
type Application = {
  uid: string;
  displayName: string;
  email: string;
  status: 'pending' | 'linked';
};

export default function EmulatorParentApprovals() {
  return (
    <EmulatorAccountAccess role="admin">
      {(uid, email) => <Approvals key={uid} reviewerUid={uid} email={email} />}
    </EmulatorAccountAccess>
  );
}

function Approvals({
  reviewerUid,
  email,
}: {
  reviewerUid: string;
  email: string;
}) {
  const { t } = useLocale();
  const today = useSchoolDay();
  const [view, setView] = useState<
    | 'pickup'
    | 'attendance'
    | 'activity'
    | 'students'
    | 'teachers'
    | 'pending'
    | 'linked'
    | 'access'
    | 'settings'
    | 'reports'
  >('pickup');
  const [pickupLocation, setPickupLocation] = useState<PickupLocation>();
  const [applications, setApplications] = useState<Application[]>();
  const students = useStudentRoster(school);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const fail = () => setFailed(true);
    const stopApplications = onSnapshot(
      collection(school, 'parentApplications'),
      { includeMetadataChanges: true },
      (snapshot) =>
        setApplications(
          snapshot.metadata.fromCache
            ? undefined
            : snapshot.docs.map((record) => {
                const { displayName, email, status } = record.data();
                return { uid: record.id, displayName, email, status };
              }),
        ),
      fail,
    );
    return stopApplications;
  }, []);

  useEffect(
    () =>
      watchSchoolPickupLocation(school, setPickupLocation, () =>
        setFailed(true),
      ),
    [],
  );

  if (failed || students === 'denied') {
    return (
      <p role="alert">
        {t(
          'Could not open the dashboard. Sign in with an active administrator account for this school.',
          '无法打开管理界面，请使用本园有效的管理员账号登录。',
        )}
      </p>
    );
  }
  if (!applications || !students) {
    return (
      <p role="status">
        {t('Loading parent applications…', '正在读取家长申请…')}
      </p>
    );
  }

  const sorted = (status: Application['status']) =>
    applications
      .filter((application) => application.status === status)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const pending = sorted('pending');
  const linked = sorted('linked');

  return (
    <>
      <p className="pickup-status">
        {t('Signed in', '已登录')}：{email}
      </p>
      <AdminPasswordChange />
      <AdminNavigation
        active={view}
        onChange={setView}
        items={[
          { id: 'pickup', label: t('Pickup', '接领队列') },
          { id: 'attendance', label: t('Attendance', '考勤') },
          { id: 'activity', label: t('Activity log', '操作记录') },
          { id: 'students', label: t('Students', '学生名册') },
          { id: 'teachers', label: t('Teachers', '教师名单') },
          { id: 'pending', label: t('Pending parents', '待关联家长') },
          { id: 'linked', label: t('Linked parents', '已关联家长') },
          { id: 'access', label: t('Role access', '各端入口') },
          { id: 'settings', label: t('School settings', '园所设置') },
          { id: 'reports', label: t('Reports', '出勤报表') },
        ]}
      />
      <div hidden={view !== 'pickup' && view !== 'attendance'}>
        <EmulatorAttendance
          school={school}
          students={students}
          role="admin"
          actorUid={reviewerUid}
          adminView={view === 'attendance' ? 'attendance' : 'pickup'}
        />
      </div>
      {view === 'activity' && (
        <AttendanceActivity
          today={today}
          students={students}
          watchDay={watchActivityDay}
        />
      )}
      <div hidden={view !== 'students'}>
        <StudentRoster students={students} />
      </div>
      {view === 'teachers' && (
        <TeacherRoster school={school} reviewerUid={reviewerUid} />
      )}
      <div hidden={view !== 'pending'}>
        <h2>{t('Parents waiting for a child link', '待关联学生的家长')}</h2>
        <p className="pickup-status">
          {t(
            'Confirm the caregiver’s identity using school records and match the application number shown on their signed-in page.',
            '请按园方登记资料核验接领人身份，并核对家长登录页面显示的申请编号。',
          )}
        </p>
        {pending.length === 0 && (
          <p>{t('No pending applications.', '暂无待关联申请。')}</p>
        )}
        {pending.map((application) => (
          <ApplicationCard
            key={application.uid}
            application={application}
            students={students}
            reviewerUid={reviewerUid}
          />
        ))}
      </div>
      <div hidden={view !== 'linked'}>
        <h2>{t('Linked parents', '已关联的家长')}</h2>
        {linked.length === 0 && (
          <p>{t('No linked applications yet.', '暂无已关联的申请。')}</p>
        )}
        {linked.map((application) => (
          <ApplicationCard
            key={application.uid}
            application={application}
            students={students}
            reviewerUid={reviewerUid}
          />
        ))}
      </div>
      <div hidden={view !== 'access'}>
        <RoleAccess initialOrigin={window.location.origin} />
        <p className="pickup-status">
          {t(
            'This emulator connects only to services on this computer; links for other devices cannot connect to these local emulators.',
            '此模拟器仅连接本机服务；其他设备无法通过这些入口连接本机模拟器。',
          )}
        </p>
      </div>
      <div hidden={view !== 'settings'}>
        {pickupLocation === undefined ? (
          <p role="status">
            {t('Loading school settings…', '正在读取园所设置…')}
          </p>
        ) : (
          <SchoolSettings
            location={pickupLocation}
            onSave={async (location) => {
              await saveSchoolPickupLocation(school, location);
              setPickupLocation((current) =>
                current === pickupLocation ? location : current,
              );
            }}
            onDelete={async (location) => {
              await deleteSchoolPickupLocation(school, location);
              setPickupLocation((current) =>
                current === pickupLocation ? { address: '' } : current,
              );
            }}
            serverBacked
          />
        )}
        {view === 'settings' && <OpeningTimePanel />}
      </div>
      {view === 'reports' && (
        <EmulatorAttendanceReports
          school={school}
          students={students}
          actorUid={reviewerUid}
        />
      )}
    </>
  );
}

function OpeningTimePanel() {
  const { t } = useLocale();
  const [time, setTime] = useState<SchoolHours>();
  const [failed, setFailed] = useState(false);

  useEffect(() => watchOpeningTime(school, setTime, () => setFailed(true)), []);

  if (failed) {
    return (
      <p role="alert">
        {t('Could not load school hours.', '无法读取开关园时间。')}
      </p>
    );
  }
  if (time === undefined) {
    return (
      <p role="status">{t('Loading school hours…', '正在读取开关园时间…')}</p>
    );
  }
  return (
    <OpeningTimeSettings
      hours={time}
      onSave={(value) => saveOpeningTime(school, value)}
      serverBacked
    />
  );
}

function StudentRoster({ students }: { students: Student[] }) {
  const { t } = useLocale();
  const headingId = useId();
  const formId = useId();
  const [editor, setEditor] = useState<{ student: Student } | 'add' | null>(
    null,
  );
  const [status, setStatus] = useState<
    'saving' | 'empty-name' | 'failed' | 'saved' | 'renamed'
  >();
  const [confirming, setConfirming] = useState<Student>();
  const [activeStatus, setActiveStatus] = useState<
    | { kind: 'saving' | 'failed'; student: Student }
    | { kind: 'deactivated' | 'restored'; student: Student }
  >();
  const saving = status === 'saving' || activeStatus?.kind === 'saving';
  const editing = editor && editor !== 'add' ? editor.student : undefined;

  function openEditor(next: typeof editor) {
    setEditor(next);
    setStatus(undefined);
    setConfirming(undefined);
    setActiveStatus(undefined);
  }

  async function changeActive(student: Student) {
    const active = !student.active;
    setActiveStatus({ kind: 'saving', student });
    try {
      await setStudentActive(school, student.id, active);
      setConfirming(undefined);
      setActiveStatus({
        kind: active ? 'restored' : 'deactivated',
        student,
      });
    } catch {
      setActiveStatus({ kind: 'failed', student });
    }
  }

  return (
    <section className="panel family-panel" aria-labelledby={headingId}>
      <div className="parent-child-heading">
        <h2 id={headingId}>{t('Student roster', '学生名册')}</h2>
        <button
          className="primary-button"
          type="button"
          aria-expanded={editor === 'add'}
          aria-controls={editor === 'add' ? formId : undefined}
          disabled={saving}
          onClick={() => openEditor(editor === 'add' ? null : 'add')}
        >
          {editor === 'add'
            ? t('Close form', '关闭表单')
            : t('Add student', '新增学生')}
        </button>
      </div>
      {editor && (
        <form
          id={formId}
          key={editing?.id ?? 'add'}
          className="family-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (saving) return;
            const form = event.currentTarget;
            const fields = new FormData(form);
            const displayName = String(fields.get('displayName') ?? '').trim();
            const preferredName = String(
              fields.get('preferredName') ?? '',
            ).trim();
            if (!displayName) {
              setStatus('empty-name');
              return;
            }
            setStatus('saving');
            try {
              if (editing) {
                await renameStudent(
                  school,
                  editing.id,
                  displayName,
                  preferredName,
                );
                setEditor(null);
                setStatus('renamed');
              } else {
                await createStudent(school, displayName, preferredName);
                form.reset();
                setStatus('saved');
              }
            } catch {
              setStatus('failed');
            }
          }}
        >
          <label className="family-field">
            {t('English name', '英文名')}
            <input
              name="displayName"
              defaultValue={editing?.englishName ?? editing?.name}
              autoFocus
              maxLength={100}
              required
              disabled={saving}
            />
          </label>
          <label className="family-field">
            {t('Preferred name (optional)', 'Preferred Name（选填）')}
            <input
              name="preferredName"
              defaultValue={editing?.preferredName ?? ''}
              maxLength={100}
              disabled={saving}
            />
          </label>
          <div className="board-links">
            <button className="primary-button" type="submit" disabled={saving}>
              {saving
                ? t('Saving…', '正在保存…')
                : editing
                  ? t('Save name', '保存姓名')
                  : t('Save student', '保存学生')}
            </button>
            {editing && (
              <button
                className="secondary-button"
                type="button"
                disabled={saving}
                onClick={() => openEditor(null)}
              >
                {t('Cancel', '取消')}
              </button>
            )}
          </div>
          {status === 'empty-name' && (
            <p role="alert">
              {t('Enter the student’s name.', '请输入学生姓名。')}
            </p>
          )}
          {status === 'failed' && (
            <p role="alert">
              {t(
                'Could not save the student. Please try again.',
                '无法保存学生，请重试。',
              )}
            </p>
          )}
          {status === 'saved' && (
            <p role="status">
              {t('Student added to the roster.', '学生已加入名册。')}
            </p>
          )}
        </form>
      )}
      {status === 'renamed' && (
        <p role="status">{t('Student name updated.', '学生姓名已更新。')}</p>
      )}
      {activeStatus?.kind === 'deactivated' && (
        <p role="status">
          {t(
            `${activeStatus.student.name} is inactive. Guardian links are kept.`,
            `${activeStatus.student.name} 已停用，家长关联保留。`,
          )}
        </p>
      )}
      {activeStatus?.kind === 'restored' && (
        <p role="status">
          {t(
            `${activeStatus.student.name} is active again.`,
            `${activeStatus.student.name} 已恢复。`,
          )}
        </p>
      )}
      {students.length === 0 ? (
        <p className="pickup-status">
          {t('No students yet.', '学生名册为空。')}
        </p>
      ) : (
        <ul className="profile-children">
          {students.map((student) => (
            <li key={student.id}>
              <div>
                <strong>{student.name}</strong>
                {!student.active && <span> · {t('Inactive', '已停用')}</span>}
              </div>
              <div className="board-links">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={saving}
                  aria-expanded={editing?.id === student.id}
                  aria-controls={
                    editing?.id === student.id ? formId : undefined
                  }
                  aria-label={t(
                    `Edit name for ${student.name}`,
                    `编辑 ${student.name} 的姓名`,
                  )}
                  onClick={() => openEditor({ student })}
                >
                  {t('Edit name', '编辑姓名')}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={saving}
                  aria-expanded={confirming?.id === student.id}
                  aria-label={
                    student.active
                      ? t(`Deactivate ${student.name}`, `停用 ${student.name}`)
                      : t(`Restore ${student.name}`, `恢复 ${student.name}`)
                  }
                  onClick={() => {
                    setEditor(null);
                    setStatus(undefined);
                    setActiveStatus(undefined);
                    setConfirming(
                      confirming?.id === student.id ? undefined : student,
                    );
                  }}
                >
                  {student.active
                    ? t('Deactivate', '停用')
                    : t('Restore', '恢复')}
                </button>
              </div>
              {confirming?.id === student.id && (
                <div className="student-active-confirm">
                  <p>
                    {student.active
                      ? t(
                          `Deactivate ${student.name}? New check-ins and parent arrivals stop, and the TV hides the child. A child already checked in today can still be handed off and clocked out. Guardian links and attendance history are kept.`,
                          `停用 ${student.name}？停用后不能再签到，家长也不能登记到达，显示屏不再显示。今天已在园的孩子仍可交接和签退。家长关联和考勤记录都会保留。`,
                        )
                      : t(
                          `Restore ${student.name}? Linked parents can use pickup again.`,
                          `恢复 ${student.name}？已关联的家长可重新使用接领功能。`,
                        )}
                  </p>
                  <div className="board-links">
                    <button
                      className="primary-button"
                      type="button"
                      disabled={saving}
                      onClick={() => void changeActive(student)}
                    >
                      {activeStatus?.kind === 'saving'
                        ? t('Saving…', '正在保存…')
                        : t('Confirm', '确认')}
                    </button>
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirming(undefined)}
                    >
                      {t('Cancel', '取消')}
                    </button>
                  </div>
                  {activeStatus?.kind === 'failed' && (
                    <p role="alert">
                      {t(
                        'Could not update the student. Please try again.',
                        '无法更新学生状态，请重试。',
                      )}
                    </p>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ApplicationCard({
  application,
  students,
  reviewerUid,
}: {
  application: Application;
  students: Student[];
  reviewerUid: string;
}) {
  const { t } = useLocale();
  const detailsId = useId();
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkedIds, setLinkedIds] = useState<string[]>();
  const [status, setStatus] = useState<
    'saving' | 'failed' | 'linked' | 'replaced' | 'removed'
  >();
  const [edit, setEdit] = useState<{
    kind: 'replace' | 'remove';
    student: { id: string; name: string };
  }>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [contact, setContact] = useState<ParentContact | null>();
  const [contactFailed, setContactFailed] = useState(false);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneStatus, setPhoneStatus] = useState<
    'saving' | 'failed' | 'saved'
  >();
  const { uid, displayName, email } = application;

  useEffect(
    () =>
      onSnapshot(
        collection(school, 'members', uid, 'studentRefs'),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          setLinkedIds(
            snapshot.metadata.fromCache
              ? undefined
              : snapshot.docs.map(({ id }) => id),
          );
        },
        () => setLoadFailed(true),
      ),
    [uid],
  );
  useEffect(
    () =>
      watchParentContact(school, uid, setContact, () => setContactFailed(true)),
    [uid],
  );

  const byId = new Map(students.map((student) => [student.id, student]));
  const linked = (linkedIds ?? []).map((id) => ({
    id,
    name: byId.get(id)?.name ?? t(`Student ${id}`, `学生 ${id}`),
  }));
  const options = students.filter(
    ({ id, active }) => active && !linkedIds?.includes(id),
  );
  const pending = application.status === 'pending';
  const replacing = edit?.kind === 'replace';
  const saving = status === 'saving';
  const formattedPhone = contact
    ? formatUsPhoneForDisplay(contact.phone)
    : undefined;

  function openEdit(next?: typeof edit) {
    setEdit(next);
    setStatus(undefined);
  }

  async function updateLinks(
    save: () => Promise<void>,
    completed: 'linked' | 'replaced' | 'removed',
  ) {
    if (saving) return;
    setStatus('saving');
    try {
      await save();
      setEdit(undefined);
      setStatus(completed);
    } catch {
      setStatus('failed');
    }
  }

  return (
    <article className="panel family-panel" aria-label={displayName}>
      <div className="parent-child-heading">
        <div>
          <h3>{displayName}</h3>
          {contact && (
            <p>
              {t('Phone', '联系电话')}: {formattedPhone ?? contact.phone}
              {formattedPhone === undefined && (
                <span role="alert">
                  {' '}
                  {t('Check phone format.', '请检查电话号码格式。')}
                </span>
              )}
            </p>
          )}
          {contact === null && (
            <p>{t('Phone not provided', '未提供联系电话')}</p>
          )}
          {contactFailed && (
            <p role="alert">
              {t('Could not load contact details.', '无法读取联系方式。')}
            </p>
          )}
          {application.status === 'linked' &&
            linkedIds &&
            linked.length > 0 && (
              <p>
                {t('Linked students', '已关联学生')}:{' '}
                {linked.map((student) => student.name).join(', ')}
              </p>
            )}
          {application.status === 'linked' && loadFailed && !linkOpen && (
            <p role="alert">
              {t('Could not load linked students.', '无法读取已关联学生。')}
            </p>
          )}
        </div>
        {application.status === 'linked' && (
          <button
            className="secondary-button"
            type="button"
            aria-expanded={linkOpen}
            aria-controls={linkOpen ? detailsId : undefined}
            disabled={saving}
            onClick={() => {
              setLinkOpen(!linkOpen);
              openEdit();
            }}
          >
            {linkOpen
              ? t('Close link form', '收起')
              : t('Link student', '关联学生')}
          </button>
        )}
      </div>
      {(application.status === 'pending' || linkOpen) && (
        <div id={detailsId} className="family-panel">
          <p>
            {t('Login email', '登录邮箱')}: {email}
          </p>
          {contact?.email && (
            <p>
              {t('Contact email', '联系邮箱')}: {contact.email}
            </p>
          )}
          {application.status === 'linked' &&
            !contactFailed &&
            contact !== undefined &&
            (editingPhone ? (
              <form
                className="family-form"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (phoneStatus === 'saving') return;
                  const phone = String(
                    new FormData(event.currentTarget).get('phone') ?? '',
                  ).trim();
                  setPhoneStatus('saving');
                  try {
                    await updateParentPhone(school, uid, phone);
                    setEditingPhone(false);
                    setPhoneStatus('saved');
                  } catch {
                    setPhoneStatus('failed');
                  }
                }}
              >
                <label className="family-field">
                  {t('Phone number (required)', '联系电话（必填）')}
                  <PhoneInput
                    required
                    defaultValue={contact?.phone}
                    disabled={phoneStatus === 'saving'}
                  />
                </label>
                <div className="board-links">
                  <button
                    className="primary-button"
                    type="submit"
                    disabled={phoneStatus === 'saving'}
                  >
                    {t('Save phone', '保存电话')}
                  </button>
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={phoneStatus === 'saving'}
                    onClick={() => {
                      setEditingPhone(false);
                      setPhoneStatus(undefined);
                    }}
                  >
                    {t('Cancel', '取消')}
                  </button>
                </div>
              </form>
            ) : (
              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  setEditingPhone(true);
                  setPhoneStatus(undefined);
                }}
              >
                {t('Edit phone', '编辑电话')}
              </button>
            ))}
          {phoneStatus === 'saved' && (
            <p role="status">{t('Phone saved.', '电话已保存。')}</p>
          )}
          {phoneStatus === 'failed' && (
            <p role="alert">{t('Could not save phone.', '无法保存电话。')}</p>
          )}
          {application.status === 'pending' && (
            <p className="application-number">
              {t('Application number', '申请编号')} <strong>{uid}</strong>
            </p>
          )}
          {!pending && linked.length > 0 && (
            <ul className="profile-children">
              {linked.map((student) => (
                <li key={student.id}>
                  <strong>{student.name}</strong>
                  <div className="board-links">
                    {options.length > 0 && (
                      <button
                        className="secondary-button"
                        type="button"
                        disabled={saving}
                        aria-label={t(
                          `Replace ${student.name}`,
                          `更换 ${student.name}`,
                        )}
                        onClick={() => openEdit({ kind: 'replace', student })}
                      >
                        {t('Replace', '更换')}
                      </button>
                    )}
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={saving}
                      aria-label={t(
                        `Unlink ${student.name}`,
                        `解除关联 ${student.name}`,
                      )}
                      onClick={() => openEdit({ kind: 'remove', student })}
                    >
                      {t('Unlink', '解除关联')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {loadFailed && (
            <p role="alert">
              {t(
                'Could not verify existing links.',
                '无法读取现有的学生关联。',
              )}
            </p>
          )}
          {!loadFailed &&
            linkedIds &&
            options.length === 0 &&
            edit?.kind !== 'remove' && (
              <p className="pickup-status">
                {t(
                  'No additional active students to link.',
                  '暂无其他可关联的在园学生。',
                )}
              </p>
            )}
          {!loadFailed && linkedIds && edit?.kind === 'remove' && (
            <div className="family-form">
              <p>
                {t(
                  `Unlink ${edit.student.name} from ${displayName}?`,
                  `确定解除 ${displayName} 与 ${edit.student.name} 的关联吗？`,
                )}
              </p>
              <button
                className="primary-button"
                type="button"
                disabled={saving}
                onClick={() =>
                  void updateLinks(
                    () => changeParentStudent(school, uid, edit.student.id),
                    'removed',
                  )
                }
              >
                {saving
                  ? t('Saving…', '正在保存…')
                  : t('Confirm unlink', '确认解除')}
              </button>
            </div>
          )}
          {!loadFailed &&
            linkedIds &&
            options.length > 0 &&
            edit?.kind !== 'remove' && (
              <form
                key={edit?.student.id ?? 'link'}
                className="family-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const fields = new FormData(form);
                  const studentId = String(fields.get('student') ?? '');
                  if (!studentId || !fields.has('confirmed') || saving) return;
                  if (replacing) {
                    void updateLinks(
                      () =>
                        changeParentStudent(
                          school,
                          uid,
                          edit.student.id,
                          studentId,
                        ),
                      'replaced',
                    );
                    return;
                  }
                  void updateLinks(async () => {
                    await linkParentStudent(
                      school,
                      uid,
                      studentId,
                      reviewerUid,
                    );
                    form.reset();
                  }, 'linked');
                }}
              >
                {replacing && (
                  <h4>
                    {t(
                      `Replace ${edit.student.name}`,
                      `更换 ${edit.student.name}`,
                    )}
                  </h4>
                )}
                <label className="family-field">
                  {replacing
                    ? t('New student', '更换为')
                    : t('Student', '学生')}
                  <select
                    name="student"
                    defaultValue=""
                    required
                    disabled={status === 'saving'}
                  >
                    <option value="">
                      {t('Choose a student', '选择学生')}
                    </option>
                    {options.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="confirmed"
                    required
                    disabled={status === 'saving'}
                  />{' '}
                  {application.status === 'pending'
                    ? t(
                        'I verified the caregiver’s identity, matched their application number, and confirmed they may pick up this student.',
                        '我已核验接领人身份、核对申请编号，并确认此人有权接领该学生。',
                      )
                    : t(
                        'I verified that this caregiver may pick up this student.',
                        '我已核验此人有权接领该学生。',
                      )}
                </label>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={status === 'saving'}
                >
                  {saving
                    ? t('Linking…', '正在关联…')
                    : replacing
                      ? t('Confirm replacement', '确认更换')
                      : pending
                        ? t('Approve and link student', '批准并关联学生')
                        : t('Link student', '关联学生')}
                </button>
              </form>
            )}
          {edit && (
            <div className="board-links">
              <button
                className="secondary-button"
                type="button"
                disabled={saving}
                onClick={() => openEdit()}
              >
                {t('Cancel', '取消')}
              </button>
            </div>
          )}
          {status === 'linked' && (
            <p role="status">{t('Student linked.', '学生已关联。')}</p>
          )}
          {status === 'replaced' && (
            <p role="status">
              {t('Student link replaced.', '已更换关联学生。')}
            </p>
          )}
          {status === 'removed' && (
            <p role="status">{t('Student unlinked.', '已解除学生关联。')}</p>
          )}
          {status === 'failed' && (
            <p role="alert">
              {t(
                'Could not update the student links. Please try again.',
                '无法更新学生关联，请重试。',
              )}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
