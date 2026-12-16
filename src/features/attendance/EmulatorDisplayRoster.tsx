import { signInWithEmailAndPassword } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  createEmulatorClient,
  demoEmulatorPassword,
  localSchoolId,
} from '../../config/firebaseEmulator';
import { watchDisplayPickupEstimates } from '../pickup/firebasePickupEstimates';
import {
  watchActivePickups,
  type ActivePickup,
} from '../pickup/firebasePickupRequests';
import type { DemoAttendance } from './demoAttendance';
import { AttendanceDisplay, type DisplayChild } from './AttendanceDisplay';
import {
  watchDisplayAttendance,
  watchDisplayClockOuts,
} from './firebaseAttendance';
import { useSchoolDay } from './useSchoolDay';

const { auth, firestore } = createEmulatorClient('sunflower-local-display');
const school = doc(firestore, 'schools', localSchoolId);
const displayEmail = `display.${localSchoolId}@example.test`;
let signingIn: Promise<unknown> | undefined;
type Feed<T> = T | 'offline' | 'failed';
type AttendanceFeed = {
  records: DemoAttendance;
  confirmed: ReadonlySet<string>;
};
const noConfirmedAttendance: AttendanceFeed = {
  records: {},
  confirmed: new Set(),
};
const noClockOuts: ReadonlyMap<string, number> = new Map();

function connectDisplayAccount() {
  if (auth.currentUser?.email === displayEmail) return Promise.resolve();
  signingIn ??= signInWithEmailAndPassword(
    auth,
    displayEmail,
    demoEmulatorPassword,
  ).finally(() => {
    signingIn = undefined;
  });
  return signingIn;
}

export default function EmulatorDisplayRoster() {
  const day = useSchoolDay();
  return <DayDisplayRoster key={day} day={day} />;
}

function DayDisplayRoster({ day }: { day: string }) {
  const { t } = useLocale();
  const [students, setStudents] = useState<
    { id: string; label: string }[] | 'offline' | 'failed'
  >('offline');
  const [attendance, setAttendance] = useState(noConfirmedAttendance);
  const [attendanceFailed, setAttendanceFailed] = useState(false);
  const [lastClockOuts, setLastClockOuts] =
    useState<Feed<ReadonlyMap<string, number>>>('offline');
  const [pickups, setPickups] = useState<Feed<ActivePickup[]>>('offline');
  const [estimates, setEstimates] =
    useState<Feed<ReadonlyMap<string, Date>>>('offline');
  const [attempt, setAttempt] = useState(0);
  const studentIdsKey = Array.isArray(students)
    ? students
        .map(({ id }) => id)
        .sort()
        .join('/')
    : undefined;

  function reconnect() {
    setStudents('offline');
    setAttendance(noConfirmedAttendance);
    setAttendanceFailed(false);
    setLastClockOuts('offline');
    setPickups('offline');
    setEstimates('offline');
    setAttempt((current) => current + 1);
  }

  useEffect(() => {
    let mounted = true;
    let stopRoster: (() => void) | undefined;
    let stopPickups: (() => void) | undefined;
    let stopEstimates: (() => void) | undefined;
    const fail = () => {
      if (mounted) setStudents('failed');
    };

    void connectDisplayAccount()
      .then(() => {
        if (!mounted) return;
        stopRoster = onSnapshot(
          query(
            collection(firestore, 'schools', localSchoolId, 'displayRoster'),
            where('active', '==', true),
          ),
          { includeMetadataChanges: true },
          (snapshot) => {
            if (!mounted) return;
            setStudents(
              snapshot.metadata.fromCache
                ? 'offline'
                : snapshot.docs
                    .flatMap((record) => {
                      const { label } = record.data();
                      return typeof label === 'string'
                        ? [{ id: record.id, label }]
                        : [];
                    })
                    .sort((a, b) => a.label.localeCompare(b.label)),
            );
          },
          fail,
        );
        stopPickups = watchActivePickups(
          school,
          day,
          (active) => {
            if (mounted) setPickups(active ?? 'offline');
          },
          () => {
            if (mounted) setPickups('failed');
          },
        );
        stopEstimates = watchDisplayPickupEstimates(
          school,
          day,
          (values) => {
            if (mounted) setEstimates(values ?? 'offline');
          },
          () => {
            if (mounted) setEstimates('failed');
          },
        );
      })
      .catch(fail);
    return () => {
      mounted = false;
      stopRoster?.();
      stopPickups?.();
      stopEstimates?.();
    };
  }, [attempt, day]);

  useEffect(() => {
    setAttendance(noConfirmedAttendance);
    setAttendanceFailed(false);
    setLastClockOuts('offline');
    if (studentIdsKey === undefined) return;
    const ids = studentIdsKey ? studentIdsKey.split('/') : [];
    if (ids.length === 0) {
      setLastClockOuts(noClockOuts);
      return;
    }
    let frame: number | undefined;
    let stopClockOuts: (() => void) | undefined;
    function publishAttendance(update: AttendanceFeed) {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      // Several confirmed students can arrive together. Render their updates in one frame.
      frame = window.requestAnimationFrame(() => {
        setAttendance(update);
        if (update.confirmed.size > 0 && !stopClockOuts) {
          stopClockOuts = watchDisplayClockOuts(
            school,
            day,
            ids,
            (records) => setLastClockOuts(records ?? 'offline'),
            () => setLastClockOuts('failed'),
          );
        }
      });
    }
    const stopAttendance = watchDisplayAttendance(
      school,
      day,
      ids,
      (records, confirmed) =>
        publishAttendance(
          records && confirmed ? { records, confirmed } : noConfirmedAttendance,
        ),
      () => setAttendanceFailed(true),
      { progressive: true },
    );
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      stopAttendance();
      stopClockOuts?.();
    };
  }, [studentIdsKey, day, attempt]);

  if (!Array.isArray(students)) {
    return (
      <section
        className="tv-attendance tv-roster-only"
        aria-labelledby="tv-roster-heading"
      >
        <h1 id="tv-roster-heading">{t('Attendance', '考勤')}</h1>
        {students === 'failed' ? (
          <div className="family-panel">
            <p role="alert">
              {t(
                'The read-only attendance board could not connect. Check the emulator and try again.',
                '无法连接只读考勤看板，请检查模拟器后重试。',
              )}
            </p>
            <button
              className="secondary-button"
              type="button"
              onClick={reconnect}
            >
              {t('Reconnect', '重新连接')}
            </button>
          </div>
        ) : (
          <p role="status">
            {t(
              'Connecting to the read-only attendance board…',
              '正在连接只读考勤看板…',
            )}
          </p>
        )}
      </section>
    );
  }

  const roster: DisplayChild[] = students.map(({ id, label }) => ({
    id,
    displayName: label,
  }));
  const childById = new Map(roster.map((child) => [child.id, child]));
  const active = Array.isArray(pickups) ? pickups : [];
  const { records, confirmed } = attendance;
  const attendanceRecords = { ...records };
  for (const pickup of active) {
    if (pickup.parentCollectedAt === undefined) continue;
    attendanceRecords[pickup.studentId] = {
      ...attendanceRecords[pickup.studentId],
      parentCollectedAt: pickup.parentCollectedAt,
    };
  }
  const arrivals = active.flatMap((pickup) => {
    const child = childById.get(pickup.studentId);
    return child && pickup.status === 'arrived' && pickup.arrivedAt
      ? [{ child, arrivedAt: pickup.arrivedAt }]
      : [];
  });
  const activeIds = new Set(active.map(({ studentId }) => studentId));
  const availableEstimates =
    typeof estimates !== 'string' && Array.isArray(pickups) ? estimates : [];
  const upcoming = [...availableEstimates].flatMap(([id, expectedAt]) => {
    const child = childById.get(id);
    return child && !activeIds.has(id) && !attendanceRecords[id]?.clockOut
      ? [{ child, expectedAt }]
      : [];
  });
  const failed =
    attendanceFailed ||
    lastClockOuts === 'failed' ||
    pickups === 'failed' ||
    estimates === 'failed';
  const loading =
    roster.some(({ id }) => !confirmed.has(id)) ||
    typeof lastClockOuts === 'string' ||
    typeof pickups === 'string' ||
    typeof estimates === 'string';

  return (
    <AttendanceDisplay
      roster={roster}
      records={attendanceRecords}
      arrivals={arrivals}
      upcoming={upcoming}
      lastClockOuts={
        typeof lastClockOuts === 'string' ? noClockOuts : lastClockOuts
      }
      confirmedAttendance={confirmed}
      syncStatus={failed ? 'failed' : loading ? 'loading' : undefined}
      onReconnect={reconnect}
    />
  );
}
