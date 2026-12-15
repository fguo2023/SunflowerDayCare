import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useMatch } from 'react-router';
import { AdminDirectory } from '../features/admin/AdminDirectory';
import {
  authorizedDemoStudentIds,
  createDemoDirectory,
  demoParents,
  saveDirectoryEntry,
  updateDirectoryStatus,
  type DirectoryDetails,
} from '../features/admin/demoDirectory';
import { RoleAccess } from '../features/admin/RoleAccess';
import { SchoolSettings } from '../features/admin/SchoolSettings';
import { AttendanceDisplay } from '../features/attendance/AttendanceDisplay';
import { AttendanceHistory } from '../features/attendance/AttendanceHistory';
import { AttendancePanel } from '../features/attendance/AttendancePanel';
import { TeacherAttendance } from '../features/attendance/TeacherAttendance';
import { TeacherRegistration } from '../features/attendance/TeacherRegistration';
import {
  clockInChild,
  confirmPickup,
  reportParentCollection,
} from '../features/attendance/demoAttendance';
import { useDemoAttendance } from '../features/attendance/useDemoAttendance';
import { useDemoDayReset } from '../features/attendance/useDemoDayReset';
import { useSchoolDay } from '../features/attendance/useSchoolDay';
import {
  readDemoFamilies,
  saveDemoFamilies,
  type DemoFamilies,
} from '../features/pickup/demoPickupSession';
import type { ParentProfileDetails } from '../features/pickup/ParentProfile';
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
import { useDemoPickups } from '../features/pickup/useDemoPickups';
import { LanguageToggle, useLocale } from './locale';
import { DeviceClock } from './DeviceClock';
import {
  ProfilePreview,
  ScreenPreviews,
  SignInPreview,
} from './ScreenPreviews';
import { TestWorkspace } from './TestWorkspace';

const sharedDemoChildren = new Map(
  [familyChild, ...staffDemoChildren].map((child) => [child.id, child]),
);
const sharedDemoChildIds = new Set(sharedDemoChildren.keys());
const demoGuardianIds = Object.values(demoParents).map(({ id }) => id);

type AppProps = {
  allowManagementPreviews: boolean;
  adminAccount?: ReactNode;
  firebaseDisplay?: ReactNode;
  firebaseTeacher?: ReactNode;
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
  parentAccount,
  previewOrigin,
  onResetTest,
}: AppProps & { onResetTest?: () => void }) {
  const { t } = useLocale();
  const isDisplay = useMatch('/display') !== null;
  const isTest = onResetTest !== undefined;
  const schoolDay = useSchoolDay();
  const { version: resetVersion, resetToday } = useDemoDayReset(
    schoolDay,
    !isTest,
  );
  const [{ pickups, pickupPlans }, setPickupState] = useDemoPickups(
    schoolDay,
    () => ({
      pickups: isTest ? createDemoPickups() : [],
      pickupPlans: isTest ? createDemoPickupPlans() : [],
    }),
    isTest ? undefined : sharedDemoChildren,
    resetVersion,
  );
  const [schoolAddress, setSchoolAddress] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherTab, setTeacherTab] = useState<'pickup' | 'attendance'>(
    'pickup',
  );
  const [attendance, updateAttendance, attendanceByDay, archiveUnavailable] =
    useDemoAttendance(
      schoolDay,
      () => (isTest ? createDemoAttendance() : {}),
      isTest ? undefined : sharedDemoChildIds,
      resetVersion,
    );
  const [directory, setDirectory] = useState(() =>
    createDemoDirectory([familyChild, ...staffDemoChildren]),
  );
  const [families, setFamilies] = useState<DemoFamilies>(() =>
    isTest ? {} : readDemoFamilies(demoGuardianIds, sharedDemoChildIds),
  );
  useEffect(() => {
    if (!isTest)
      saveDemoFamilies(families, demoGuardianIds, sharedDemoChildIds);
  }, [families, isTest]);
  const [parentProfiles, setParentProfiles] = useState<
    Record<string, ParentProfileDetails | undefined>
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

  function clockIn(childId: string) {
    const entry = attendance[childId];
    if (
      !studentsById.get(childId)?.active ||
      (entry?.clockInAt !== undefined && !entry.clockOut)
    )
      return;

    const now = Date.now();
    updateAttendance((current) => clockInChild(current, childId, now));
    if (
      entry?.handoffAt !== undefined ||
      pickups.some(
        (pickup) =>
          pickup.child.id === childId && pickup.status === 'completed',
      )
    ) {
      setPickupState((current) => ({
        pickups: current.pickups.filter(
          (pickup) => pickup.child.id !== childId,
        ),
        pickupPlans: current.pickupPlans.filter(
          ({ child }) => child.id !== childId,
        ),
      }));
    }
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

  function savePerson(
    details: DirectoryDetails,
    id = `demo-entry-${nextDirectoryId.current++}`,
  ) {
    setDirectory((current) => saveDirectoryEntry(current, id, details));
    return id;
  }

  function changePersonStatus(id: string, active: boolean) {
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

  function selectChild(
    guardianId: string,
    childId: string,
    replaceChildId?: string,
  ) {
    const authorized = authorizedDemoStudentIds(directory, guardianId);
    if (!authorized.has(childId)) return;
    setFamilies((current) => {
      const childIds = (current[guardianId] ?? []).filter((id) =>
        authorized.has(id),
      );
      if (
        childIds.includes(childId) ||
        (replaceChildId && !childIds.includes(replaceChildId))
      )
        return current;
      const next = replaceChildId
        ? childIds.map((id) => (id === replaceChildId ? childId : id))
        : [...childIds, childId];
      return { ...current, [guardianId]: next };
    });
  }

  function savePickupTime(child: DemoChild, expectedAt: Date) {
    const entry = attendance[child.id];
    if (
      entry?.handoffAt !== undefined ||
      entry?.parentCollectedAt !== undefined
    )
      return;
    setPickupState((current) =>
      rescheduleDemoPickup(current, child, expectedAt),
    );
  }

  function recordArrival(child: DemoChild) {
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
          { child, arrivedAt, status: 'arrived' },
        ],
      };
    });
  }

  function renderParent(guardianId: string) {
    const familyChildren = getFamilyChildren(guardianId);
    const profile = getParentProfile(guardianId);
    const authorizedIds = new Set(familyChildren.map(({ id }) => id));
    const pickupChildren = (
      families[guardianId] ?? []
    ).flatMap<ParentPickupChild>((id) => {
      const child = studentsById.get(id);
      if (!child || !authorizedIds.has(id)) return [];
      const entry = attendance[id];
      const pickup = pickups.find((pickup) => pickup.child.id === id);
      const status = entry?.clockOut
        ? 'completed'
        : entry?.parentCollectedAt !== undefined
          ? 'collected'
          : pickup?.status;
      const pickupTime =
        pickupPlans.find((plan) => plan.child.id === id)?.expectedAt ?? null;
      return [{ child, status, pickupTime }];
    });

    return (
      <ParentView
        key={`${schoolDay}-${resetVersion}-${guardianId}`}
        familyChildren={familyChildren}
        pickupChildren={pickupChildren}
        schoolAddress={schoolAddress}
        profile={profile}
        onSaveProfile={(details) => saveParentProfile(guardianId, details)}
        onSelectChild={(childId, replaceChildId) =>
          selectChild(guardianId, childId, replaceChildId)
        }
        onRemoveChild={(childId) =>
          setFamilies((current) => ({
            ...current,
            [guardianId]: (current[guardianId] ?? []).filter(
              (id) => id !== childId,
            ),
          }))
        }
        onArrive={recordArrival}
        onCollected={(childId) => {
          updateAttendance((current) =>
            reportParentCollection(current, childId, Date.now()),
          );
        }}
        onCancel={(childId) =>
          setPickupState((current) =>
            resolveDemoPickup(current, childId, 'cancelled'),
          )
        }
        onSavePickupTime={savePickupTime}
        testParentName={isTest ? profile?.name : undefined}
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
              {t('Pickup', '接领')}
            </button>
            <button
              className="secondary-button"
              type="button"
              aria-controls="teacher-attendance-view"
              aria-pressed={teacherTab === 'attendance'}
              onClick={() => setTeacherTab('attendance')}
            >
              {t('Attendance', '考勤')}
            </button>
          </nav>
          <div id="teacher-pickup-view" hidden={teacherTab !== 'pickup'}>
            <PickupBoard
              key={`${schoolDay}-${resetVersion}`}
              queue={queue}
              upcoming={upcoming}
              reportedPickups={reportedPickups}
              makeUpCheckIn={{ ids: pendingCheckInIds, onCheckIn: clockIn }}
              pickupClockOut={{ records: attendance, onClockOut: clockOut }}
            />
          </div>
          <div
            id="teacher-attendance-view"
            hidden={teacherTab !== 'attendance'}
          >
            <TeacherAttendance
              key={`${schoolDay}-${resetVersion}`}
              roster={attendanceRoster}
              records={attendance}
              arrivals={queue}
              upcoming={upcoming}
              onClockIn={clockIn}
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
      records={attendance}
      arrivals={queue}
      upcoming={upcoming}
      embedded={isTest}
    />
  );
  const directoryView = (
    <AdminDirectory
      directory={directory}
      onSave={savePerson}
      onStatusChange={changePersonStatus}
    />
  );

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        {t('Skip to content', '跳转到主要内容')}
      </a>
      {!isDisplay && (
        <header className="site-header">
          <div className="site-header-inner">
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
            <div className="header-tools">
              <DeviceClock />
              <LanguageToggle />
            </div>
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
            <Route path="/teacher" element={firebaseTeacher ?? teacherView} />
            <Route path="/display" element={firebaseDisplay ?? displayView} />
            <Route
              element={
                allowManagementPreviews ? (
                  <Outlet />
                ) : (
                  <h1>
                    {t('Management preview is unavailable', '管理预览不可用')}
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
                          <a
                            className="secondary-button settings-link"
                            href="#role-access"
                          >
                            {t('Role access', '各端入口')}
                          </a>
                          <a
                            className="secondary-button settings-link"
                            href="#school-settings"
                          >
                            {t('School settings', '园所设置')}
                          </a>
                          <a
                            className="secondary-button settings-link"
                            href="#attendance"
                          >
                            {t('Attendance', '考勤')}
                          </a>
                          <a
                            className="secondary-button settings-link"
                            href="#attendance-summary"
                          >
                            {t('Monthly attendance', '月度出勤总结')}
                          </a>
                          <a
                            className="secondary-button settings-link"
                            href="#attendance-history"
                          >
                            {t('Attendance history', '每日签到记录')}
                          </a>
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
                      {directoryView}
                      <RoleAccess initialOrigin={previewOrigin} />
                      <SchoolSettings
                        address={schoolAddress}
                        onSave={setSchoolAddress}
                      />
                      <AttendancePanel
                        roster={attendanceRoster}
                        records={attendance}
                        onClockIn={clockIn}
                        today={schoolDay}
                        onResetToday={resetToday}
                      />
                      <AttendanceHistory
                        today={schoolDay}
                        attendanceByDay={attendanceByDay}
                        archiveUnavailable={archiveUnavailable}
                        students={students}
                      />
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
                        childrenList={getFamilyChildren(demoParents.first.id)}
                        schoolAddress={schoolAddress}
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
                  <h1>{t('Messaging is unavailable', '消息功能暂未开放')}</h1>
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
        </main>
      </div>
    </div>
  );
}
