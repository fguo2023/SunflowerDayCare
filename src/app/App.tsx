import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes } from 'react-router';
import { SchoolSettings } from '../features/admin/SchoolSettings';
import { AttendancePanel } from '../features/attendance/AttendancePanel';
import {
  autoClockOutDelay,
  clockInChild,
  clockOutChild,
  clockOutDueChildren,
  confirmAttendanceHandoff,
  nextAutoClockOut,
  type DemoAttendance,
} from '../features/attendance/demoAttendance';
import {
  createDemoPickupPlans,
  createDemoPickups,
  createFamilyChild,
  familyChild,
  ParentView,
  PickupBoard,
  staffDemoChildren,
} from '../features/pickup/PickupDemo';
import type { ChildDetails } from '../features/pickup/PickupDemo';

const views = [
  { path: '/parent', label: 'Parent', icon: '⌂' },
  { path: '/teacher', label: 'Teacher', icon: '☷' },
  { path: '/display', label: 'Display', icon: '▣' },
];

export default function App() {
  const [pickups, setPickups] = useState(createDemoPickups);
  const [pickupPlans, setPickupPlans] = useState(createDemoPickupPlans);
  const [readyChildren, setReadyChildren] = useState<string[]>([]);
  const [schoolAddress, setSchoolAddress] = useState('');
  const [attendance, setAttendance] = useState<DemoAttendance>({});
  const [familyChildren, setFamilyChildren] = useState([familyChild]);
  const [selectedChildId, setSelectedChildId] = useState(familyChild.id);
  const nextChildNumber = useRef(1);
  const selectedChild =
    familyChildren.find(({ id }) => id === selectedChildId) ?? familyChild;
  const selectedPickup = pickups.find(
    (pickup) => pickup.child.id === selectedChild.id,
  );
  const selectedPlan = pickupPlans.find(
    ({ child }) => child.id === selectedChild.id,
  );
  const selectedHandoff = attendance[selectedChild.id]?.handoffAt !== undefined;
  const queue = pickups.filter((pickup) => pickup.status === 'arrived');
  const attendanceRoster = [...familyChildren, ...staffDemoChildren];
  const upcoming = pickupPlans
    .filter(
      ({ child }) =>
        attendance[child.id]?.handoffAt === undefined &&
        !pickups.some(
          (pickup) =>
            pickup.child.id === child.id && pickup.status !== 'cancelled',
        ),
    )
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
    if (entry && !entry.clockOut) return;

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

  function clockOut(childId: string) {
    const entry = attendance[childId];
    if (!entry || entry.clockOut) return;

    const now = Date.now();
    setAttendance((current) =>
      clockOutChild(
        confirmAttendanceHandoff(current, childId, now),
        childId,
        now,
      ),
    );
    if (queue.some(({ child }) => child.id === childId)) {
      resolvePickup(childId, 'completed', now);
    } else {
      setReadyChildren((current) => current.filter((id) => id !== childId));
    }
  }

  function addChild(details: ChildDetails) {
    const child = createFamilyChild(
      `family-child-${nextChildNumber.current++}`,
      details,
    );
    setFamilyChildren((current) => [...current, child]);
    setSelectedChildId(child.id);
  }

  function savePickupTime(expectedAt: Date) {
    setPickupPlans((current) => [
      ...current.filter((plan) => plan.child.id !== selectedChild.id),
      { child: selectedChild, expectedAt },
    ]);
  }

  function recordArrival() {
    if (selectedHandoff) return;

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

  function resolvePickup(
    childId: string,
    status: 'cancelled' | 'completed',
    now = Date.now(),
  ) {
    if (!queue.some(({ child }) => child.id === childId)) return;

    setPickups((current) =>
      current.map((pickup) =>
        pickup.child.id === childId && pickup.status === 'arrived'
          ? { ...pickup, status }
          : pickup,
      ),
    );
    if (status === 'completed') {
      setAttendance((current) =>
        confirmAttendanceHandoff(current, childId, now),
      );
    }
    if (
      status === 'completed' ||
      !pickupPlans.some(({ child }) => child.id === childId)
    ) {
      setReadyChildren((current) => current.filter((id) => id !== childId));
    }
  }

  function toggleReady(childId: string) {
    setReadyChildren((current) =>
      current.includes(childId)
        ? current.filter((id) => id !== childId)
        : [...current, childId],
    );
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link className="brand" to="/login">
            <span className="brand-mark" aria-hidden="true">
              ✿
            </span>
            Sunflower Connect
          </Link>
          <span className="mode-label">Demo mode</span>
        </div>
      </header>

      <div className="workspace">
        <nav className="view-nav" aria-label="Demo views">
          {views.map(({ path, label, icon }) => (
            <NavLink key={path} to={path} end>
              <span className="view-icon" aria-hidden="true">
                {icon}
              </span>
              {label}
            </NavLink>
          ))}
        </nav>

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
                  onCancel={() => resolvePickup(selectedChild.id, 'cancelled')}
                  onSavePickupTime={savePickupTime}
                />
              }
            />
            <Route
              path="/teacher"
              element={
                <>
                  <PickupBoard
                    queue={queue}
                    upcoming={upcoming}
                    readyChildren={readyChildren}
                    staff={{
                      toggleReady,
                      complete: (childId) =>
                        resolvePickup(childId, 'completed'),
                    }}
                  />
                  <AttendancePanel
                    roster={attendanceRoster}
                    records={attendance}
                    onClockIn={clockIn}
                    onClockOut={clockOut}
                  />
                </>
              }
            />
            <Route
              path="/display"
              element={
                <PickupBoard
                  queue={queue}
                  upcoming={upcoming}
                  readyChildren={readyChildren}
                />
              }
            />
            <Route
              path="/admin"
              element={
                <>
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
            <Route
              path="/login"
              element={
                <>
                  <h1>Choose a demo view</h1>
                  <p className="page-intro">
                    Explore pickup with fictional records in this tab.
                  </p>
                  <ul className="view-list">
                    {views.map(({ path, label }) => (
                      <li key={path}>
                        <Link to={path}>{label}</Link>
                      </li>
                    ))}
                  </ul>
                </>
              }
            />
            <Route
              path="*"
              element={
                <>
                  <h1>Page not found</h1>
                  <p>
                    <Link to="/login">Return to the demo views</Link>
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
