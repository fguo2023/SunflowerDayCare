import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useMatch } from 'react-router';
import { AdminDirectory } from '../features/admin/AdminDirectory';
import {
  createDemoDirectory,
  saveDirectoryEntry,
  updateDirectoryStatus,
  type DirectoryDetails,
} from '../features/admin/demoDirectory';
import { RoleAccess } from '../features/admin/RoleAccess';
import { SchoolSettings } from '../features/admin/SchoolSettings';
import { AttendanceDisplay } from '../features/attendance/AttendanceDisplay';
import { AttendancePanel } from '../features/attendance/AttendancePanel';
import { TeacherRegistration } from '../features/attendance/TeacherRegistration';
import {
  autoClockOutDelay,
  clockInChild,
  clockOutChild,
  clockOutDueChildren,
  confirmAttendanceHandoff,
  nextAutoClockOut,
  type ClockOutTiming,
  type DemoAttendance,
} from '../features/attendance/demoAttendance';
import {
  createDemoAttendance,
  createDemoPickupPlans,
  createDemoPickups,
  createFamilyChild,
  familyChild,
  ParentView,
  PickupBoard,
  staffDemoChildren,
} from '../features/pickup/PickupDemo';
import type { ChildDetails } from '../features/pickup/PickupDemo';
import { LanguageToggle, useLocale } from './locale';
import {
  ProfilePreview,
  ScreenPreviews,
  SignInPreview,
} from './ScreenPreviews';

export default function App({
  allowManagementPreviews,
  previewOrigin,
}: {
  allowManagementPreviews: boolean;
  previewOrigin: string;
}) {
  const { t } = useLocale();
  const isDisplay = useMatch('/display') !== null;
  const [pickups, setPickups] = useState(createDemoPickups);
  const [pickupPlans, setPickupPlans] = useState(createDemoPickupPlans);
  const [schoolAddress, setSchoolAddress] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [attendance, setAttendance] =
    useState<DemoAttendance>(createDemoAttendance);
  const [directory, setDirectory] = useState(() =>
    createDemoDirectory([familyChild, ...staffDemoChildren]),
  );
  const [familyChildIds, setFamilyChildIds] = useState([familyChild.id]);
  const [selectedChildId, setSelectedChildId] = useState(familyChild.id);
  const nextDirectoryId = useRef(1);
  const students = directory.flatMap((entry) =>
    entry.role === 'student'
      ? [{ ...createFamilyChild(entry.id, entry), active: entry.active }]
      : [],
  );
  const studentsById = new Map(
    students.map((student) => [student.id, student]),
  );
  const familyChildren = students.filter(
    ({ id, active }) => active && familyChildIds.includes(id),
  );
  const selectedChild =
    familyChildren.find(({ id }) => id === selectedChildId) ??
    familyChildren.at(0);
  const selectedPickup = pickups.find(
    (pickup) => pickup.child.id === selectedChild?.id,
  );
  const selectedPlan = pickupPlans.find(
    ({ child }) => child.id === selectedChild?.id,
  );
  const selectedHandoff =
    selectedChild !== undefined &&
    attendance[selectedChild.id]?.handoffAt !== undefined;
  const queue = pickups
    .filter((pickup) => pickup.status === 'arrived')
    .map((pickup) => ({
      ...pickup,
      child: studentsById.get(pickup.child.id) ?? pickup.child,
    }));
  const attendanceRoster = students.filter(({ id, active }) => {
    const entry = attendance[id];
    return active || (entry && !entry.clockOut);
  });
  const upcoming = pickupPlans
    .filter(
      ({ child }) =>
        studentsById.get(child.id)?.active &&
        attendance[child.id]?.handoffAt === undefined &&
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

  useEffect(() => {
    const deadline = nextAutoClockOut(attendance);
    if (deadline === undefined) return;

    let timer: number;
    const reconcile = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      if (now < deadline) {
        timer = window.setTimeout(
          reconcile,
          Math.min(deadline - now, autoClockOutDelay),
        );
      } else {
        setAttendance((current) => clockOutDueChildren(current, now));
      }
    };

    timer = window.setTimeout(
      reconcile,
      Math.max(0, Math.min(deadline - Date.now(), autoClockOutDelay)),
    );
    window.addEventListener('focus', reconcile);
    document.addEventListener('visibilitychange', reconcile);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', reconcile);
      document.removeEventListener('visibilitychange', reconcile);
    };
  }, [attendance]);

  function clockIn(childId: string) {
    const entry = attendance[childId];
    if (!studentsById.get(childId)?.active || (entry && !entry.clockOut))
      return;

    const now = Date.now();
    setAttendance((current) => clockInChild(current, childId, now));
    if (
      entry?.handoffAt !== undefined ||
      pickups.some(
        (pickup) =>
          pickup.child.id === childId && pickup.status === 'completed',
      )
    ) {
      setPickups((current) =>
        current.filter(
          (pickup) =>
            pickup.child.id !== childId || pickup.status === 'arrived',
        ),
      );
      setPickupPlans((current) =>
        current.filter(({ child }) => child.id !== childId),
      );
    }
  }

  function clockOut(childId: string, timing: ClockOutTiming) {
    const entry = attendance[childId];
    const now = Date.now();
    if (!entry || entry.clockOut || now < entry.clockInAt) return;

    setAttendance((current) => {
      const handedOff = confirmAttendanceHandoff(current, childId, now);
      return timing === 'now'
        ? clockOutChild(handedOff, childId, now)
        : handedOff;
    });
    resolvePickup(childId, 'completed');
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

    setPickupPlans((current) => current.filter(({ child }) => child.id !== id));
  }

  function addChild(details: ChildDetails) {
    const id = savePerson({ role: 'student', ...details });
    setFamilyChildIds((current) => [...current, id]);
    setSelectedChildId(id);
  }

  function savePickupTime(expectedAt: Date) {
    if (!selectedChild) return;

    setPickupPlans((current) => [
      ...current.filter((plan) => plan.child.id !== selectedChild.id),
      { child: selectedChild, expectedAt },
    ]);
  }

  function recordArrival() {
    if (!selectedChild || selectedHandoff) return;

    const arrivedAt = new Date();
    setPickups((current) => {
      const existing = current.find(
        (pickup) => pickup.child.id === selectedChild.id,
      );
      if (existing && existing.status !== 'cancelled') return current;

      return [
        ...current.filter((pickup) => pickup.child.id !== selectedChild.id),
        { child: selectedChild, arrivedAt, status: 'arrived' },
      ];
    });
  }

  function resolvePickup(childId: string, status: 'cancelled' | 'completed') {
    setPickups((current) => {
      const arrival = current.find(
        (pickup) => pickup.child.id === childId && pickup.status === 'arrived',
      );
      return arrival
        ? current.map((pickup) =>
            pickup === arrival ? { ...pickup, status } : pickup,
          )
        : current;
    });
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        {t('Skip to content', '跳转到主要内容')}
      </a>
      {!isDisplay && (
        <header className="site-header">
          <div className="site-header-inner">
            <span className="brand">
              <span className="brand-mark" aria-hidden="true">
                ✿
              </span>
              Sunflower Connect
            </span>
            <div className="header-tools">
              <LanguageToggle />
            </div>
          </div>
        </header>
      )}

      <div className={isDisplay ? 'workspace workspace-display' : 'workspace'}>
        <main className="content" id="main-content" tabIndex={-1}>
          <Routes>
            <Route index element={<Navigate to="/parent" replace />} />
            <Route
              path="/parent"
              element={
                <ParentView
                  familyChildren={familyChildren}
                  selectedChild={selectedChild}
                  pickup={selectedPickup}
                  handoffConfirmed={selectedHandoff}
                  pickupTime={selectedPlan?.expectedAt ?? null}
                  schoolAddress={schoolAddress}
                  onAddChild={addChild}
                  onSelectChild={setSelectedChildId}
                  onArrive={recordArrival}
                  onCancel={() => {
                    if (selectedChild)
                      resolvePickup(selectedChild.id, 'cancelled');
                  }}
                  onSavePickupTime={savePickupTime}
                />
              }
            />
            <Route
              path="/teacher"
              element={
                <>
                  <h1>{t('Teacher', '教师端')}</h1>
                  {teacherName ? (
                    <>
                      <section
                        className="panel board-heading"
                        aria-labelledby="teacher-name-heading"
                      >
                        <div>
                          <h2 id="teacher-name-heading">
                            {t('Teacher name', '教师姓名')}
                          </h2>
                          <p className="registered-teacher-name">
                            {teacherName}
                          </p>
                        </div>
                        <button
                          className="secondary-button"
                          type="button"
                          onClick={() => setTeacherName('')}
                        >
                          {t('Change name', '更换姓名')}
                        </button>
                      </section>
                      <AttendancePanel
                        roster={attendanceRoster}
                        records={attendance}
                        onClockIn={clockIn}
                        onClockOut={clockOut}
                      />
                      <PickupBoard queue={queue} upcoming={upcoming} />
                    </>
                  ) : (
                    <TeacherRegistration onRegister={setTeacherName} />
                  )}
                </>
              }
            />
            <Route
              path="/display"
              element={
                <AttendanceDisplay
                  roster={attendanceRoster}
                  records={attendance}
                  arrivals={queue}
                  upcoming={upcoming}
                />
              }
            />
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
                path="/admin"
                element={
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
                        <Link
                          className="secondary-button settings-link"
                          to="/preview"
                        >
                          {t('Screen previews', '页面预览')}
                        </Link>
                      </div>
                    </header>
                    <AdminDirectory
                      directory={directory}
                      onSave={savePerson}
                      onStatusChange={changePersonStatus}
                    />
                    <RoleAccess initialOrigin={previewOrigin} />
                    <SchoolSettings
                      address={schoolAddress}
                      onSave={setSchoolAddress}
                    />
                    <AttendancePanel
                      roster={attendanceRoster}
                      records={attendance}
                      onClockIn={clockIn}
                    />
                  </>
                }
              />
              <Route path="/login" element={<SignInPreview />} />
              <Route
                path="/profile"
                element={
                  <ProfilePreview
                    childrenList={familyChildren}
                    schoolAddress={schoolAddress}
                  />
                }
              />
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
