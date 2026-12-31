import { collection, doc, onSnapshot, Timestamp } from 'firebase/firestore';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useLocale } from '../../app/locale';
import {
  TodayClosingBadge,
  useTodayClosingInHeader,
} from '../../app/TodayClosing';
import { cloudBuild } from '../../config/firebaseEmulator';
import {
  emulatorBrowser,
  localSchoolId,
} from '../../config/firebaseEmulatorBrowser';
import { EmulatorAttendance } from '../attendance/EmulatorAttendance';
import { AdminAnnouncements } from '../board/BoardViews';
import { DropoffReminder } from '../attendance/DropoffMessageInbox';
import { AttendanceActivity } from '../attendance/AttendanceActivity';
import {
  AdminLeaveRequests,
  pendingLeaveRequestCount,
} from '../attendance/AdminLeaveRequests';
import {
  watchLeaveRequests,
  type LeaveRequest,
} from '../attendance/leaveRequests';
import { EmulatorAttendanceReports } from '../attendance/EmulatorAttendanceReports';
import { watchAttendanceActivity } from '../attendance/firebaseAttendanceActivity';
import { useAttendanceLock } from '../attendance/useAttendanceLock';
import { useSchoolDay } from '../attendance/useSchoolDay';
import {
  useStudentRoster,
  type SchoolStudent as Student,
} from '../attendance/useStudentRoster';
import EmulatorAccountAccess from '../pickup/EmulatorAccountAccess';
import {
  changeParentStudent,
  linkParentStudent,
  loadGuardianRelationships,
  updateApplicationRelationship,
  updateGuardianRelationship,
} from '../pickup/parentAccountData';
import {
  parseRelationship,
  relationshipComplete,
  relationshipLabel,
  type RelationshipChoice,
} from '../pickup/guardianRelationship';
import { RelationshipFields } from '../pickup/RelationshipFields';
import {
  updateParentContact,
  watchParentContact,
  type ParentContact,
} from '../pickup/parentContact';
import { formatUsPhoneForDisplay, PhoneInput } from '../pickup/PhoneInput';
import type { PickupLocation } from '../pickup/pickupLocation';
import { schoolDayAt } from '../pickup/schoolPickupTime';
import {
  StudentLeavePanel,
  useStudentLeaves,
} from '../attendance/StudentLeavePanel';
import { useStudentEnrollments } from '../attendance/ProgramDayPanel';
import { StudentPicker } from './StudentPicker';
import {
  defaultEnrollment,
  enrollmentOf,
  addToSavedWeekendLists,
  setStudentEnrollment,
  type StudentEnrollment,
} from '../attendance/studentPrograms';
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
import {
  AdminNavigation,
  AdminToolBack,
  AdminTools,
  type AdminTool,
} from './AdminNavigation';
import { AdminPasswordChange } from './AdminPasswordChange';
import { AdminTodoCard, usePendingCount, usePendingTitle } from './AdminTodos';
import { StudentAddedTime, StudentTenure } from './StudentAddedTime';
import { RoleAccess } from './RoleAccess';
import { SchoolSettings } from './SchoolSettings';
import { TeacherRoster } from './TeacherRoster';
import { validSchoolHours, type SchoolHours } from './openingTime';
import {
  deleteSchoolPickupLocation,
  saveSchoolPickupLocation,
  watchSchoolPickupLocation,
} from './schoolAddress';
import {
  saveOpeningTime,
  saveSchoolCalendar,
  watchOpeningTime,
} from './schoolOpeningTime';
import { emptyCalendar, type SchoolCalendar } from './schoolCalendar';
import { ClosureDaysSettings, ProgramSettings } from './SchoolCalendarSettings';
import { SchoolNameSettings } from './SchoolNameSettings';
import { saveSchoolName, watchSchoolName } from './schoolName';
import { closureWindow } from './schoolStart';
import {
  schoolTermStatus,
  termSpan,
  watchSchoolTerm,
  type SchoolTermState,
} from './schoolTerm';
import {
  type TermShortcut,
  SchoolTermDataPanel,
  SchoolTermReminder,
  SchoolTermSettings,
} from './SchoolTermSettings';

const db = emulatorBrowser.firestore;
const school = doc(db, 'schools', localSchoolId);
const watchActivityDay = watchAttendanceActivity.bind(null, school);
type Application = {
  uid: string;
  displayName: string;
  email: string;
  status: 'pending' | 'linked';
  /** As the parent stated it when applying; absent on older applications. */
  relationship?: RelationshipChoice;
  /** Children's names as the parent wrote them; the school confirms links. */
  childNames?: string;
};

export default function EmulatorParentApprovals() {
  return (
    <EmulatorAccountAccess role="admin">
      {(uid, email, _displayName, signOutButton) => (
        <AdminHome
          key={uid}
          reviewerUid={uid}
          email={email}
          signOutButton={signOutButton}
        />
      )}
    </EmulatorAccountAccess>
  );
}

type DailyView =
  | 'pickup'
  | 'attendance'
  | 'leaveRequests'
  | 'settings'
  | 'activity'
  | 'announcements'
  | 'evaluations'
  | 'students'
  | 'teachers'
  | 'pending'
  | 'linked'
  | 'reports';

/**
 * The top of the administrator's page. There is one school with one
 * administrator (owner's decision, 2026-12-25): its pages open once this
 * account is confirmed as the school's active administrator.
 */
function AdminHome({
  reviewerUid,
  email,
  signOutButton,
}: {
  reviewerUid: string;
  email: string;
  signOutButton: ReactNode;
}) {
  const { t, w } = useLocale();
  const [access, setAccess] = useState<'admin' | 'none' | 'failed'>();
  const [schoolName, setSchoolName] = useState<string | null>();
  const [tool, setTool] = useState<AdminTool>();
  useEffect(() => {
    // The one school's own membership decides: no list, no other schools.
    return onSnapshot(
      doc(school, 'members', reviewerUid),
      { includeMetadataChanges: true },
      (member) => {
        if (member.metadata.fromCache) return;
        const data = member.data();
        setAccess(
          data?.role === 'ADMIN' && data.active === true ? 'admin' : 'none',
        );
      },
      // A refused read means this account is no member of the school.
      (error: { code?: string }) =>
        setAccess(error.code === 'permission-denied' ? 'none' : 'failed'),
    );
  }, [reviewerUid]);

  const manual = tool === 'manual';
  const open = access === 'admin';
  const accessWithoutSchool = tool === 'access' && !open;

  useEffect(() => {
    if (!open) return;
    return watchSchoolName(
      school,
      (name) => {
        // Keep the last confirmed label if the connection drops.
        if (name !== undefined) setSchoolName(name);
      },
      () => setSchoolName(null),
    );
  }, [open]);

  return (
    <>
      <section className="pickup-hero admin-access-hero admin-signed-in-hero">
        <div className="account-access-heading">
          <div className="admin-title">
            <h1>{w('adminTitle')}</h1>
            {/* Keeps 管理员 in sight beside the playful title (owner, 2026-12-29). */}
            {w('adminRoleHint') && (
              <p className="admin-role-hint">{w('adminRoleHint')}</p>
            )}
          </div>
          <div className="hero-actions admin-hero-actions">
            <TodayClosingBadge />
            <AdminTools
              active={tool}
              onChange={(next) => setTool(tool === next ? undefined : next)}
              signOutButton={signOutButton}
            />
          </div>
        </div>
      </section>
      <div className="panel admin-account-bar">
        <p className="pickup-status">
          <span className="admin-account-label">
            {t('Signed in', '已登录')}
          </span>{' '}
          <span className="admin-account-email">{email}</span>
        </p>
        <AdminPasswordChange />
      </div>
      {access === undefined ? (
        <p role="status">{t('Loading the school…', '正在读取园所…')}</p>
      ) : access === 'failed' ? (
        <p role="alert">
          {t(
            'Could not load the school. Check the connection and reload.',
            '无法读取园所，请检查网络后刷新页面。',
          )}
        </p>
      ) : (
        access === 'none' && (
          <p role="alert">
            {t(
              'This account is not the school administrator.',
              '此账号不是本园管理员。',
            )}
          </p>
        )
      )}
      {tool && (
        <AdminToolBack
          tool={tool}
          schoolChosen={open}
          onBack={() => setTool(undefined)}
        />
      )}
      {manual && <AdminManual />}
      {accessWithoutSchool && (
        <section
          className="panel role-access"
          aria-labelledby="role-access-heading"
        >
          <h2 id="role-access-heading">{t('Role access', '各端入口')}</h2>
          <p className="pickup-status">
            {t(
              'Only the school administrator can open the teacher, parent and TV links and QR codes.',
              '只有本园管理员可以查看教师端、家长端和显示屏的入口与二维码。',
            )}
          </p>
        </section>
      )}
      {open && (
        <div className="admin-school-content" hidden={manual}>
          <Approvals
            reviewerUid={reviewerUid}
            schoolName={schoolName}
            tool={tool === 'manual' ? undefined : tool}
          />
        </div>
      )}
    </>
  );
}

function Approvals({
  reviewerUid,
  schoolName,
  tool,
}: {
  reviewerUid: string;
  schoolName: string | null | undefined;
  tool?: AdminTool;
}) {
  const { t, w } = useLocale();
  const today = useSchoolDay();
  const [unreadDropoffs, setUnreadDropoffs] = useState(0);
  const [unreadPickupMessages, setUnreadPickupMessages] = useState(0);
  const [selectedView, setDailyView] = useState<DailyView | 'clockOuts'>(
    'attendance',
  );
  const dailyView = selectedView === 'clockOuts' ? 'attendance' : selectedView;
  const [pickupLocation, setPickupLocation] = useState<PickupLocation>();
  const [applications, setApplications] = useState<Application[]>();
  const students = useStudentRoster(school);
  const [failed, setFailed] = useState(false);
  const [schoolHours, setSchoolHours] = useState<SchoolHours>();
  const [leaveRequests, setLeaveRequests] = useState<
    LeaveRequest[] | 'failed'
  >();
  const [schoolTerm, setSchoolTerm] = useState<SchoolTermState>();
  const [termDataOpen, setTermDataOpen] = useState(false);
  useEffect(
    () => watchOpeningTime(school, setSchoolHours, () => setFailed(true)),
    [],
  );
  useTodayClosingInHeader(failed ? undefined : schoolHours);
  useEffect(
    () => watchSchoolTerm(school, setSchoolTerm, () => setFailed(true)),
    [],
  );
  useEffect(
    () =>
      watchLeaveRequests(school, today, setLeaveRequests, () =>
        setLeaveRequests('failed'),
      ),
    [today],
  );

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
                const data = record.data();
                const { displayName, email, status } = data;
                return {
                  uid: record.id,
                  displayName,
                  email,
                  status,
                  ...('relationship' in data && {
                    relationship: parseRelationship(data),
                  }),
                  ...(typeof data.childNames === 'string' && {
                    childNames: data.childNames,
                  }),
                };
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
  // What waits for the administrator (owner, 2026-12-26): counted here so
  // every view shows it, in the card, on the view buttons and in the title.
  const teacherApplications = usePendingCount(school, 'teacherApplications');
  const teacherRecoveries = usePendingCount(school, 'teacherRecoveryRequests');
  const pendingParents =
    applications?.filter(({ status }) => status === 'pending').length ?? 0;
  const waitingLeaves = pendingLeaveRequestCount(leaveRequests);
  const totalWaiting =
    waitingLeaves +
    pendingParents +
    (teacherApplications ?? 0) +
    (teacherRecoveries ?? 0);
  // Unread messages count on the tab title and app icon too (owner, 2026-12-28).
  usePendingTitle(totalWaiting + unreadDropoffs + unreadPickupMessages);

  if (failed || students === 'denied' || schoolName === null) {
    return (
      <p role="alert">
        {t(
          'Could not open the dashboard. Sign in with an active administrator account for this school.',
          '无法打开管理界面，请使用本园有效的管理员账号登录。',
        )}
      </p>
    );
  }
  if (!applications || !students || schoolName === undefined || !schoolHours) {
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
  // A school provisioned without a name shows only School settings, which
  // then asks for the name first.
  const added = schoolName.trim().length > 0;
  const schoolSelected = added;
  const view = tool ?? (!added ? 'settings' : dailyView);
  const pending = sorted('pending');
  const linked = sorted('linked');
  const pendingLeaves = waitingLeaves;
  const teacherWaiting = (teacherApplications ?? 0) + (teacherRecoveries ?? 0);

  function changeView(next: DailyView | 'clockOuts') {
    if (next !== 'reports') setTermDataOpen(false);
    setDailyView(next);
  }

  function openTermSection(target: TermShortcut) {
    setDailyView(target);
    setTermDataOpen(target === 'reports');
    if (target === 'reports') {
      requestAnimationFrame(() => {
        const panel = document.getElementById('school-term-data');
        panel
          ?.querySelector<HTMLButtonElement>('.school-term-toggle')
          ?.focus({ preventScroll: true });
        panel?.scrollIntoView({ block: 'start' });
      });
    }
  }

  return (
    <>
      {!tool && schoolSelected && <AdminTodoCard total={totalWaiting} />}
      {!tool && schoolSelected && (
        <AdminNavigation
          active={dailyView}
          onChange={changeView}
          items={[
            // School settings comes first; the page still opens on Attendance.
            { id: 'settings', label: w('schoolSettings') },
            {
              id: 'attendance',
              label: w('attendance'),
            },
            {
              id: 'leaveRequests',
              label: w('leaveRequests'),
              badge: pendingLeaves,
            },
            {
              id: 'pickup',
              // Drop-off and pickup together, as for teachers (owner,
              // 2026-12-28).
              label: w('sendPickupTab'),
              detail: (
                <DropoffReminder
                  count={unreadDropoffs + unreadPickupMessages}
                />
              ),
            },
            {
              id: 'announcements',
              label: w('announcements'),
            },
            {
              id: 'evaluations',
              label: w('notes'),
            },
            {
              id: 'teachers',
              label: w('teachers'),
              badge: teacherWaiting,
            },
            { id: 'students', label: w('students') },
            {
              id: 'pending',
              label: w('pendingParents'),
              badge: pending.length,
            },
            { id: 'linked', label: w('linkedParents') },
            { id: 'reports', label: w('reports') },
            { id: 'activity', label: w('activityLog') },
          ]}
        />
      )}
      {!tool && schoolSelected && schoolTerm && (
        <SchoolTermReminder
          status={schoolTermStatus(schoolTerm, today)}
          onOpen={openTermSection}
        />
      )}
      {!tool &&
        view !== 'settings' &&
        schoolSelected &&
        !validSchoolHours(schoolHours) && (
          <p className="panel pickup-status admin-setup-notice" role="status">
            {t(
              'Set the regular program hours in School settings. Until then check-in has no time limit and no closing reminder is sent.',
              '请在园所设置中填写常规班开关园时间。设定前签到不受时间限制，也没有关园提醒。',
            )}
          </p>
        )}
      {schoolSelected && (
        <div
          hidden={
            view !== 'pickup' && view !== 'attendance' && view !== 'evaluations'
          }
        >
          <EmulatorAttendance
            school={school}
            students={students}
            role="admin"
            actorUid={reviewerUid}
            onUnreadDropoffs={setUnreadDropoffs}
            onUnreadPickupMessages={setUnreadPickupMessages}
            adminView={
              view === 'attendance' || view === 'evaluations' ? view : 'pickup'
            }
            reviewClockOuts={
              view === 'attendance' && selectedView === 'clockOuts'
            }
          />
        </div>
      )}
      {view === 'leaveRequests' && (
        <AdminLeaveRequests
          school={school}
          adminUid={reviewerUid}
          today={today}
          requests={leaveRequests}
          students={students}
          studentName={(id) =>
            students.find((student) => student.id === id)?.name ??
            t('Removed student', '已删除的学生')
          }
          parentName={(uid) =>
            applications.find((application) => application.uid === uid)
              ?.displayName ?? t('Parent', '家长')
          }
        />
      )}
      {view === 'announcements' && (
        <AdminAnnouncements
          school={school}
          today={today}
          actorUid={reviewerUid}
        />
      )}
      {view === 'activity' && (
        <AttendanceActivity
          today={today}
          students={students}
          watchDay={watchActivityDay}
          viewerUid={reviewerUid}
        />
      )}
      {schoolSelected && (
        <div hidden={view !== 'students'}>
          <StudentRoster students={students} reviewerUid={reviewerUid} />
        </div>
      )}
      {view === 'teachers' && (
        <TeacherRoster school={school} reviewerUid={reviewerUid} />
      )}
      {schoolSelected && (
        <div className="parent-list" hidden={view !== 'pending'}>
          <header className="parent-list-heading">
            <h2>
              {t('Parents waiting for a child link', '待关联学生的家长')}
              <span className="parent-list-count">{pending.length}</span>
            </h2>
            <p className="pickup-status">
              {t(
                'Choose Manage to verify the caregiver against school records and match the application number shown on their signed-in page. You can edit contact details and the relationship before linking.',
                '点「管理」查看申请。请按园方登记资料核验接领人身份，并核对家长登录页面显示的申请编号。关联前可修改联系方式和与孩子的关系。',
              )}
            </p>
          </header>
          {pending.length === 0 && (
            <p className="panel parent-list-empty">
              {t('No pending applications.', '暂无待关联申请。')}
            </p>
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
      )}
      {schoolSelected && (
        <div className="parent-list" hidden={view !== 'linked'}>
          <header className="parent-list-heading">
            <h2>
              {t('Linked parents', '已关联的家长')}
              <span className="parent-list-count">{linked.length}</span>
            </h2>
            <p className="pickup-status">
              {t(
                'Choose Manage to edit contact details and relationships, or to change linked students.',
                '点「管理」修改联系方式和关系，或更换关联学生。',
              )}
            </p>
          </header>
          {linked.length === 0 && (
            <p className="panel parent-list-empty">
              {t('No linked applications yet.', '暂无已关联的申请。')}
            </p>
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
      )}
      <div hidden={view !== 'access'}>
        <RoleAccess
          initialOrigin={
            import.meta.env.VITE_PREVIEW_ACCESS_ORIGIN ||
            import.meta.env.VITE_LAN_PREVIEW_ORIGIN ||
            window.location.origin
          }
        />
        {!cloudBuild && (
          <p className="pickup-status">
            {import.meta.env.VITE_LAN_PREVIEW_ORIGIN
              ? t(
                  'For parent and teacher sign-in, start the account site (npm run dev:lan:accounts) and use the same Wi-Fi. The display uses port 5175. Use synthetic accounts only.',
                  '手机与电脑需连接同一 Wi-Fi。家长和教师登录请先运行 npm run dev:lan:accounts（5176），显示屏使用 5175。仅限合成测试账号。',
                )
              : t(
                  'This emulator connects only to services on this computer; links for other devices cannot connect to these local emulators.',
                  '此模拟器仅连接本机服务；其他设备无法通过这些入口连接本机模拟器。',
                )}
          </p>
        )}
      </div>
      <div className="admin-school-settings" hidden={view !== 'settings'}>
        {view === 'settings' && (
          <SchoolNamePanel reviewerUid={reviewerUid} name={schoolName} />
        )}
        {view === 'settings' && added && schoolTerm && (
          <SchoolTermSettings
            onOpenData={() => openTermSection('reports')}
            school={school}
            uid={reviewerUid}
            today={today}
            state={schoolTerm}
          />
        )}
        {!added ? null : pickupLocation === undefined ? (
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
        {view === 'settings' && added && (
          <OpeningTimePanel reviewerUid={reviewerUid} students={students} />
        )}
      </div>
      {view === 'reports' && (
        <EmulatorAttendanceReports
          onReviewClockOuts={() => changeView('clockOuts')}
          school={school}
          students={students}
          actorUid={reviewerUid}
        />
      )}
      {/* The term's export and clearing sit at the bottom of Reports (owner,
          2026-12-26); the reminder scrolls here. */}
      {view === 'reports' && added && schoolTerm && (
        <SchoolTermDataPanel
          school={school}
          uid={reviewerUid}
          today={today}
          state={schoolTerm}
          schoolName={schoolName}
          students={students}
          expanded={termDataOpen}
          onToggle={() => setTermDataOpen((open) => !open)}
        />
      )}
    </>
  );
}

function OpeningTimePanel({
  reviewerUid,
  students,
}: {
  reviewerUid: string;
  students: Student[];
}) {
  const { t } = useLocale();
  const today = useSchoolDay();
  const dayLock = useAttendanceLock(school, today);
  const [time, setTime] = useState<SchoolHours>();
  const [failed, setFailed] = useState(false);
  const enrollments = useStudentEnrollments(school);
  // Current students in weekend programs and in holiday programs only. A
  // program can be removed only when none are left; inactive and graduated
  // students do not count. Unknown until enrollments load.
  const studentCounts =
    enrollments !== undefined && enrollments !== 'failed'
      ? students
          .filter(({ active }) => active)
          .reduce(
            (counts, student) => {
              const { regular, weekend } = enrollmentOf(
                enrollments,
                student.id,
              );
              if (weekend) counts.weekend += 1;
              if (!regular && !weekend) counts.holiday += 1;
              return counts;
            },
            { weekend: 0, holiday: 0 },
          )
      : enrollments;

  const [term, setTerm] = useState<SchoolTermState>();
  useEffect(() => watchOpeningTime(school, setTime, () => setFailed(true)), []);
  useEffect(() => watchSchoolTerm(school, setTerm, () => setFailed(true)), []);

  if (failed) {
    return (
      <p role="alert">
        {t('Could not load school hours.', '无法读取开关园时间。')}
      </p>
    );
  }
  if (time === undefined || term === undefined) {
    return (
      <p role="status">{t('Loading school hours…', '正在读取开关园时间…')}</p>
    );
  }
  const calendar = time.calendar ?? emptyCalendar;
  // Closure days and the weekend program follow the term; both wait for it.
  const span = termSpan(term);
  // A saved day keeps today's closure and every program until it is undone;
  // the server refuses these too (owner, 2026-12-29).
  const keepsToday = (next: SchoolCalendar) =>
    dayLock !== 'locked' ||
    (next.closures[today] === calendar.closures[today] &&
      JSON.stringify(next.holidayPrograms) ===
        JSON.stringify(calendar.holidayPrograms));
  const saveCalendar = async (
    next: SchoolCalendar,
    section: 'closures' | 'programs',
  ) => {
    if (!keepsToday(next)) throw new Error('Today’s attendance is saved.');
    await saveSchoolCalendar(school, reviewerUid, next, section);
  };
  return (
    <>
      {dayLock === 'locked' && (
        <p className="pickup-status" role="status">
          {t(
            'Today’s attendance is saved. Today’s closure day, the class programs and the term can change tomorrow; other closure days save as usual. To change them today, undo the save in Attendance reports first.',
            '今日出勤已保存：今天的闭园设置、班型安排和周期要等明天再改，其他日期的闭园日照常保存。如需今天修改，请先在「出勤报表」撤销归档。',
          )}
        </p>
      )}
      <ProgramSettings
        calendar={calendar}
        regularHours={time}
        today={today}
        term={span}
        onSave={(next: SchoolCalendar) => saveCalendar(next, 'programs')}
        onSaveRegular={(value) => saveOpeningTime(school, reviewerUid, value)}
        studentCounts={studentCounts}
      />
      {span ? (
        <ClosureDaysSettings
          calendar={calendar}
          regularHours={time}
          today={today}
          {...closureWindow(
            today,
            span,
            term.startDay,
            term.resetCompletedBefore,
          )}
          onSave={(next: SchoolCalendar) => saveCalendar(next, 'closures')}
        />
      ) : (
        <section
          className="panel school-settings school-calendar"
          aria-labelledby="closure-days-heading"
        >
          <h2 id="closure-days-heading">
            {t('Closure days', '假期（闭园日）')}
          </h2>
          <p className="pickup-status">
            {t(
              'Set the opening day and the end day under New term first. The closure days then cover that term.',
              '请先在「新学期开园」中设置开园日和结束日，假期按这个周期设置。',
            )}
          </p>
        </section>
      )}
    </>
  );
}

function SchoolNamePanel({
  reviewerUid,
  name,
}: {
  reviewerUid: string;
  name: string;
}) {
  return (
    <SchoolNameSettings
      name={name}
      onSave={(value) => saveSchoolName(school, reviewerUid, value)}
    />
  );
}

type StudentView = 'current' | 'inactive' | 'graduated';
type RosterAction =
  '' | 'rename' | 'leave' | 'program' | 'deactivate' | 'graduate' | 'restore';
type ClassFilter = 'regular' | 'weekend';

const enrollmentChoices = ['regular', 'weekend'] as const;

/** Exactly one program: regular or weekend (the rules refuse both). */
function EnrollmentFields({
  value,
  disabled,
  onChange,
}: {
  value: StudentEnrollment | undefined;
  disabled: boolean;
  onChange: (next: StudentEnrollment) => void;
}) {
  const { t } = useLocale();
  const name = useId();
  const labels = {
    regular: t('Regular program', '常规班'),
    weekend: t('Weekend program', '周末班'),
  };
  // Older records with both or neither show no choice until one is picked.
  const current =
    value && value.regular !== value.weekend
      ? value.regular
        ? 'regular'
        : 'weekend'
      : undefined;
  return (
    <fieldset className="student-enrollment">
      <legend>{t('Program (required)', '报读班型（必选）')}</legend>
      {enrollmentChoices.map((choice) => (
        <label key={choice} className="student-enrollment-choice">
          <input
            type="radio"
            name={name}
            required
            checked={current === choice}
            disabled={disabled}
            onChange={() =>
              onChange({
                regular: choice === 'regular',
                weekend: choice === 'weekend',
              })
            }
          />
          <span>{labels[choice]}</span>
        </label>
      ))}
      <small>
        {t(
          'Choose one: a student is in the regular or the weekend program. A regular student can still join a weekend or holiday day through the day list.',
          '只能选一项：常规班或周末班。常规班学员临时上周末班或假期班，请在当天名单中添加。',
        )}
      </small>
    </fieldset>
  );
}

function EnrollmentEditor({
  student,
  current,
  onSave,
  onClose,
}: {
  student: Student;
  current: StudentEnrollment;
  onSave: (next: StudentEnrollment) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(current);
  const [status, setStatus] = useState<'saving' | 'saved' | 'failed'>();
  return (
    <div className="student-program-change" role="group">
      <p>{student.name}</p>
      <EnrollmentFields
        value={draft}
        disabled={status === 'saving'}
        onChange={(next) => {
          setDraft(next);
          setStatus(undefined);
        }}
      />
      <div className="confirm-actions">
        <button
          className="primary-button"
          type="button"
          disabled={
            status === 'saving' ||
            draft.regular === draft.weekend ||
            (draft.regular === current.regular &&
              draft.weekend === current.weekend)
          }
          onClick={async () => {
            setStatus('saving');
            try {
              await onSave(draft);
              setStatus('saved');
            } catch {
              setStatus('failed');
            }
          }}
        >
          {status === 'saving'
            ? t('Saving…', '正在保存…')
            : t('Save program', '保存班型')}
        </button>
        <button
          className="secondary-button"
          type="button"
          disabled={status === 'saving'}
          onClick={onClose}
        >
          {status === 'saved' ? t('Close', '关闭') : t('Cancel', '取消')}
        </button>
      </div>
      {status === 'saved' && (
        <p role="status">{t('Program updated.', '班型已更新。')}</p>
      )}
      {status === 'failed' && (
        <p role="alert">
          {t(
            'Could not change the program. Please try again.',
            '无法更改班型，请重试。',
          )}
        </p>
      )}
    </div>
  );
}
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
  const { t, w } = useLocale();
  const headingId = useId();
  const formId = useId();
  const [editor, setEditor] = useState<{ student: Student } | 'add' | null>(
    null,
  );
  const [status, setStatus] = useState<
    | 'saving'
    | 'empty-name'
    | 'no-program'
    | 'failed'
    | 'saved'
    | 'saved-list-failed'
    | 'renamed'
  >();
  const [studentView, setStudentView] = useState<StudentView>('current');
  const [confirming, setConfirming] = useState<{
    student: Student;
    graduated: boolean;
  }>();
  const [graduationDay, setGraduationDay] = useState('');
  // One toolbar picks an action, then the student it applies to.
  const [action, setAction] = useState<RosterAction>('');
  const [actionStudentId, setActionStudentId] = useState('');
  const [savingLeave, setSavingLeave] = useState(false);
  const [leaveSaved, setLeaveSaved] = useState(false);
  const today = useSchoolDay();
  // A saved day keeps today's expected students: no new, paused, restored
  // or graduated student and no program change until it is undone.
  const rosterLocked = useAttendanceLock(school, today) === 'locked';
  const leaves = useStudentLeaves(school);
  const programs = useStudentEnrollments(school);
  const [classFilter, setClassFilter] = useState<ClassFilter>('regular');
  // Unset until the admin picks a program for the new student.
  const [newEnrollment, setNewEnrollment] = useState<StudentEnrollment>();
  const [addedTimes, setAddedTimes] = useState<
    Map<string, RosterTimes> | 'denied'
  >();
  const [activeStatus, setActiveStatus] = useState<
    | { kind: 'saving' | 'failed'; student: Student }
    | { kind: 'deactivated' | 'restored' | 'graduated'; student: Student }
  >();
  const saving =
    savingLeave || status === 'saving' || activeStatus?.kind === 'saving';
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
    setLeaveSaved(false);
    setEditor(next);
    setStatus(undefined);
    setConfirming(undefined);
    setActiveStatus(undefined);
    setAction('');
    setActionStudentId('');
  }

  function chooseAction(next: RosterAction, studentId: string) {
    setLeaveSaved(false);
    const student = actionCandidates(next).find(({ id }) => id === studentId);
    setAction(next);
    setActionStudentId(student?.id ?? '');
    setStatus(undefined);
    setActiveStatus(undefined);
    setGraduationDay(schoolDayAt(Date.now()));
    setEditor(student && next === 'rename' ? { student } : null);
    setConfirming(
      student &&
        (next === 'deactivate' || next === 'graduate' || next === 'restore')
        ? { student, graduated: next === 'graduate' }
        : undefined,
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

  // Restore applies to inactive students; every other action to current ones.
  function actionCandidates(next: RosterAction) {
    if (!next) return [];
    return studentGroups[next === 'restore' ? 1 : 0].students;
  }
  const enrollment = (student: Student) =>
    enrollmentOf(programs instanceof Map ? programs : undefined, student.id);
  const isHolidayOnly = (student: Student) =>
    !enrollment(student).regular && !enrollment(student).weekend;
  const matchesClass = (student: Student) =>
    // Each student has one program. Older records without a weekend
    // enrollment (including the former holiday-only ones) list as regular,
    // so nobody drops out of the roster.
    classFilter === 'weekend'
      ? enrollment(student).weekend
      : !enrollment(student).weekend;
  const actionLabels: Record<Exclude<RosterAction, ''>, string> = {
    rename: t('Edit name', '编辑姓名'),
    leave: t('Leave', '请假'),
    program: t('Change program', '更改班型'),
    deactivate: t('Deactivate', '停用'),
    graduate: t('Graduate', '毕业'),
    restore: t('Restore', '恢复'),
  };
  // Shown while an action waits for its student.
  const actionHints: Record<Exclude<RosterAction, ''>, string> = {
    rename: t(
      'Choose the student whose name to edit.',
      '选择要修改姓名的学员。',
    ),
    leave: t(
      'Choose the student, then the first and last day of leave.',
      '选择学员，再选择请假的开始和结束日期。',
    ),
    program: t(
      'Choose a student, then select regular or weekend.',
      '选择学员后选择常规班或周末班。',
    ),
    deactivate: t(
      'Choose a student whose enrollment will pause, for example during a 1–2 month trip home. If the student stays enrolled, use Leave instead.',
      '选择需要暂停在读的学员，例如回国 1–2 个月，返园前需重新确认。若继续在读，请选「请假」。',
    ),
    graduate: t('Choose the student who graduates.', '选择要设为毕业的学员。'),
    restore: t(
      'Choose the inactive student to restore.',
      '选择要恢复的停用学员。',
    ),
  };
  // The row badge: on leave today, or the next leave already recorded.
  function currentLeave(student: Student) {
    if (!student.active || !(leaves instanceof Array)) return undefined;
    const next = leaves.find(
      (leave) => leave.studentId === student.id && leave.endDate >= today,
    );
    if (!next) return undefined;
    const onToday = next.startDate <= today;
    return {
      today: onToday,
      label: onToday
        ? t(`On leave until ${next.endDate}`, `请假中（至 ${next.endDate}）`)
        : t(`Leave from ${next.startDate}`, `${next.startDate} 起请假`),
    };
  }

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
      setActionStudentId('');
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
      <h2 id={headingId}>{w('students')}</h2>
      {/* Actions on students: add, rename, leave, program, status. */}
      <section
        className="student-roster-section"
        data-part="actions"
        aria-labelledby={`${headingId}-actions`}
      >
        <div className="student-roster-section-heading">
          <h3 id={`${headingId}-actions`}>
            {t('Manage students', '学员管理')}
          </h3>
          <button
            className="primary-button"
            type="button"
            aria-expanded={editor === 'add'}
            aria-controls={editor === 'add' ? formId : undefined}
            disabled={saving || (rosterLocked && editor !== 'add')}
            onClick={() => openEditor(editor === 'add' ? null : 'add')}
          >
            {editor === 'add'
              ? t('Close form', '关闭表单')
              : t('Add student', '新增学生')}
          </button>
        </div>
        {rosterLocked && (
          <p className="pickup-status" role="status">
            {t(
              'Today’s attendance is saved. Adding, deactivating, graduating or restoring a student and changing a program wait until tomorrow. To do it today, undo the save in Attendance reports first.',
              '今日出勤已保存：新增、停用、毕业、恢复学生和更改班型要等明天。如需今天操作，请先在「出勤报表」撤销归档。',
            )}
          </p>
        )}
        {students.length > 0 && (
          <div
            className="student-roster-toolbar"
            role="group"
            aria-label={t('Manage students', '学员管理')}
          >
            <label className="family-field">
              {t('Action', '操作')}
              <select
                value={action}
                disabled={saving}
                onChange={(event) =>
                  chooseAction(
                    event.currentTarget.value as RosterAction,
                    actionStudentId,
                  )
                }
              >
                <option value="">{t('Choose an action', '选择操作')}</option>
                {(Object.keys(actionLabels) as Exclude<RosterAction, ''>[]).map(
                  (key) => (
                    <option
                      key={key}
                      value={key}
                      disabled={
                        rosterLocked && key !== 'rename' && key !== 'leave'
                      }
                    >
                      {actionLabels[key]}
                    </option>
                  ),
                )}
              </select>
            </label>
            {/* Shown once an action is chosen; leaves it at any time. */}
            {action && (
              <button
                className="secondary-button student-action-cancel"
                type="button"
                disabled={saving}
                onClick={() => chooseAction('', '')}
              >
                {t('Cancel action', '取消操作')}
              </button>
            )}
          </div>
        )}
        {action === 'program' &&
          (() => {
            const student = studentGroups[0].students.find(
              ({ id }) => id === actionStudentId,
            );
            if (!student) return null;
            return (
              <EnrollmentEditor
                key={student.id}
                student={student}
                current={enrollment(student)}
                onSave={async (next) => {
                  const wasWeekend = enrollment(student).weekend;
                  await setStudentEnrollment(
                    school,
                    reviewerUid,
                    student.id,
                    next,
                  );
                  // Saving again retries the lists; the program is kept.
                  if (next.weekend && !wasWeekend)
                    await addToSavedWeekendLists(
                      school,
                      reviewerUid,
                      student.id,
                      today,
                    );
                }}
                onClose={() => chooseAction('', '')}
              />
            );
          })()}
        {/* An action waits for its student: the list is open right away. */}
        {action && !actionStudentId && (
          <>
            <p className="pickup-status student-action-hint">
              {actionHints[action]}
            </p>
            <StudentPicker
              key={action}
              students={actionCandidates(action)}
              programs={programs instanceof Map ? programs : undefined}
              emptyLabel={t(
                'No students for this action.',
                '没有可操作的学员。',
              )}
              onChange={(studentId) => chooseAction(action, studentId)}
            />
          </>
        )}
        {action === 'leave' && actionStudentId && (
          <StudentLeavePanel
            key={actionStudentId}
            school={school}
            actorUid={reviewerUid}
            studentId={actionStudentId}
            studentName={
              students.find(({ id }) => id === actionStudentId)?.name
            }
            onSaving={setSavingLeave}
            onSaved={() => {
              chooseAction('', '');
              setLeaveSaved(true);
            }}
            onClose={() => chooseAction('', '')}
          />
        )}
        {leaveSaved && (
          <p role="status" className="pickup-status">
            {t('Leave saved.', '请假已保存。')}
          </p>
        )}
        {confirming && (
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
            aria-labelledby={`${headingId}-${confirming.student.id}-confirm`}
          >
            <p
              className="student-confirm-title"
              id={`${headingId}-${confirming.student.id}-confirm`}
            >
              {confirming.graduated
                ? t(
                    `Graduate ${confirming.student.name}?`,
                    `确认 ${confirming.student.name} 毕业？`,
                  )
                : confirming.student.active
                  ? t(
                      `Deactivate ${confirming.student.name}?`,
                      `停用 ${confirming.student.name}？`,
                    )
                  : t(
                      `Restore ${confirming.student.name}?`,
                      `恢复 ${confirming.student.name}？`,
                    )}
            </p>
            <ul className="student-confirm-points">
              {(confirming.graduated
                ? [
                    t(
                      'Graduation is permanent. Use Leave to keep enrollment active or Deactivate to pause it.',
                      '毕业后不能恢复。继续在读请选「请假」，暂停在读请选「停用」。',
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
                        'Deactivate only to pause enrollment, for example on a 1–2 month trip home. If enrollment continues, use Leave.',
                        '停用适用于暂停在读，例如回国 1–2 个月。若继续在读，请选「请假」。',
                      ),
                      t(
                        'Check-in stops and the TV hides the student. Parents cannot view the student or report arrival for pickup.',
                        '停用期间学员无法签到，也不会出现在显示屏上。家长无法查看该学员或登记到达。',
                      ),
                      t(
                        'Attendance and guardian links are kept. An administrator must restore the student before the next check-in.',
                        '保留出勤记录和家长关联。返园前须由管理员手动恢复，才能再次签到。',
                      ),
                      t(
                        'Reports exclude recorded inactive days from expected attendance. Restore on the first day back.',
                        '报表会扣除有记录的停用日期。请在返园当天签到前恢复，恢复当天重新计入应到。',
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
                      ? addedTimes.get(confirming.student.id)?.enrolledOn
                      : undefined
                  }
                  max={schoolDayAt(Date.now())}
                  disabled={saving}
                  onChange={(event) =>
                    setGraduationDay(event.currentTarget.value)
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
                        ? addedTimes.get(confirming.student.id)?.enrolledOn
                        : undefined,
                    ))
                }
                onClick={() =>
                  void changeActive(confirming.student, confirming.graduated)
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
                onClick={() => chooseAction('', '')}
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
              const displayName = String(
                fields.get('displayName') ?? '',
              ).trim();
              const preferredName = String(
                fields.get('preferredName') ?? '',
              ).trim();
              if (!displayName) {
                setStatus('empty-name');
                return;
              }
              if (
                !editing &&
                (!newEnrollment ||
                  newEnrollment.regular === newEnrollment.weekend)
              ) {
                setStatus('no-program');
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
                  setActionStudentId('');
                  setStatus('renamed');
                } else {
                  const chosen = newEnrollment ?? defaultEnrollment;
                  const created = await createStudent(
                    school,
                    reviewerUid,
                    displayName,
                    preferredName,
                    String(fields.get('enrolledOn') ?? ''),
                    chosen,
                  );
                  // Weekend lists already saved for today on would leave
                  // the new student out (owner, 2026-12-26).
                  let listed = true;
                  if (chosen.weekend)
                    listed = await addToSavedWeekendLists(
                      school,
                      reviewerUid,
                      created.id,
                      today,
                    ).then(
                      () => true,
                      () => false,
                    );
                  // Saved: the form closes; the message stays below.
                  setEditor(null);
                  setNewEnrollment(undefined);
                  setStatus(listed ? 'saved' : 'saved-list-failed');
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
            {!editing && (
              <EnrollmentFields
                value={newEnrollment}
                disabled={saving}
                onChange={(next) => {
                  setNewEnrollment(next);
                  if (status === 'no-program') setStatus(undefined);
                }}
              />
            )}
            <div className="board-links">
              <button
                className="primary-button"
                type="submit"
                disabled={saving}
              >
                {saving
                  ? t('Saving…', '正在保存…')
                  : editing
                    ? t('Save name', '保存姓名')
                    : t('Save student', '保存学生')}
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={saving}
                onClick={() => {
                  setNewEnrollment(undefined);
                  openEditor(null);
                }}
              >
                {t('Cancel', '取消')}
              </button>
            </div>
            {status === 'empty-name' && (
              <p role="alert">
                {t('Enter the student’s name.', '请输入学生姓名。')}
              </p>
            )}
            {status === 'no-program' && (
              <p role="alert">
                {t(
                  'Choose the regular or the weekend program.',
                  '请选择常规班或周末班。',
                )}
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
          </form>
        )}
        {status === 'saved' && (
          <p role="status">
            {t('Student added to the roster.', '学生已加入名册。')}
          </p>
        )}
        {status === 'saved-list-failed' && (
          <p role="alert">
            {t(
              'Student added to the roster, but not to the weekend lists already saved. Add them under Weekend / holiday attendance list on the Attendance page.',
              '学生已加入名册，但未能加入已保存的周末班名单。请在「出勤」页的「周末班 / 假期班出勤名单」中添加。',
            )}
          </p>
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
      </section>
      {/* The lists, by program and by status. */}
      <section
        className="student-roster-section"
        data-part="lists"
        aria-labelledby={`${headingId}-lists`}
      >
        <h3 id={`${headingId}-lists`}>{t('Student lists', '学员列表')}</h3>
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
            <div className="student-roster-list-controls">
              <label className="family-field student-class-filter">
                {t('Program', '班型')}
                <select
                  value={classFilter}
                  aria-controls={`${headingId}-list`}
                  onChange={(event) =>
                    setClassFilter(event.currentTarget.value as ClassFilter)
                  }
                >
                  <option value="regular">
                    {t(
                      `Regular (${studentGroups[0].students.filter((student) => !enrollment(student).weekend).length})`,
                      `常规班（${studentGroups[0].students.filter((student) => !enrollment(student).weekend).length}）`,
                    )}
                  </option>
                  <option value="weekend">
                    {t(
                      `Weekend (${studentGroups[0].students.filter((student) => enrollment(student).weekend).length})`,
                      `周末班（${studentGroups[0].students.filter((student) => enrollment(student).weekend).length}）`,
                    )}
                  </option>
                </select>
              </label>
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
                    onClick={() => setStudentView(group.key)}
                  >
                    {group.title}{' '}
                    <strong>
                      {group.students.filter(matchesClass).length}
                    </strong>
                  </button>
                ))}
              </div>
            </div>
            {studentGroups
              .filter((group) => group.key === studentView)
              .map((group) => ({
                ...group,
                students: group.students.filter(matchesClass),
              }))
              .map((group) => (
                <section
                  key={group.key}
                  id={`${headingId}-list`}
                  className="student-roster-group"
                  aria-labelledby={`${headingId}-${group.key}`}
                >
                  <h4 id={`${headingId}-${group.key}`}>{group.title}</h4>
                  {group.key === 'inactive' && (
                    <p className="pickup-status">
                      {t(
                        'Enrollment is paused. An administrator must restore the student before the next check-in.',
                        '学员已暂停在读。返园前须由管理员恢复，才能再次签到。',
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
                        {t(
                          'Delete expired graduate records',
                          '删除到期毕业学员',
                        )}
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
                            <h5>
                              {section.title}{' '}
                              <span>{section.students.length}</span>
                            </h5>
                          )}
                          <ul className="profile-children student-roster-list">
                            {section.students.map((student) => (
                              <li
                                key={student.id}
                                className="student-roster-row"
                              >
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
                                {/* Every current student shows what they are
                                  enrolled in. */}
                                {student.active && (
                                  <span
                                    className="student-program-badge"
                                    data-program={
                                      isHolidayOnly(student)
                                        ? 'holiday'
                                        : enrollment(student).weekend
                                          ? enrollment(student).regular
                                            ? 'both'
                                            : 'weekend'
                                          : 'regular'
                                    }
                                  >
                                    {isHolidayOnly(student)
                                      ? t('Holiday only', '仅假期班')
                                      : enrollment(student).weekend
                                        ? enrollment(student).regular
                                          ? t(
                                              'Regular + weekend',
                                              '常规班 + 周末班',
                                            )
                                          : t('Weekend', '周末班')
                                        : t('Regular', '常规班')}
                                  </span>
                                )}
                                {currentLeave(student) && (
                                  <span
                                    className="student-leave-badge"
                                    data-today={currentLeave(student)?.today}
                                  >
                                    {currentLeave(student)?.label}
                                  </span>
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
    </section>
  );
}

export function ApplicationCard({
  application,
  students,
  reviewerUid,
}: {
  application: Application;
  students: Student[];
  reviewerUid: string;
}) {
  const { t, localize } = useLocale();
  const detailsId = useId();
  const [detailsOpen, setDetailsOpen] = useState(false);
  // A linked parent may have several children: the link fields open only
  // for "Add a linked student" (owner, 2026-12-25).
  const [adding, setAdding] = useState(false);
  const [linkedIds, setLinkedIds] = useState<string[]>();
  // Each linked child's relationship, read from its grant.
  const [relationships, setRelationships] =
    useState<ReadonlyMap<string, RelationshipChoice>>();
  const [linkRelationship, setLinkRelationship] = useState(
    application.relationship,
  );
  const [relationshipEdit, setRelationshipEdit] = useState<{
    studentId: string;
    value: RelationshipChoice;
  }>();
  const [status, setStatus] = useState<
    'saving' | 'failed' | 'linked' | 'replaced' | 'removed' | 'relationship'
  >();
  const [edit, setEdit] = useState<{
    kind: 'replace' | 'remove';
    student: { id: string; name: string };
  }>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [contact, setContact] = useState<ParentContact | null>();
  const [contactFailed, setContactFailed] = useState(false);
  // Which contact field the administrator is editing, if any.
  const [editingContact, setEditingContact] = useState<keyof ParentContact>();
  const [contactStatus, setContactStatus] = useState<{
    field: keyof ParentContact;
    state: 'saving' | 'failed' | 'saved';
  }>();
  const contactSaving = contactStatus?.state === 'saving';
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
  const linkedKey = linkedIds?.join(',');
  useEffect(() => {
    if (linkedKey === undefined) return;
    let current = true;
    loadGuardianRelationships(
      school,
      uid,
      linkedKey ? linkedKey.split(',') : [],
    )
      .then((loaded) => {
        if (current) setRelationships(loaded);
      })
      .catch(() => {
        if (current) setRelationships(undefined);
      });
    return () => {
      current = false;
    };
  }, [uid, linkedKey, status]);
  const relationOf = (studentId: string) => {
    const found = relationships?.get(studentId);
    return found ? relationshipLabel(found, localize) : undefined;
  };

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

  function contactEditButton(field: keyof ParentContact) {
    // Linked and waiting parents alike (owner, 2026-12-26).
    if (
      contactFailed ||
      contact === undefined ||
      editingContact ||
      relationshipEdit
    ) {
      return null;
    }
    const present = Boolean(contact?.[field]);
    return (
      <button
        className="parent-card-inline"
        type="button"
        aria-label={
          field === 'phone'
            ? present
              ? t('Edit phone', '修改联系电话')
              : t('Add phone', '补填联系电话')
            : present
              ? t('Edit contact email', '修改联系邮箱')
              : t('Add contact email', '补填联系邮箱')
        }
        onClick={() => {
          setEditingContact(field);
          setContactStatus(undefined);
        }}
      >
        {present ? t('Edit', '修改') : t('Add', '补填')}
      </button>
    );
  }

  function openEdit(next?: typeof edit) {
    setEdit(next);
    setAdding(false);
    setStatus(undefined);
  }

  async function updateLinks(
    save: () => Promise<void>,
    completed: 'linked' | 'replaced' | 'removed' | 'relationship',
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

  const linkedNames = linked.map((student) => student.name).join(t(', ', '、'));
  const canLink = !loadFailed && linkedIds !== undefined && options.length > 0;

  // One form links, or replaces one child; it opens where it applies.
  const linkForm = (
    <form
      key={edit?.student.id ?? 'link'}
      className="family-form parent-card-form"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        const studentId = String(fields.get('student') ?? '');
        if (!studentId || !fields.has('confirmed') || saving) return;
        if (
          !replacing &&
          (!linkRelationship || !relationshipComplete(linkRelationship))
        )
          return;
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
            linkRelationship,
          );
          form.reset();
          setAdding(false);
        }, 'linked');
      }}
    >
      <label className="family-field">
        {replacing
          ? t(
              `Replace ${edit.student.name} with`,
              `将 ${edit.student.name} 更换为`,
            )
          : t('Student', '学生')}
        <select name="student" defaultValue="" required disabled={saving}>
          <option value="">{t('Choose a student', '选择学生')}</option>
          {options.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {!replacing && (
        <RelationshipFields
          value={linkRelationship}
          onChange={setLinkRelationship}
          disabled={saving}
          label={
            application.relationship
              ? t(
                  `Relationship to the child (parent stated: ${relationshipLabel(application.relationship, localize)})`,
                  `与孩子的关系（家长填写：${relationshipLabel(application.relationship, localize)}）`,
                )
              : t('Relationship to the child', '与孩子的关系')
          }
        />
      )}
      <label className="parent-card-check">
        <input type="checkbox" name="confirmed" required disabled={saving} />
        <span>
          {pending
            ? t(
                'I verified the caregiver’s identity, matched their application number, and confirmed they may pick up this student.',
                '我已核验接领人身份、核对申请编号，并确认此人有权接领该学生。',
              )
            : t(
                'I verified that this caregiver may pick up this student.',
                '我已核验此人有权接领该学生。',
              )}
        </span>
      </label>
      <div className="parent-card-actions">
        <button className="primary-button" type="submit" disabled={saving}>
          {saving
            ? t('Saving…', '正在保存…')
            : replacing
              ? t('Confirm replacement', '确认更换')
              : pending
                ? t('Approve and link', '批准并关联')
                : t('Link student', '关联学生')}
        </button>
        {!pending && (
          <button
            className="secondary-button"
            type="button"
            disabled={saving}
            onClick={() => openEdit()}
          >
            {t('Cancel', '取消')}
          </button>
        )}
      </div>
    </form>
  );

  return (
    <article
      className="panel parent-card"
      aria-label={displayName}
      data-open={detailsOpen || undefined}
    >
      <button
        className="parent-card-toggle"
        type="button"
        aria-expanded={detailsOpen}
        aria-controls={detailsOpen ? detailsId : undefined}
        disabled={saving || contactSaving}
        onClick={() => {
          setDetailsOpen(!detailsOpen);
          openEdit();
          setRelationshipEdit(undefined);
          setEditingContact(undefined);
          setContactStatus(undefined);
          setLinkRelationship(application.relationship);
        }}
      >
        <span className="parent-card-title">
          <strong>
            {displayName}
            {!pending && linked.length > 0 && t(':', '：')}
          </strong>
          {pending ? (
            <span className="parent-card-children">
              {t('Waiting for a child link', '待关联孩子')}
            </span>
          ) : (
            linked.length > 0 && (
              <span className="parent-card-children">
                {t(`Linked: ${linkedNames}`, `关联学员：${linkedNames}`)}
              </span>
            )
          )}
        </span>
        <span className="parent-card-toggle-label">
          {detailsOpen ? t('Close', '收起') : t('Manage', '管理')}
        </span>
        <span aria-hidden="true" className="leave-review-chevron" />
      </button>
      {!pending && loadFailed && !detailsOpen && (
        <p role="alert">
          {t('Could not load linked students.', '无法读取已关联学生。')}
        </p>
      )}
      {detailsOpen && (
        <div id={detailsId} className="parent-card-body">
          {/* The same rows, in the same order, for every parent. */}
          <dl className="parent-card-facts">
            <div>
              <dt>{t('Login email', '登录邮箱')}</dt>
              <dd>{email}</dd>
            </div>
            <div>
              <dt>{t('Phone', '联系电话')}</dt>
              <dd>
                <span>
                  {contactFailed
                    ? t('Could not load', '无法读取')
                    : contact === undefined
                      ? '…'
                      : contact?.phone
                        ? (formattedPhone ?? contact.phone)
                        : t('Not provided', '未提供')}
                </span>
                {contactEditButton('phone')}
              </dd>
            </div>
            <div>
              <dt>{t('Contact email', '联系邮箱')}</dt>
              <dd>
                <span>
                  {contactFailed
                    ? t('Could not load', '无法读取')
                    : contact === undefined
                      ? '…'
                      : contact?.email || t('Not provided', '未提供')}
                </span>
                {contactEditButton('email')}
              </dd>
            </div>
            {/* Once linked, the relationship the administrator confirmed
                replaces what the parent wrote (owner, 2026-12-25). */}
            {!pending &&
              linked.map((student) => (
                <div key={student.id}>
                  <dt>{t('Relationship', '关联学生关系')}</dt>
                  <dd>
                    <span>
                      {linked.length > 1 &&
                        t(`${student.name}: `, `${student.name}：`)}
                      {relationships
                        ? (relationOf(student.id) ?? t('Parent', '家长'))
                        : '…'}
                    </span>
                    {!editingContact &&
                      !relationshipEdit &&
                      !edit &&
                      !adding && (
                        <button
                          className="parent-card-inline"
                          type="button"
                          disabled={saving || !relationships}
                          aria-label={t(
                            `Edit relationship to ${student.name}`,
                            `修改与 ${student.name} 的关系`,
                          )}
                          onClick={() => {
                            openEdit();
                            setEditingContact(undefined);
                            setRelationshipEdit({
                              studentId: student.id,
                              value: relationships?.get(student.id) ?? {
                                relationship: 'guardian',
                                relationshipNote: '',
                              },
                            });
                          }}
                        >
                          {t('Edit', '修改')}
                        </button>
                      )}
                  </dd>
                </div>
              ))}
            {pending && (
              <div>
                <dt>{t('Children named', '家长填写的孩子')}</dt>
                <dd>{application.childNames || t('Not provided', '未填写')}</dd>
              </div>
            )}
            {pending && (
              <div>
                <dt>{t('Relationship', '与孩子的关系')}</dt>
                <dd>
                  <span>
                    {application.relationship
                      ? relationshipLabel(application.relationship, localize)
                      : t('Not provided', '未填写')}
                  </span>
                  {!editingContact && !relationshipEdit && (
                    <button
                      className="parent-card-inline"
                      type="button"
                      disabled={saving}
                      aria-label={t(
                        'Edit relationship to the child',
                        '修改与孩子的关系',
                      )}
                      onClick={() => {
                        setStatus(undefined);
                        // An empty student id: the application itself.
                        setRelationshipEdit({
                          studentId: '',
                          value: application.relationship ?? {
                            relationship: 'guardian',
                            relationshipNote: '',
                          },
                        });
                      }}
                    >
                      {application.relationship
                        ? t('Edit', '修改')
                        : t('Add', '补填')}
                    </button>
                  )}
                </dd>
              </div>
            )}
            {pending && (
              <div>
                <dt>{t('Application number', '申请编号')}</dt>
                <dd className="application-number">
                  <strong>{uid}</strong>
                </dd>
              </div>
            )}
          </dl>
          {relationshipEdit && (
            <form
              className="family-form parent-card-form parent-relationship-edit"
              onSubmit={(event) => {
                event.preventDefault();
                if (!relationshipComplete(relationshipEdit.value)) return;
                const { studentId, value } = relationshipEdit;
                void updateLinks(async () => {
                  if (studentId) {
                    await updateGuardianRelationship(
                      school,
                      uid,
                      studentId,
                      value,
                    );
                  } else {
                    await updateApplicationRelationship(school, uid, value);
                    // The new value is also the default when linking.
                    setLinkRelationship(value);
                  }
                  setRelationshipEdit(undefined);
                }, 'relationship');
              }}
            >
              <RelationshipFields
                value={relationshipEdit.value}
                onChange={(value) =>
                  setRelationshipEdit({
                    studentId: relationshipEdit.studentId,
                    value,
                  })
                }
                disabled={saving}
                label={
                  relationshipEdit.studentId
                    ? t(
                        `Relationship to ${byId.get(relationshipEdit.studentId)?.name ?? ''}`,
                        `与 ${byId.get(relationshipEdit.studentId)?.name ?? ''} 的关系`,
                      )
                    : t('Relationship to the child', '与孩子的关系')
                }
              />
              <div className="parent-card-actions">
                <button
                  className="primary-button"
                  type="submit"
                  disabled={saving}
                >
                  {t('Save relationship', '保存关系')}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={saving}
                  onClick={() => setRelationshipEdit(undefined)}
                >
                  {t('Cancel', '取消')}
                </button>
              </div>
            </form>
          )}
          {editingContact && (
            <form
              className="family-form parent-card-form"
              onSubmit={async (event) => {
                event.preventDefault();
                if (contactSaving) return;
                const field = editingContact;
                const value = String(
                  new FormData(event.currentTarget).get(field) ?? '',
                ).trim();
                setContactStatus({ field, state: 'saving' });
                try {
                  await updateParentContact(school, uid, field, value);
                  setEditingContact(undefined);
                  setContactStatus({ field, state: 'saved' });
                } catch {
                  setContactStatus({ field, state: 'failed' });
                }
              }}
            >
              {editingContact === 'phone' ? (
                <label className="family-field">
                  {t('Phone number', '联系电话')}
                  <PhoneInput
                    required
                    defaultValue={contact?.phone}
                    disabled={contactSaving}
                  />
                </label>
              ) : (
                <label className="family-field">
                  {t('Contact email', '联系邮箱')}
                  <input
                    name="email"
                    type="email"
                    autoComplete="off"
                    maxLength={254}
                    defaultValue={contact?.email}
                    disabled={contactSaving}
                  />
                  <small>
                    {t(
                      'For the school to contact the parent; it is not used to sign in. Leave it empty to remove it.',
                      '仅供园方联系家长，不用于登录。留空即删除。',
                    )}
                  </small>
                </label>
              )}
              <div className="parent-card-actions">
                <button
                  className="primary-button"
                  type="submit"
                  disabled={contactSaving}
                >
                  {t('Save', '保存')}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={contactSaving}
                  onClick={() => {
                    setEditingContact(undefined);
                    setContactStatus(undefined);
                  }}
                >
                  {t('Cancel', '取消')}
                </button>
              </div>
            </form>
          )}
          {contactStatus?.state === 'saved' && (
            <p role="status">
              {contactStatus.field === 'phone'
                ? t('Phone saved.', '电话已保存。')
                : t('Contact email saved.', '联系邮箱已保存。')}
            </p>
          )}
          {contactStatus?.state === 'failed' && (
            <p role="alert">
              {contactStatus.field === 'phone'
                ? t('Could not save phone.', '无法保存电话。')
                : t('Could not save contact email.', '无法保存联系邮箱。')}
            </p>
          )}
          {!pending && (
            <section
              className="parent-card-section"
              aria-label={t('Linked students', '已关联学生')}
            >
              {loadFailed && (
                <p role="alert">
                  {t(
                    'Could not verify existing links.',
                    '无法读取现有的学生关联。',
                  )}
                </p>
              )}
              {linked.length > 0 && (
                <ul className="parent-card-students">
                  {linked.map((student) => {
                    const editing = edit?.student.id === student.id;
                    return (
                      <li key={student.id} data-editing={editing || undefined}>
                        <div className="parent-card-student">
                          <span>{t('Linked student:', '已关联学生：')}</span>
                          <strong>{student.name}</strong>
                        </div>
                        {!editing && (
                          <div className="parent-card-actions">
                            <button
                              className="secondary-button"
                              type="button"
                              disabled={saving || options.length === 0}
                              aria-label={t(
                                `Replace ${student.name}`,
                                `更换关联学生 ${student.name}`,
                              )}
                              onClick={() => {
                                setRelationshipEdit(undefined);
                                openEdit({ kind: 'replace', student });
                              }}
                            >
                              {t('Replace student', '更换关联学生')}
                            </button>
                            <button
                              className="secondary-button parent-card-danger"
                              type="button"
                              disabled={saving}
                              aria-label={t(
                                `Unlink ${student.name}`,
                                `解除关联 ${student.name}`,
                              )}
                              onClick={() => {
                                setRelationshipEdit(undefined);
                                openEdit({ kind: 'remove', student });
                              }}
                            >
                              {t('Unlink', '解除关联')}
                            </button>
                          </div>
                        )}
                        {replacing &&
                          edit.student.id === student.id &&
                          canLink &&
                          linkForm}
                        {edit?.kind === 'remove' &&
                          edit.student.id === student.id && (
                            <div className="family-form parent-card-form">
                              <p>
                                {t(
                                  `Unlink ${student.name} from ${displayName}?`,
                                  `确定解除 ${displayName} 与 ${student.name} 的关联吗？`,
                                )}
                              </p>
                              <div className="parent-card-actions">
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
                                          student.id,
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
                      </li>
                    );
                  })}
                </ul>
              )}
              {canLink && adding && linkForm}
              {canLink && !adding && !edit && !relationshipEdit && (
                <div className="parent-card-actions">
                  <button
                    className="secondary-button parent-card-add"
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setLinkRelationship(application.relationship);
                      setAdding(true);
                      setStatus(undefined);
                    }}
                  >
                    {t('Add student', '添加关联学生')}
                  </button>
                </div>
              )}
              {!loadFailed && linkedIds && options.length === 0 && (
                <p className="pickup-status">
                  {t(
                    'No additional active students to link.',
                    '暂无其他可关联的在园学生。',
                  )}
                </p>
              )}
            </section>
          )}
          {pending && canLink && linkForm}
          {pending && !loadFailed && linkedIds && options.length === 0 && (
            <p className="pickup-status">
              {t('No active students to link.', '暂无可关联的在园学生。')}
            </p>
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
          {status === 'relationship' && (
            <p role="status">{t('Relationship saved.', '关系已保存。')}</p>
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
