import { collection, doc, onSnapshot, Timestamp } from 'firebase/firestore';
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
import { schoolDayAt } from '../pickup/schoolPickupTime';
import { AttendanceConfirmationAction } from '../attendance/AttendanceConfirmationAction';
import {
  deleteExpiredGraduate,
  graduateRetentionExpired,
} from './graduateRetention';
import {
  createStudent,
  renameStudent,
  setStudentActive,
} from './studentRoster';
import { AdminManual } from './AdminManual';
import { AdminNavigation } from './AdminNavigation';
import { AdminPasswordChange } from './AdminPasswordChange';
import { StudentAddedTime, StudentTenure } from './StudentAddedTime';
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
    | 'manual'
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
      <div className="panel admin-account-bar">
        <p className="pickup-status">
          {t('Signed in', '已登录')}：{email}
        </p>
        <AdminPasswordChange />
      </div>
      <AdminNavigation
        active={view}
        onChange={setView}
        items={[
          { id: 'attendance', label: t('Attendance', '出勤') },
          { id: 'pickup', label: t('Pickup', '接领队列') },
          { id: 'teachers', label: t('Teachers', '教师名单') },
          { id: 'students', label: t('Students', '学生名册') },
          { id: 'pending', label: t('Pending parents', '待关联家长') },
          { id: 'linked', label: t('Linked parents', '已关联家长') },
          { id: 'settings', label: t('School settings', '园所设置') },
          { id: 'reports', label: t('Reports', '出勤报表') },
          { id: 'activity', label: t('Activity log', '操作记录') },
          { id: 'access', label: t('Role access', '各端入口') },
          { id: 'manual', label: t('Guide', '使用手册') },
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
          viewerUid={reviewerUid}
        />
      )}
      <div hidden={view !== 'students'}>
        <StudentRoster students={students} reviewerUid={reviewerUid} />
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
              await saveSchoolPickupLocation(school, reviewerUid, location);
              setPickupLocation((current) =>
                current === pickupLocation ? location : current,
              );
            }}
            onDelete={async (location) => {
              await deleteSchoolPickupLocation(school, reviewerUid, location);
              setPickupLocation((current) =>
                current === pickupLocation ? { address: '' } : current,
              );
            }}
            serverBacked
          />
        )}
        {view === 'settings' && <OpeningTimePanel reviewerUid={reviewerUid} />}
      </div>
      {view === 'manual' && <AdminManual />}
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

function OpeningTimePanel({ reviewerUid }: { reviewerUid: string }) {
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
      onSave={async (value) => {
        await saveOpeningTime(school, reviewerUid, value);
        setTime((current) => (current === time ? value : current));
      }}
      serverBacked
    />
  );
}

type StudentView = 'current' | 'inactive' | 'graduated';
const rosterTimeKeys = ['createdAt', 'deactivatedAt', 'graduatedAt'] as const;
// Midday Pacific time lands on the chosen calendar day whatever the DST offset.
function enrollmentDay(day: string | undefined) {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const at = new Date(`${day}T12:00:00-08:00`);
  return Number.isNaN(at.getTime()) ? undefined : at;
}
type RosterTimes = Partial<Record<(typeof rosterTimeKeys)[number], Date>> & {
  // Optional days chosen by the admin, YYYY-MM-DD.
  enrolledOn?: string;
  graduatedOn?: string;
};
// A graduation day must be a calendar day, not after today and not before
// the enrollment day when one is recorded.
function validGraduationDay(day: string, enrolledOn: string | undefined) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    day <= schoolDayAt(Date.now()) &&
    (!enrolledOn || day >= enrolledOn)
  );
}
// The graduation day the admin picked, or else when graduation was recorded.
function graduationDate(times: RosterTimes | undefined) {
  return enrollmentDay(times?.graduatedOn) ?? times?.graduatedAt;
}

function StudentRoster({
  students,
  reviewerUid,
}: {
  students: Student[];
  reviewerUid: string;
}) {
  const { t } = useLocale();
  const headingId = useId();
  const formId = useId();
  const [editor, setEditor] = useState<{ student: Student } | 'add' | null>(
    null,
  );
  const [status, setStatus] = useState<
    'saving' | 'empty-name' | 'failed' | 'saved' | 'renamed'
  >();
  const [studentView, setStudentView] = useState<StudentView>('current');
  const [confirming, setConfirming] = useState<{
    student: Student;
    graduated: boolean;
  }>();
  const [graduationDay, setGraduationDay] = useState('');
  const [addedTimes, setAddedTimes] = useState<
    Map<string, RosterTimes> | 'denied'
  >();
  const [activeStatus, setActiveStatus] = useState<
    | { kind: 'saving' | 'failed'; student: Student }
    | { kind: 'deactivated' | 'restored' | 'graduated'; student: Student }
  >();
  const saving = status === 'saving' || activeStatus?.kind === 'saving';
  const editing = editor && editor !== 'add' ? editor.student : undefined;
  // Inactive and graduated students keep their recorded names: close the
  // editor if the student stops being active while it is open.
  const editingLocked =
    editing !== undefined &&
    students.find(({ id }) => id === editing.id)?.active !== true;

  useEffect(
    () =>
      onSnapshot(
        collection(school, 'studentRosterMetadata'),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites) return;
          if (snapshot.metadata.fromCache) {
            setAddedTimes(undefined);
            return;
          }
          const times = new Map<string, RosterTimes>();
          for (const record of snapshot.docs) {
            const data = record.data();
            const entry: RosterTimes = {};
            for (const key of rosterTimeKeys) {
              const value: unknown = data[key];
              if (value === undefined) continue;
              if (!(value instanceof Timestamp)) {
                setAddedTimes('denied');
                return;
              }
              entry[key] = value.toDate();
            }
            if (typeof data.enrolledOn === 'string')
              entry.enrolledOn = data.enrolledOn;
            if (typeof data.graduatedOn === 'string')
              entry.graduatedOn = data.graduatedOn;
            times.set(record.id, entry);
          }
          setAddedTimes(times);
        },
        () => setAddedTimes('denied'),
      ),
    [],
  );

  function openEditor(next: typeof editor) {
    setEditor(next);
    setStatus(undefined);
    setConfirming(undefined);
    setActiveStatus(undefined);
  }

  function confirmActive(student: Student, graduated: boolean) {
    setEditor(null);
    setStatus(undefined);
    setActiveStatus(undefined);
    setGraduationDay(schoolDayAt(Date.now()));
    setConfirming(
      confirming?.student.id === student.id &&
        confirming.graduated === graduated
        ? undefined
        : { student, graduated },
    );
  }

  // Inactive students count as graduated only when their roster metadata says
  // so; until that loads they stay in the inactive group.
  const isGraduated = (student: Student) =>
    !student.active &&
    addedTimes instanceof Map &&
    addedTimes.get(student.id)?.graduatedAt !== undefined;
  // Graduates past the 10-year retention period wait for deletion and are
  // no longer listed by year.
  const isExpiredGraduate = (student: Student) => {
    const times =
      addedTimes instanceof Map ? addedTimes.get(student.id) : undefined;
    return (
      isGraduated(student) &&
      graduateRetentionExpired(
        times?.graduatedOn ??
          (times?.graduatedAt && schoolDayAt(times.graduatedAt.getTime())),
      )
    );
  };
  const expiredGraduates = students.filter(isExpiredGraduate);
  const [retentionStatus, setRetentionStatus] = useState<
    'deleting' | 'deleted' | 'failed'
  >();

  async function deleteExpired() {
    setRetentionStatus('deleting');
    try {
      for (const student of expiredGraduates)
        await deleteExpiredGraduate(school, reviewerUid, student.id);
      setRetentionStatus('deleted');
    } catch {
      setRetentionStatus('failed');
    }
  }
  const studentGroups: {
    key: StudentView;
    title: string;
    students: Student[];
  }[] = [
    {
      key: 'current',
      title: t('Current students', '当前学员'),
      students: students.filter(({ active }) => active),
    },
    {
      key: 'inactive',
      title: t('Inactive students', '停用学员'),
      students: students.filter(
        (student) => !student.active && !isGraduated(student),
      ),
    },
    {
      key: 'graduated',
      title: t('Graduated students', '毕业学员'),
      students: students.filter(
        (student) => isGraduated(student) && !isExpiredGraduate(student),
      ),
    },
  ];

  // Graduates are grouped by their Pacific graduation year, newest first;
  // other lists stay as one section.
  function rosterSections(group: (typeof studentGroups)[number]) {
    if (group.key !== 'graduated' || !(addedTimes instanceof Map))
      return [{ key: 'all', title: '', students: group.students }];
    const yearOf = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
    });
    const at = (student: Student) =>
      graduationDate(addedTimes.get(student.id))?.getTime() ?? 0;
    const byYear = new Map<string, Student[]>();
    for (const student of [...group.students].sort((a, b) => at(b) - at(a))) {
      const year = yearOf.format(at(student));
      byYear.set(year, [...(byYear.get(year) ?? []), student]);
    }
    return [...byYear].map(([year, list]) => ({
      key: year,
      title: t(`Class of ${year}`, `${year}年毕业`),
      students: list,
    }));
  }

  async function changeActive(student: Student, graduated: boolean) {
    const active = !student.active;
    setActiveStatus({ kind: 'saving', student });
    try {
      await setStudentActive(
        school,
        reviewerUid,
        student.id,
        active,
        graduated,
        graduated ? graduationDay : '',
      );
      setConfirming(undefined);
      setActiveStatus({
        kind: active ? 'restored' : graduated ? 'graduated' : 'deactivated',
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
        {/* New students join the current list only. */}
        {studentView === 'current' && (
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
        )}
      </div>
      {editor && !editingLocked && (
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
                  reviewerUid,
                  editing.id,
                  displayName,
                  preferredName,
                );
                setEditor(null);
                setStatus('renamed');
              } else {
                await createStudent(
                  school,
                  reviewerUid,
                  displayName,
                  preferredName,
                  String(fields.get('enrolledOn') ?? ''),
                );
                form.reset();
                setStatus('saved');
              }
            } catch {
              setStatus('failed');
            }
          }}
        >
          <p className="pickup-status" id={`${formId}-names`}>
            {t(
              'The English name is the official name. The preferred name is the display name shown on the TV and pages; leave it blank to show the English name.',
              '英文名为正式姓名；Preferred Name 为显示名，会显示在电视屏幕和各页面上。不填写时显示英文名。',
            )}
          </p>
          <label className="family-field">
            {t('English name (official name)', '英文名（正式姓名）')}
            <input
              name="displayName"
              defaultValue={editing?.englishName ?? editing?.name}
              autoFocus
              maxLength={100}
              required
              disabled={saving}
              aria-describedby={`${formId}-names`}
            />
          </label>
          <label className="family-field">
            {t(
              'Preferred name (display name, optional)',
              'Preferred Name（显示名，选填）',
            )}
            <input
              name="preferredName"
              defaultValue={editing?.preferredName ?? ''}
              maxLength={100}
              disabled={saving}
              aria-describedby={`${formId}-names`}
            />
          </label>
          {!editing && (
            <label className="family-field">
              {t(
                'Enrollment date (optional, day only)',
                '入园日期（选填，只记录日期）',
              )}
              <input
                name="enrolledOn"
                type="date"
                max={schoolDayAt(Date.now())}
                disabled={saving}
              />
            </label>
          )}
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
            `${activeStatus.student.name} is inactive for now. Guardian links are kept; restore the child when they return.`,
            `${activeStatus.student.name} 已停用（暂时不来园），家长关联保留，回来后可恢复。`,
          )}
        </p>
      )}
      {activeStatus?.kind === 'graduated' && (
        <p role="status">
          {t(
            `${activeStatus.student.name} graduated. Attendance and guardian links are kept.`,
            `${activeStatus.student.name} 已毕业，出勤及家长关联保留。`,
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
      {addedTimes === 'denied' && (
        <p role="alert">
          {t(
            'Could not read student dates.',
            '无法读取学员的入园、停用或毕业日期。',
          )}
        </p>
      )}
      {students.length === 0 ? (
        <p className="pickup-status">
          {t('No students yet.', '学生名册为空。')}
        </p>
      ) : (
        <>
          <div
            className="attendance-filters student-roster-filters"
            role="group"
            aria-label={t('Filter students', '筛选学生')}
          >
            {studentGroups.map((group) => (
              <button
                key={group.key}
                type="button"
                data-roster={group.key}
                aria-pressed={studentView === group.key}
                aria-controls={`${headingId}-list`}
                onClick={() => {
                  setStudentView(group.key);
                  setConfirming(undefined);
                  // Close any open add or rename form when changing lists.
                  if (group.key !== 'current') setEditor(null);
                }}
              >
                {group.title} <strong>{group.students.length}</strong>
              </button>
            ))}
          </div>
          {studentGroups
            .filter((group) => group.key === studentView)
            .map((group) => (
              <section
                key={group.key}
                id={`${headingId}-list`}
                className="student-roster-group"
                aria-labelledby={`${headingId}-${group.key}`}
              >
                <h3 id={`${headingId}-${group.key}`}>{group.title}</h3>
                {group.key === 'inactive' && (
                  <p className="pickup-status">
                    {t(
                      'Children away for a while, such as a summer break or a trip back home. Restore them when they return.',
                      '暂时不来园的学员，例如暑期休假、回国等，回来后可恢复。',
                    )}
                  </p>
                )}
                {group.key === 'graduated' && (
                  <p className="pickup-status">
                    {t(
                      'Graduated children are kept for records and cannot be restored. A record is kept for 10 years after the graduation day, then deleted.',
                      '毕业学员仅保留记录，不能恢复。毕业日起保留 10 年，到期后删除。',
                    )}
                  </p>
                )}
                {group.key === 'graduated' && expiredGraduates.length > 0 && (
                  <div className="student-retention-expired" role="alert">
                    <p>
                      {t(
                        `${expiredGraduates.length} graduate record(s) passed the 10-year retention period: ${expiredGraduates.map(({ name }) => name).join(', ')}.`,
                        `${expiredGraduates.length} 名毕业学员已满 10 年保留期：${expiredGraduates.map(({ name }) => name).join('、')}。`,
                      )}
                    </p>
                    <AttendanceConfirmationAction
                      className="secondary-button"
                      label={t(
                        'Delete expired graduate records',
                        '删除到期毕业学员',
                      )}
                      question={t(
                        'Delete these graduate records?',
                        '删除这些毕业学员记录？',
                      )}
                      instruction={t(
                        `Deleting removes the student, roster dates and guardian links for: ${expiredGraduates.map(({ name }) => name).join(', ')}. This cannot be undone. The activity log records each deletion.`,
                        `将删除以下学员的学生记录、名册日期和家长关联：${expiredGraduates.map(({ name }) => name).join('、')}。删除后无法恢复，操作记录会记下每次删除。`,
                      )}
                      confirmLabel={t('Delete', '删除')}
                      disabled={retentionStatus === 'deleting'}
                      onConfirm={() => void deleteExpired()}
                    >
                      {t('Delete expired graduate records', '删除到期毕业学员')}
                    </AttendanceConfirmationAction>
                  </div>
                )}
                {group.key === 'graduated' && retentionStatus && (
                  <p
                    className="pickup-status"
                    role={retentionStatus === 'failed' ? 'alert' : 'status'}
                  >
                    {retentionStatus === 'deleting'
                      ? t('Deleting…', '正在删除…')
                      : retentionStatus === 'deleted'
                        ? t(
                            'Expired graduate records deleted.',
                            '已删除到期的毕业学员记录。',
                          )
                        : t(
                            'Deletion did not complete. Refresh and try again.',
                            '删除未完成，请刷新后重试。',
                          )}
                  </p>
                )}
                {group.students.length === 0 ? (
                  <p className="pickup-status">{t('None', '暂无')}</p>
                ) : (
                  <>
                    {rosterSections(group).map((section) => (
                      <div key={section.key} className="student-roster-year">
                        {section.title && (
                          <h4>
                            {section.title}{' '}
                            <span>{section.students.length}</span>
                          </h4>
                        )}
                        <ul className="profile-children student-roster-list">
                          {section.students.map((student) => (
                            <li key={student.id} className="student-roster-row">
                              <div className="student-roster-name">
                                <strong>{student.name}</strong>
                                {(() => {
                                  const times =
                                    addedTimes instanceof Map
                                      ? addedTimes.get(student.id)
                                      : undefined;
                                  const until =
                                    group.key === 'current'
                                      ? new Date()
                                      : group.key === 'graduated'
                                        ? graduationDate(times)
                                        : undefined;
                                  const enrolled = enrollmentDay(
                                    times?.enrolledOn,
                                  );
                                  // 学龄 counts from the enrollment day only; the
                                  // roster's added time is when the record was made.
                                  return (
                                    <>
                                      {enrolled && until && (
                                        <StudentTenure
                                          from={enrolled}
                                          until={until}
                                          badge={group.key === 'current'}
                                        />
                                      )}
                                      {enrolled && (
                                        <StudentAddedTime
                                          kind="enrolled"
                                          addedAt={enrolled}
                                        />
                                      )}
                                    </>
                                  );
                                })()}
                                {/* The added time stays on record (createdAt) but
                                    is not shown; rows show enrollment, deactivation
                                    and graduation instead. */}
                                {addedTimes instanceof Map &&
                                  group.key !== 'current' && (
                                    <StudentAddedTime
                                      kind={group.key}
                                      addedAt={
                                        (group.key === 'graduated'
                                          ? graduationDate(
                                              addedTimes.get(student.id),
                                            )
                                          : addedTimes.get(student.id)
                                              ?.deactivatedAt) ?? null
                                      }
                                    />
                                  )}
                              </div>
                              <div className="student-roster-actions">
                                {student.active && (
                                  <button
                                    className="secondary-button"
                                    type="button"
                                    disabled={saving}
                                    aria-expanded={editing?.id === student.id}
                                    aria-controls={
                                      editing?.id === student.id
                                        ? formId
                                        : undefined
                                    }
                                    aria-label={t(
                                      `Edit name for ${student.name}`,
                                      `编辑 ${student.name} 的姓名`,
                                    )}
                                    onClick={() => openEditor({ student })}
                                  >
                                    {t('Edit name', '编辑姓名')}
                                  </button>
                                )}
                                {/* Graduation is final: no restore. */}
                                {group.key !== 'graduated' && (
                                  <button
                                    className="secondary-button"
                                    type="button"
                                    disabled={saving}
                                    aria-expanded={
                                      confirming?.student.id === student.id &&
                                      !confirming.graduated
                                    }
                                    aria-label={
                                      student.active
                                        ? t(
                                            `Deactivate ${student.name}`,
                                            `停用 ${student.name}`,
                                          )
                                        : t(
                                            `Restore ${student.name}`,
                                            `恢复 ${student.name}`,
                                          )
                                    }
                                    onClick={() =>
                                      confirmActive(student, false)
                                    }
                                  >
                                    {student.active
                                      ? t('Deactivate', '停用')
                                      : t('Restore', '恢复')}
                                  </button>
                                )}
                                {student.active && (
                                  <button
                                    className="secondary-button"
                                    type="button"
                                    disabled={saving}
                                    aria-expanded={
                                      confirming?.student.id === student.id &&
                                      confirming.graduated
                                    }
                                    aria-label={t(
                                      `Graduate ${student.name}`,
                                      `为 ${student.name} 办理毕业`,
                                    )}
                                    onClick={() => confirmActive(student, true)}
                                  >
                                    {t('Graduate', '毕业')}
                                  </button>
                                )}
                              </div>
                              {confirming?.student.id === student.id && (
                                <div
                                  className="student-active-confirm"
                                  data-kind={
                                    confirming.graduated
                                      ? 'graduate'
                                      : confirming.student.active
                                        ? 'deactivate'
                                        : 'restore'
                                  }
                                  role="group"
                                  aria-labelledby={`${headingId}-${student.id}-confirm`}
                                >
                                  <p
                                    className="student-confirm-title"
                                    id={`${headingId}-${student.id}-confirm`}
                                  >
                                    {confirming.graduated
                                      ? t(
                                          `Graduate ${student.name}?`,
                                          `确认 ${student.name} 毕业？`,
                                        )
                                      : confirming.student.active
                                        ? t(
                                            `Deactivate ${student.name}?`,
                                            `停用 ${student.name}？`,
                                          )
                                        : t(
                                            `Restore ${student.name}?`,
                                            `恢复 ${student.name}？`,
                                          )}
                                  </p>
                                  <ul className="student-confirm-points">
                                    {(confirming.graduated
                                      ? [
                                          t(
                                            'Graduation cannot be undone. For a temporary absence, use Deactivate.',
                                            '毕业后不能恢复；暂时不来园请改用“停用”。',
                                          ),
                                          t(
                                            'Check-ins and parent arrivals stop; the TV hides the child.',
                                            '不再签到或登记到达，显示屏不再显示。',
                                          ),
                                          t(
                                            'Attendance and guardian links are kept. A child here today can still be clocked out.',
                                            '保留出勤和家长关联；今天在园的仍可签退。',
                                          ),
                                        ]
                                      : confirming.student.active
                                        ? [
                                            t(
                                              'For a temporary absence, such as a summer break or a trip back home.',
                                              '适用于暂时不来园，如暑期休假、回国等。',
                                            ),
                                            t(
                                              'Check-ins and parent arrivals stop; the TV hides the child.',
                                              '停用期间不能签到或登记到达，显示屏不显示。',
                                            ),
                                            t(
                                              'Guardian links and attendance are kept. Restore any time.',
                                              '保留家长关联和出勤，回来后可随时恢复。',
                                            ),
                                          ]
                                        : [
                                            t(
                                              'Linked parents can use pickup again.',
                                              '已关联的家长可重新使用接领功能。',
                                            ),
                                          ]
                                    ).map((point) => (
                                      <li key={point}>{point}</li>
                                    ))}
                                  </ul>
                                  {confirming.graduated && (
                                    <label className="family-field">
                                      {t('Graduation date', '毕业日期')}
                                      <input
                                        type="date"
                                        required
                                        autoFocus
                                        value={graduationDay}
                                        min={
                                          addedTimes instanceof Map
                                            ? addedTimes.get(student.id)
                                                ?.enrolledOn
                                            : undefined
                                        }
                                        max={schoolDayAt(Date.now())}
                                        disabled={saving}
                                        onChange={(event) =>
                                          setGraduationDay(
                                            event.currentTarget.value,
                                          )
                                        }
                                      />
                                    </label>
                                  )}
                                  <div className="confirm-actions">
                                    <button
                                      className="primary-button"
                                      type="button"
                                      disabled={
                                        saving ||
                                        (confirming.graduated &&
                                          !validGraduationDay(
                                            graduationDay,
                                            addedTimes instanceof Map
                                              ? addedTimes.get(student.id)
                                                  ?.enrolledOn
                                              : undefined,
                                          ))
                                      }
                                      onClick={() =>
                                        void changeActive(
                                          confirming.student,
                                          confirming.graduated,
                                        )
                                      }
                                    >
                                      {activeStatus?.kind === 'saving'
                                        ? t('Saving…', '正在保存…')
                                        : confirming.graduated
                                          ? t('Graduate', '确认毕业')
                                          : confirming.student.active
                                            ? t('Deactivate', '确认停用')
                                            : t('Restore', '确认恢复')}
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
                      </div>
                    ))}
                  </>
                )}
              </section>
            ))}
        </>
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
              <div className="confirm-actions">
                <button
                  className="primary-button"
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void updateLinks(
                      () =>
                        changeParentStudent(
                          school,
                          reviewerUid,
                          uid,
                          edit.student.id,
                        ),
                      'removed',
                    )
                  }
                >
                  {saving
                    ? t('Saving…', '正在保存…')
                    : t('Confirm unlink', '确认解除')}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={saving}
                  onClick={() => openEdit()}
                >
                  {t('Cancel', '取消')}
                </button>
              </div>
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
                          reviewerUid,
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
          {edit && edit.kind !== 'remove' && (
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
