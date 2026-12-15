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
type Feed<T> = T | 'offline' | 'failed';

export default function EmulatorDisplayRoster() {
  const { t } = useLocale();
  const [students, setStudents] = useState<
    { id: string; label: string }[] | 'offline' | 'failed'
  >('offline');
  const [attendance, setAttendance] = useState<Feed<DemoAttendance>>('offline');
  const [lastClockOuts, setLastClockOuts] =
    useState<Feed<ReadonlyMap<string, number>>>('offline');
  const [pickups, setPickups] = useState<Feed<ActivePickup[]>>('offline');
  const [estimates, setEstimates] =
    useState<Feed<ReadonlyMap<string, Date>>>('offline');
  const [attempt, setAttempt] = useState(0);
  const day = useSchoolDay();

  function reconnect() {
    setStudents('offline');
    setAttendance('offline');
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

    void signInWithEmailAndPassword(
      auth,
      `display.${localSchoolId}@example.test`,
      demoEmulatorPassword,
    )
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
    if (!Array.isArray(students)) {
      setAttendance('offline');
      setLastClockOuts('offline');
      return;
    }
    setAttendance('offline');
    setLastClockOuts('offline');
    const ids = students.map(({ id }) => id);
    const stopAttendance = watchDisplayAttendance(
      school,
      day,
      ids,
      (records) => setAttendance(records ?? 'offline'),
      () => setAttendance('failed'),
    );
    const stopClockOuts = watchDisplayClockOuts(
      school,
      day,
      ids,
      (records) => setLastClockOuts(records ?? 'offline'),
      () => setLastClockOuts('failed'),
    );
    return () => {
      stopAttendance();
      stopClockOuts();
    };
  }, [students, day]);

  const failed =
    students === 'failed' ||
    attendance === 'failed' ||
    lastClockOuts === 'failed' ||
    pickups === 'failed' ||
    estimates === 'failed';
  const connecting =
    students === 'offline' ||
    attendance === 'offline' ||
    lastClockOuts === 'offline' ||
    pickups === 'offline' ||
    estimates === 'offline';
  if (failed || connecting) {
    return (
      <section
        className="tv-attendance tv-roster-only"
        aria-labelledby="tv-roster-heading"
      >
        <h1 id="tv-roster-heading">{t('Attendance', '考勤')}</h1>
        {failed ? (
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

  const roster: DisplayChild[] = (
    students as { id: string; label: string }[]
  ).map(({ id, label }) => ({ id, displayName: label }));
  const childById = new Map(roster.map((child) => [child.id, child]));
  const active = pickups as ActivePickup[];
  const attendanceRecords = { ...(attendance as DemoAttendance) };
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
  const upcoming = [...(estimates as ReadonlyMap<string, Date>)].flatMap(
    ([id, expectedAt]) => {
      const child = childById.get(id);
      return child && !activeIds.has(id) && !attendanceRecords[id]?.clockOut
        ? [{ child, expectedAt }]
        : [];
    },
  );

  return (
    <AttendanceDisplay
      roster={roster}
      records={attendanceRecords}
      arrivals={arrivals}
      upcoming={upcoming}
      lastClockOuts={lastClockOuts as ReadonlyMap<string, number>}
    />
  );
}
