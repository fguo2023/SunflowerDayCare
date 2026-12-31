import { useRef, useState, type ReactNode } from 'react';
import { useRoleManifest } from './roleManifest';
import { Link, Navigate, Outlet, Route, Routes, useMatch } from 'react-router';
import { AdminDirectory } from '../features/admin/AdminDirectory';
import {
  AdminNavigation,
  AdminToolBack,
  AdminTools,
} from '../features/admin/AdminNavigation';
import {
  authorizedDemoStudentIds,
  createDemoDirectory,
  demoParents,
  directoryName,
  saveDirectoryEntry,
  updateDirectoryStatus,
  type DirectoryDetails,
} from '../features/admin/demoDirectory';
import { RoleAccess } from '../features/admin/RoleAccess';
import { AdminManual, RoleGuide } from '../features/admin/AdminManual';
import { SchoolSettings } from '../features/admin/SchoolSettings';
import { OpeningTimeSettings } from '../features/admin/OpeningTimeSettings';
import { isWithinSchoolHours } from '../features/admin/openingTime';
import { AttendanceDisplay } from '../features/attendance/AttendanceDisplay';
import { AttendanceActivity } from '../features/attendance/AttendanceActivity';
import type { AttendanceActivityEvent } from '../features/attendance/attendanceActivityEvents';
import type { ManagementActivityDetails } from '../features/admin/managementActivity';
import { AttendanceHistory } from '../features/attendance/AttendanceHistory';
import { AttendancePanel } from '../features/attendance/AttendancePanel';
import {
  TeacherAttendance,
  TeacherClosingNotice,
} from '../features/attendance/TeacherAttendance';
import { TeacherRegistration } from '../features/attendance/TeacherRegistration';
import {
  canConfirmPickup,
  clockInChild,
  confirmPickup,
} from '../features/attendance/demoAttendance';
import { useDemoAttendance } from '../features/attendance/useDemoAttendance';
import { useDemoDayReset } from '../features/attendance/useDemoDayReset';
import { useSchoolDay } from '../features/attendance/useSchoolDay';
import type { ParentProfileDetails } from '../features/pickup/ParentProfile';
import type { PickupLocation } from '../features/pickup/pickupLocation';
import { ProductStatement } from '../features/pickup/ProductStatement';
import {
  createDemoAttendance,
  createDemoPickupPlans,
  createDemoPickups,
  createFamilyChild,
  familyChild,
  ParentView,
  PickupBoard,
  rescheduleDemoPickup,
  resolveDemoPickup,
  staffDemoChildren,
} from '../features/pickup/PickupDemo';
import type {
  DemoChild,
  ParentPickupChild,
} from '../features/pickup/PickupDemo';
import { ExpectedDropoffs } from '../features/attendance/ExpectedDropoffs';
import type { DropoffTime } from '../features/pickup/dropoffEstimates';
import { useDemoPickups } from '../features/pickup/useDemoPickups';
import { useFontSize } from './fontSize';
import { HeaderIconTools } from './HeaderIconTools';
import { TodayClosingSlotProvider } from './TodayClosing';
import { WordingToggle } from './WordingToggle';
import {
  NotificationBell,
  NotificationSlotProvider,
} from './MessageNotificationToggle';
import { UpdateNotice } from './UpdateNotice';
import { ClockFormatToggle, LanguageToggle, useLocale } from './locale';
import { DeviceClock } from './DeviceClock';
import { AppThemeToggle, useAppTheme } from './appTheme';
import {
  ProfilePreview,
  ScreenPreviews,
  SignInPreview,
} from './ScreenPreviews';
import { TestWorkspace } from './TestWorkspace';
import { TeacherTabIcon } from '../features/attendance/TeacherTabIcon';

const sharedDemoChildren = new Map(
  [familyChild, ...staffDemoChildren].map((child) => [child.id, child]),
);
const sharedDemoChildIds = new Set(sharedDemoChildren.keys());

type AppProps = {
  allowManagementPreviews: boolean;
  adminAccount?: ReactNode;
  firebaseDisplay?: ReactNode;
  firebaseTeacher?: ReactNode;
  lanAccountTest?: boolean;
  parentAccount?: ReactNode;
  previewOrigin: string;
};

export default function App(props: AppProps) {
  const isTestRoute = useMatch('/test') !== null;
  const [testRun, setTestRun] = useState(0);
  const openTest = isTestRoute && props.allowManagementPreviews;

  return (
    <DemoApp
      key={openTest ? `test-${testRun}` : 'preview'}
      {...props}
      onResetTest={openTest ? () => setTestRun((run) => run + 1) : undefined}
    />
  );
}

function DemoApp({
  allowManagementPreviews,
  adminAccount,
  firebaseDisplay,
  firebaseTeacher,
  lanAccountTest,
  parentAccount,
  previewOrigin,
  onResetTest,
}: AppProps & { onResetTest?: () => void }) {
  const { t, w } = useLocale();
  useRoleManifest();
  const isDisplay = useMatch('/display') !== null;
  const isAdmin = useMatch('/admin') !== null;
  const isTeacher = useMatch('/teacher') !== null;
  const page = useMatch('/:page')?.params.page?.toLowerCase();
  // The root redirects to /parent; counting it here keeps the header and the
  // shell from changing (and the page from jumping) on that first frame.
  const isRoot = useMatch('/') !== null;
  const isParent =
    isRoot || page === 'parent' || page === 'login' || page === 'profile';
  // Parents, teachers and admins choose their own text size (owner, 2026-12-25).
  const [fontSize, selectFontSize] = useFontSize();
  const hasIconHeader = isTeacher || isParent || isAdmin;
  const sizedText = hasIconHeader && fontSize !== 'normal';
  // Every page but the display can switch to dark colours (owner, 2026-12-25).
  const [appTheme, selectAppTheme] = useAppTheme(!isDisplay);
  const isTest = onResetTest !== undefined;
  const schoolDay = useSchoolDay();
  const resetVersion = useDemoDayReset(schoolDay, !isTest);
  const [{ pickups, pickupPlans, dropoffs: demoDropoffs }, setPickupState] =
    useDemoPickups(
      schoolDay,
      () => ({
        pickups: isTest ? createDemoPickups() : [],
        pickupPlans: isTest ? createDemoPickupPlans() : [],
      }),
      isTest ? undefined : sharedDemoChildren,
      resetVersion,
    );
  const [pickupLocation, setPickupLocation] = useState<PickupLocation>({
    address: '',
  });
  const [schoolHours, setSchoolHours] = useState({
    openingTime: '',
    closingTime: '',
  });
  const [outsideSchoolHours, setOutsideSchoolHours] = useState(false);
  const [teacherName, setTeacherName] = useState('');
  const [teacherTab, setTeacherTab] = useState<'pickup' | 'attendance'>(
    'pickup',
  );
  const [adminTab, setAdminTab] = useState<
    | 'pickup'
    | 'attendance'
    | 'activity'
    | 'directory'
    | 'access'
    | 'settings'
    | 'reports'
    | 'manual'
  >('pickup');
  const adminTool =
    adminTab === 'access' || adminTab === 'manual' ? adminTab : undefined;
  const [attendance, updateAttendance, attendanceByDay, archiveUnavailable] =
    useDemoAttendance(
      schoolDay,
      () => (isTest ? createDemoAttendance() : {}),
      isTest ? undefined : sharedDemoChildIds,
      resetVersion,
    );
  const [directory, setDirectory] = useState(() =>
    createDemoDirectory(
      [familyChild, ...staffDemoChildren],
      isTest ? 'test' : 'preview',
    ),
  );
  const [managementEvents, setManagementEvents] = useState<
    AttendanceActivityEvent[]
  >([]);
  const [graduatedStudentIds, setGraduatedStudentIds] = useState<Set<string>>(
    () => new Set(),
  );
  const nextManagementEvent = useRef(1);
  const [parentProfiles, setParentProfiles] = useState<
    Record<string, ParentProfileDetails | undefined>
  >({});
  const [demoPickupConflicts, setDemoPickupConflicts] = useState<
    Record<string, boolean>
  >({});
  const [thirdTestGuardian, setThirdTestGuardian] = useState(
    demoParents.third.id,
  );
  const nextDirectoryId = useRef(1);
  const students = directory.flatMap((entry) =>
    entry.role === 'student'
      ? [{ ...createFamilyChild(entry.id, entry), active: entry.active }]
      : [],
  );
  const studentsById = new Map(
    students.map((student) => [student.id, student]),
  );
  const queue = pickups
    .filter(
      ({ child, status }) =>
        status === 'arrived' &&
        attendance[child.id]?.parentCollectedAt === undefined &&
        !attendance[child.id]?.clockOut,
    )
    .map((pickup) => ({
      ...pickup,
      child: studentsById.get(pickup.child.id) ?? pickup.child,
    }))
    .sort((a, b) => a.arrivedAt.getTime() - b.arrivedAt.getTime());
  const attendanceRoster = students.filter(({ id, active }) => {
    const entry = attendance[id];
    return active || (entry?.clockInAt !== undefined && !entry.clockOut);
  });
  const dropoffs = new Map<string, DropoffTime>();
  for (const { id } of attendanceRoster) {
    const time = demoDropoffs?.[id];
    if (time && !attendance[id])
      dropoffs.set(id, {
        ...time,
        relationship: { relationship: 'guardian', relationshipNote: '' },
      });
  }
  const dropoffList = dropoffs.size > 0 && (
    <ExpectedDropoffs
      roster={attendanceRoster}
      records={attendance}
      absenceWindow={{ day: schoolDay }}
      dropoffs={dropoffs}
    />
  );
  const reportedPickups = attendanceRoster
    .flatMap((child) => {
      const entry = attendance[child.id];
      return entry?.parentCollectedAt !== undefined && !entry.clockOut
        ? [{ child, reportedAt: entry.parentCollectedAt }]
        : [];
    })
    .sort((a, b) => a.reportedAt - b.reportedAt);
  const upcoming = pickupPlans
    .filter(
      ({ child }) =>
        studentsById.get(child.id)?.active &&
        attendance[child.id]?.handoffAt === undefined &&
        attendance[child.id]?.parentCollectedAt === undefined &&
        !pickups.some(
          (pickup) =>
            pickup.child.id === child.id && pickup.status !== 'cancelled',
        ),
    )
    .map((plan) => ({
      ...plan,
      child: studentsById.get(plan.child.id) ?? plan.child,
    }))
    .sort((a, b) => a.expectedAt.getTime() - b.expectedAt.getTime());
  const pendingCheckInIds = new Set(
    [...queue, ...upcoming, ...reportedPickups]
      .map(({ child }) => child.id)
      .filter(
        (id) =>
          studentsById.get(id)?.active &&
          attendance[id]?.clockInAt === undefined,
      ),
  );

  function clockIn(childId: string, checkInAt?: number) {
    const entry = attendance[childId];
    if (
      !studentsById.get(childId)?.active ||
      (entry?.clockInAt !== undefined && !entry.clockOut)
    )
      return;

    const now = Date.now();
    updateAttendance((current) =>
      clockInChild(current, childId, checkInAt ?? now),
    );
    // A missed first check-in may have both a drop-off and a live pickup.
    // Only a new visit clears the previous pickup.
    const returning =
      entry?.handoffAt !== undefined ||
      pickups.some(
        (pickup) =>
          pickup.child.id === childId && pickup.status === 'completed',
      );
    if (demoDropoffs?.[childId] || returning) {
      setPickupState((current) => ({
        ...current,
        dropoffs: { ...current.dropoffs, [childId]: undefined },
        pickups: returning
          ? current.pickups.filter((pickup) => pickup.child.id !== childId)
          : current.pickups,
        pickupPlans: returning
          ? current.pickupPlans.filter(({ child }) => child.id !== childId)
          : current.pickupPlans,
      }));
    }
  }

  function teacherClockIn(childId: string, checkInAt?: number) {
    if (!isWithinSchoolHours(schoolHours, Date.now())) {
      setOutsideSchoolHours(true);
      return;
    }
    setOutsideSchoolHours(false);
    clockIn(childId, checkInAt);
  }

  function clockOut(childId: string, makeUpCheckIn = false) {
    const now = Date.now();
    const hasExpectedPickup =
      makeUpCheckIn && upcoming.some(({ child }) => child.id === childId);
    const clockedOut = updateAttendance((current) =>
      confirmPickup(current, childId, now, {
        hasPickup: hasExpectedPickup,
        makeUpCheckIn,
      }),
    );
    if (clockedOut) {
      setPickupState((current) =>
        resolveDemoPickup(current, childId, 'completed'),
      );
    }
  }

  function teacherClockOut(childId: string, makeUpCheckIn = false) {
    if (makeUpCheckIn && !isWithinSchoolHours(schoolHours, Date.now())) {
      setOutsideSchoolHours(true);
      return;
    }
    setOutsideSchoolHours(false);
    clockOut(childId, makeUpCheckIn);
  }

  function recordDemoManagement(details: ManagementActivityDetails) {
    const event: AttendanceActivityEvent = {
      kind: details.kind,
      at: Date.now(),
      management: {
        ...details,
        id: String(nextManagementEvent.current++),
        actorUid: 'demo-admin',
      },
    };
    setManagementEvents((current) => [...current, event]);
  }

  function savePerson(
    details: DirectoryDetails,
    id = `demo-entry-${nextDirectoryId.current++}`,
  ) {
    const before = directory.find((entry) => entry.id === id);
    if (details.role !== 'parent') {
      const name = directoryName(details);
      const previousName = before && directoryName(before);
      if (!before || previousName !== name) {
        recordDemoManagement({
          kind:
            details.role === 'student'
              ? before
                ? 'student-renamed'
                : 'student-enrolled'
              : before
                ? 'teacher-renamed'
                : 'teacher-added',
          subjectId: id,
          name,
          ...(previousName && { previousName }),
        });
      }
    }
    setDirectory((current) => saveDirectoryEntry(current, id, details));
    return id;
  }

  function changePersonStatus(id: string, active: boolean, graduated = false) {
    const before = directory.find((entry) => entry.id === id);
    if (before && before.active !== active && before.role !== 'parent') {
      recordDemoManagement({
        kind:
          before.role === 'student'
            ? active
              ? 'student-restored'
              : graduated
                ? 'student-graduated'
                : 'student-deactivated'
            : active
              ? 'teacher-restored'
              : 'teacher-deactivated',
        subjectId: id,
        name: directoryName(before),
      });
    }
    if (graduated || active)
      setGraduatedStudentIds((current) => {
        const updated = new Set(current);
        if (graduated) updated.add(id);
        else updated.delete(id);
        return updated;
      });
    setDirectory((current) => updateDirectoryStatus(current, id, active));
    if (active || !studentsById.has(id)) return;

    setPickupState((current) => ({
      ...current,
      pickupPlans: current.pickupPlans.filter(({ child }) => child.id !== id),
    }));
  }

  function getFamilyChildren(guardianId: string) {
    const authorized = authorizedDemoStudentIds(directory, guardianId);
    return students.filter(({ id }) => authorized.has(id));
  }

  function getParentProfile(guardianId: string) {
    const guardian = directory.find((entry) => entry.id === guardianId);
    if (guardian?.role !== 'parent' || !guardian.active) return undefined;
    return parentProfiles[guardianId] ?? guardian;
  }

  function saveParentProfile(
    guardianId: string,
    profile: ParentProfileDetails,
  ) {
    if (!getParentProfile(guardianId)) return;
    setParentProfiles((current) => ({ ...current, [guardianId]: profile }));
  }

  function savePickupTime(
    child: DemoChild,
    expectedAt: Date,
    guardianId?: string,
  ) {
    const entry = attendance[child.id];
    if (
      entry?.handoffAt !== undefined ||
      entry?.parentCollectedAt !== undefined
    )
      return;
    setPickupState((current) =>
      rescheduleDemoPickup(current, child, expectedAt, guardianId),
    );
  }

  function recordArrival(child: DemoChild, guardianId?: string) {
    const entry = attendance[child.id];
    if (
      entry?.handoffAt !== undefined ||
      entry?.parentCollectedAt !== undefined
    )
      return;

    const arrivedAt = new Date();
    setPickupState((current) => {
      const existing = current.pickups.find(
        (pickup) => pickup.child.id === child.id,
      );
      if (existing && existing.status !== 'cancelled') return current;

      return {
        ...current,
        pickups: [
          ...current.pickups.filter((pickup) => pickup.child.id !== child.id),
          {
            child,
            arrivedAt,
            status: 'arrived',
            ...(guardianId && { guardianId }),
          },
        ],
      };
    });
  }

  function updateDemoDropoff(id: string, time?: number | 'arrived') {
    if (attendance[id]) return;
    const value =
      time === 'arrived'
        ? { expectedAt: Date.now(), arrived: true as const }
        : time === undefined
          ? undefined
          : { expectedAt: Date.now() + time * 60_000 };
    setPickupState((current) => ({
      ...current,
      dropoffs: { ...current.dropoffs, [id]: value },
    }));
  }

  function renderParent(guardianId: string) {
    const familyChildren = getFamilyChildren(guardianId);
    const profile = getParentProfile(guardianId);
    const demoDay = `${schoolDay}/${resetVersion}`;
    const activeArrival = (id: string) =>
      pickups.find(
        (pickup) => pickup.child.id === id && pickup.status === 'arrived',
      );
    const pickupPlan = (id: string) =>
      pickupPlans.find((plan) => plan.child.id === id);
    const ownsOtherPickup = (id: string) => {
      const owner = activeArrival(id)?.guardianId;
      return owner !== undefined && owner !== guardianId;
    };
    const conflictKey = (id: string) => `${demoDay}/${guardianId}/${id}`;
    function act(id: string, action: () => void, updatingCountdown = false) {
      const estimateOwner = updatingCountdown
        ? pickupPlan(id)?.guardianId
        : undefined;
      if (
        ownsOtherPickup(id) ||
        (estimateOwner && estimateOwner !== guardianId)
      ) {
        setDemoPickupConflicts((current) => ({
          ...current,
          [conflictKey(id)]: true,
        }));
        return;
      }
      if (demoPickupConflicts[conflictKey(id)]) {
        setDemoPickupConflicts((current) => ({
          ...current,
          [conflictKey(id)]: false,
        }));
      }
      action();
    }
    const pickupChildren = familyChildren.flatMap<ParentPickupChild>(
      (child) => {
        const { id } = child;
        const entry = attendance[id];
        const pickup = pickups.find((pickup) => pickup.child.id === id);
        const otherPickup = ownsOtherPickup(id);
        const status = entry?.clockOut
          ? 'completed'
          : otherPickup
            ? undefined
            : entry?.parentCollectedAt !== undefined
              ? 'collected'
              : pickup?.status;
        return [
          {
            child,
            status,
            pickupTime: pickupPlan(id)?.expectedAt ?? null,
            otherGuardianPickup:
              otherPickup && !entry?.clockOut
                ? entry?.parentCollectedAt !== undefined
                  ? 'reported'
                  : 'arrived'
                : undefined,
            actionStatus: demoPickupConflicts[conflictKey(id)]
              ? 'already-handled'
              : undefined,
            inSchool: canConfirmPickup(entry),
            awaitingCheckIn: entry === undefined,
            dropoff: dropoffs.get(id),
          },
        ];
      },
    );

    return (
      <ParentView
        key={`${schoolDay}-${resetVersion}-${guardianId}`}
        familyChildren={familyChildren}
        pickupChildren={pickupChildren}
        pickupLocation={pickupLocation}
        schoolHours={schoolHours}
        profile={profile}
        onSaveProfile={(details) => saveParentProfile(guardianId, details)}
        onSendDropoff={async (child, minutes) =>
          updateDemoDropoff(child.id, minutes)
        }
        onCancelDropoff={async (id) => updateDemoDropoff(id)}
        onArrive={(child, phase) =>
          phase === 'dropoff'
            ? updateDemoDropoff(child.id, 'arrived')
            : act(child.id, () =>
                recordArrival(child, isTest ? guardianId : undefined),
              )
        }
        onCancel={(childId, phase) =>
          phase === 'dropoff'
            ? updateDemoDropoff(childId)
            : act(childId, () =>
                setPickupState((current) =>
                  resolveDemoPickup(current, childId, 'cancelled'),
                ),
              )
        }
        onSavePickupTime={(child, expectedAt) =>
          act(
            child.id,
            () =>
              savePickupTime(
                child,
                expectedAt,
                isTest ? guardianId : undefined,
              ),
            true,
          )
        }
        testParentName={isTest ? profile?.name : undefined}
        showIllustration={!isTest}
      />
    );
  }

  function renderThirdTestParent() {
    const testGuardians = directory.flatMap((person) =>
      person.role === 'parent' &&
      person.id !== demoParents.first.id &&
      person.id !== demoParents.second.id &&
      (person.active || person.id === demoParents.third.id)
        ? [person]
        : [],
    );
    const guardianId = testGuardians.some(({ id }) => id === thirdTestGuardian)
      ? thirdTestGuardian
      : demoParents.third.id;
    return (
      <>
        {testGuardians.length > 1 && (
          <label className="family-field">
            {t('Test caregiver account', '测试接领人账号')}
            <select
              value={guardianId}
              onChange={(event) =>
                setThirdTestGuardian(event.currentTarget.value)
              }
            >
              {testGuardians.map(({ id, name }) => (
                <option value={id} key={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {renderParent(guardianId)}
      </>
    );
  }
  const TeacherHeading = isTest ? 'h2' : 'h1';
  const teacherView = (
    <>
      <TeacherHeading>{t('Teacher', '教师端')}</TeacherHeading>
      {teacherName ? (
        <>
          <div className="teacher-session">
            <p className="registered-teacher-name">{teacherName}</p>
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setTeacherName('');
                setTeacherTab('pickup');
              }}
            >
              {t('Sign out', '退出')}
            </button>
          </div>
          <nav
            className="teacher-views"
            aria-label={t('Teacher views', '教师视图')}
          >
            <button
              className="secondary-button"
              type="button"
              aria-controls="teacher-pickup-view"
              aria-pressed={teacherTab === 'pickup'}
              onClick={() => setTeacherTab('pickup')}
            >
              <TeacherTabIcon tab="pickup" />
              {w('sendPickupTab')}
            </button>
            <button
              className="secondary-button"
              type="button"
              aria-controls="teacher-attendance-view"
              aria-pressed={teacherTab === 'attendance'}
              onClick={() => setTeacherTab('attendance')}
            >
              <TeacherTabIcon tab="attendance" />
              {w('attendance')}
            </button>
          </nav>
          <TeacherClosingNotice
            hours={schoolHours}
            outsideHours={outsideSchoolHours}
          />
          <div id="teacher-pickup-view" hidden={teacherTab !== 'pickup'}>
            {dropoffList}
            <PickupBoard
              key={`${schoolDay}-${resetVersion}`}
              collapsible
              queue={queue}
              upcoming={upcoming}
              reportedPickups={reportedPickups}
              makeUpCheckIn={{
                ids: pendingCheckInIds,
                onCheckIn: teacherClockIn,
              }}
              pickupClockOut={{
                allowMakeUpOnConfirm: false,
                records: attendance,
                onClockOut: teacherClockOut,
              }}
            />
          </div>
          <div
            id="teacher-attendance-view"
            hidden={teacherTab !== 'attendance'}
          >
            <TeacherAttendance
              key={`${schoolDay}-${resetVersion}`}
              roster={attendanceRoster}
              dropoffs={dropoffs}
              records={attendance}
              arrivals={queue}
              upcoming={upcoming}
              onClockIn={teacherClockIn}
              onClockOut={clockOut}
            />
          </div>
        </>
      ) : (
        <TeacherRegistration onRegister={setTeacherName} />
      )}
    </>
  );
  const displayView = (
    <AttendanceDisplay
      roster={attendanceRoster}
      dropoffs={dropoffs}
      records={attendance}
      arrivals={queue}
      upcoming={upcoming}
      embedded={isTest}
      renderAbsentName={({ id, displayName }) => {
        const student = studentsById.get(id);
        return student
          ? [student.firstName, student.lastName].filter(Boolean).join(' ')
          : displayName;
      }}
    />
  );
  const directoryView = (
    <AdminDirectory
      directory={directory}
      onSave={savePerson}
      onStatusChange={changePersonStatus}
      graduatedStudentIds={graduatedStudentIds}
    />
  );

  return (
    <NotificationSlotProvider>
      <TodayClosingSlotProvider>
        <div
          className={
            isAdmin
              ? 'app-shell admin-shell'
              : isTeacher
                ? 'app-shell teacher-shell'
                : isParent
                  ? 'app-shell parent-shell'
                  : 'app-shell'
          }
          data-font-size={sizedText ? fontSize : undefined}
        >
          <a className="skip-link" href="#main-content">
            {t('Skip to content', '跳转到主要内容')}
          </a>
          {!isDisplay && (
            <header className="site-header">
              <div className="site-header-inner">
                {/* The clock sits beside the brand so the controls get a full row. */}
                <div className="header-brand-row">
                  <span className="brand">
                    <img
                      className="brand-mark"
                      src={`${import.meta.env.BASE_URL}icons/sunflower-64.png`}
                      alt=""
                      width={38}
                      height={38}
                    />
                    Sunflower Connect
                  </span>
                  <DeviceClock />
                </div>
                {hasIconHeader ? (
                  <HeaderIconTools
                    fontSize={fontSize}
                    onFontSize={selectFontSize}
                    theme={appTheme}
                    onTheme={selectAppTheme}
                  />
                ) : (
                  <div className="header-tools">
                    <ClockFormatToggle />
                    <LanguageToggle />
                    <WordingToggle />
                    {/* Shown once a signed-in page offers it (owner, 2026-12-28). */}
                    <NotificationBell />
                    <AppThemeToggle
                      theme={appTheme}
                      onChange={selectAppTheme}
                    />
                  </div>
                )}
              </div>
            </header>
          )}

          <div
            className={
              isTest
                ? 'workspace workspace-test'
                : isDisplay
                  ? 'workspace workspace-display'
                  : 'workspace'
            }
          >
            <main className="content" id="main-content" tabIndex={-1}>
              {import.meta.env.PROD && <UpdateNotice />}
              {lanAccountTest && (
                // Kept tiny so the pages look as they will once released
                // (owner, 2026-12-25).
                <p className="lan-test-note" role="status">
                  {t(
                    'LAN emulator test only. Use synthetic data and accounts; this connection is not encrypted.',
                    '仅供局域网模拟器测试。请使用合成数据和账号；此连接未加密。',
                  )}
                </p>
              )}
              <Routes>
                <Route index element={<Navigate to="/parent" replace />} />
                <Route
                  path="/parent"
                  element={parentAccount ?? renderParent(demoParents.first.id)}
                />
                {parentAccount && (
                  <>
                    <Route path="/login" element={parentAccount} />
                    <Route path="/profile" element={parentAccount} />
                  </>
                )}
                <Route
                  path="/teacher"
                  element={firebaseTeacher ?? teacherView}
                />
                <Route
                  path="/display"
                  element={firebaseDisplay ?? displayView}
                />
                <Route
                  element={
                    allowManagementPreviews || (isAdmin && adminAccount) ? (
                      <Outlet />
                    ) : (
                      <h1>
                        {t(
                          'Management preview is unavailable',
                          '管理预览不可用',
                        )}
                      </h1>
                    )
                  }
                >
                  <Route path="/preview" element={<ScreenPreviews />} />
                  <Route
                    path="/test"
                    element={
                      onResetTest && (
                        <TestWorkspace
                          firstParent={renderParent(demoParents.first.id)}
                          secondParent={renderParent(demoParents.second.id)}
                          thirdParent={renderThirdTestParent()}
                          teacher={teacherView}
                          display={displayView}
                          directory={directoryView}
                          onReset={onResetTest}
                        />
                      )
                    }
                  />
                  <Route
                    path="/admin"
                    element={
                      adminAccount ?? (
                        <>
                          <header className="board-heading admin-heading">
                            <div>
                              <h1>{t('Admin', '管理端')}</h1>
                              <p className="page-intro">
                                {t(
                                  'Manage sample teachers, parents and students in this preview.',
                                  '在预览中管理教师、家长和学生的示例资料。',
                                )}
                              </p>
                            </div>
                            <div className="board-links">
                              <Link
                                className="secondary-button settings-link"
                                to="/preview"
                              >
                                {t('Screen previews', '页面预览')}
                              </Link>
                              <Link
                                className="secondary-button settings-link"
                                to="/test"
                                target="_blank"
                                rel="noreferrer"
                              >
                                {t('Test workspace', '联调测试工作台')}
                              </Link>
                            </div>
                          </header>
                          <AdminTools
                            active={adminTool}
                            onChange={(tool) =>
                              setAdminTab(adminTool === tool ? 'pickup' : tool)
                            }
                          />
                          {adminTool && (
                            <AdminToolBack
                              tool={adminTool}
                              schoolChosen
                              onBack={() => setAdminTab('pickup')}
                            />
                          )}
                          {!adminTool && (
                            <AdminNavigation
                              active={adminTab}
                              onChange={setAdminTab}
                              items={[
                                {
                                  id: 'settings',
                                  label: w('schoolSettings'),
                                },
                                {
                                  id: 'attendance',
                                  label: w('attendance'),
                                },
                                {
                                  id: 'pickup',
                                  label: w('sendPickupTab'),
                                },
                                {
                                  id: 'directory',
                                  label: t('Directory', '人员名册'),
                                },
                                {
                                  id: 'reports',
                                  label: w('reports'),
                                },
                                {
                                  id: 'activity',
                                  label: w('activityLog'),
                                },
                              ]}
                            />
                          )}
                          <div hidden={adminTab !== 'pickup'}>
                            {dropoffList}
                            <PickupBoard
                              queue={queue}
                              upcoming={upcoming}
                              reportedPickups={reportedPickups}
                              makeUpCheckIn={{
                                ids: pendingCheckInIds,
                                onCheckIn: clockIn,
                              }}
                              pickupClockOut={{
                                allowMakeUpOnConfirm: false,
                                records: attendance,
                                onClockOut: clockOut,
                              }}
                            />
                          </div>
                          <div hidden={adminTab !== 'attendance'}>
                            <AttendancePanel
                              pendingCheckInIds={pendingCheckInIds}
                              roster={attendanceRoster}
                              dropoffs={dropoffs}
                              records={attendance}
                              onClockIn={clockIn}
                              onClockOut={clockOut}
                              today={schoolDay}
                            />
                          </div>
                          {adminTab === 'activity' && (
                            <AttendanceActivity
                              today={schoolDay}
                              attendanceByDay={attendanceByDay}
                              students={students}
                              managementEvents={managementEvents}
                              viewerUid="demo-admin"
                            />
                          )}
                          <div hidden={adminTab !== 'directory'}>
                            {directoryView}
                          </div>
                          <div hidden={adminTab !== 'access'}>
                            <RoleAccess initialOrigin={previewOrigin} />
                          </div>
                          {adminTab === 'manual' && <AdminManual />}
                          <div hidden={adminTab !== 'settings'}>
                            <SchoolSettings
                              location={pickupLocation}
                              onSave={(location) => {
                                setPickupLocation(location);
                                recordDemoManagement({
                                  kind: 'pickup-address-saved',
                                  subjectId: 'pickup',
                                });
                              }}
                              onDelete={() => {
                                setPickupLocation({ address: '' });
                                recordDemoManagement({
                                  kind: 'pickup-address-deleted',
                                  subjectId: 'pickup',
                                });
                              }}
                            />
                            <OpeningTimeSettings
                              hours={schoolHours}
                              onSave={(hours) => {
                                setSchoolHours(hours);
                                recordDemoManagement({
                                  kind: 'school-hours-saved',
                                  subjectId: 'opening',
                                });
                              }}
                            />
                          </div>
                          <div hidden={adminTab !== 'reports'}>
                            <AttendanceHistory
                              today={schoolDay}
                              attendanceByDay={attendanceByDay}
                              archiveUnavailable={archiveUnavailable}
                              students={students}
                            />
                          </div>
                        </>
                      )
                    }
                  />
                  {!parentAccount && (
                    <>
                      <Route path="/login" element={<SignInPreview />} />
                      <Route
                        path="/profile"
                        element={
                          <ProfilePreview
                            childrenList={getFamilyChildren(
                              demoParents.first.id,
                            )}
                            schoolAddress={pickupLocation.address}
                            profile={getParentProfile(demoParents.first.id)}
                            onSaveProfile={(details) =>
                              saveParentProfile(demoParents.first.id, details)
                            }
                          />
                        }
                      />
                    </>
                  )}
                </Route>
                <Route
                  path="/messages"
                  element={
                    <>
                      <h1>
                        {t('Messaging is unavailable', '消息功能暂未开放')}
                      </h1>
                      <p>
                        <Link to="/parent">
                          {t('Return to parent pickup', '返回家长接领页')}
                        </Link>
                      </p>
                    </>
                  }
                />
                <Route
                  path="*"
                  element={
                    <>
                      <h1>{t('Page not found', '找不到页面')}</h1>
                      <p>
                        <Link to="/parent">
                          {t('Return to parent pickup', '返回家长接领页')}
                        </Link>
                      </p>
                    </>
                  }
                />
              </Routes>
              {isAdmin && allowManagementPreviews && <ProductStatement />}
              {isTeacher && <RoleGuide role="teacher" />}
              {isParent && !isRoot && <RoleGuide role="parent" />}
            </main>
          </div>
        </div>
      </TodayClosingSlotProvider>
    </NotificationSlotProvider>
  );
}
