import {
  browserSessionPersistence,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import { useBrowserOnline } from '../../app/useBrowserOnline';
import {
  cloudBuild,
  createEmulatorClient,
  demoEmulatorPassword,
  localSchoolId,
} from '../../config/firebaseEmulator';
import EmulatorAccountAccess from '../pickup/EmulatorAccountAccess';
import {
  createArrivalChimeTracker,
  createDropoffChimeTracker,
  useArrivalChime,
  type ArrivalChimeStatus,
  type ChimeTune,
} from '../pickup/arrivalChime';
import {
  estimateAnnouncements,
  useArrivalSpeech,
  type ArrivalAnnouncement,
  type ArrivalSpeechStatus,
} from '../pickup/arrivalSpeech';
import {
  watchDisplayPickupEstimates,
  type DisplayPickupEstimate,
} from '../pickup/firebasePickupEstimates';
import {
  watchDropoffTimes,
  type DropoffTime,
} from '../pickup/dropoffEstimates';
import {
  watchActivePickups,
  type ActivePickup,
} from '../pickup/firebasePickupRequests';
import { useAbsenceWindow } from './absenceWindow';
import { AttendanceDisplay, type DisplayChild } from './AttendanceDisplay';
import {
  mergeDisplayAttendance,
  toggleInSet,
  type DisplayAttendanceFeed,
} from './displaySync';
import {
  watchDisplayAttendance,
  watchDisplayAttendanceTimes,
  type DisplayAttendanceTimes,
} from './firebaseAttendance';
import { studentName } from './studentName';
import { useSchoolDay } from './useSchoolDay';

const { auth, firestore } = createEmulatorClient(
  'sunflower-local-display',
  cloudBuild ? browserSessionPersistence : undefined,
);
const school = doc(firestore, 'schools', localSchoolId);
const displayEmail = `display.${localSchoolId}@example.test`;
let signingIn: Promise<unknown> | undefined;
type FeedName =
  'roster' | 'attendance' | 'attendanceTimes' | 'pickups' | 'estimates';
const noFeeds: ReadonlySet<FeedName> = new Set();
const noConfirmedAttendance: DisplayAttendanceFeed = {
  records: {},
  confirmed: new Set(),
};
const noAttendanceTimes: ReadonlyMap<string, DisplayAttendanceTimes> =
  new Map();

function ConfirmedAbsentName({ id, displayName }: DisplayChild) {
  const [name, setName] = useState<string>();

  useEffect(() => {
    setName(undefined);
    return onSnapshot(
      doc(school, 'students', id),
      { includeMetadataChanges: true },
      (snapshot) => {
        const data = snapshot.data();
        const fullName = data?.displayName;
        // The screen uses the preferred (display) name; the English name is
        // the fallback when no preferred name was entered.
        setName(
          !snapshot.metadata.fromCache && typeof fullName === 'string'
            ? studentName(fullName, data?.preferredName)
            : undefined,
        );
      },
      () => setName(undefined),
    );
  }, [id]);

  return name ?? displayName;
}

function connectDisplayAccount() {
  if (cloudBuild) {
    return auth.currentUser
      ? Promise.resolve()
      : Promise.reject(new Error('Display sign-in required.'));
  }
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
  if (!cloudBuild) return <DisplayBoard />;
  return (
    <EmulatorAccountAccess auth={auth} role="display">
      {(uid, _email, _name, signOutButton) => (
        <DisplayMembership key={uid} uid={uid} signOutButton={signOutButton} />
      )}
    </EmulatorAccountAccess>
  );
}

function DisplayMembership({
  uid,
  signOutButton,
}: {
  uid: string;
  signOutButton: React.ReactNode;
}) {
  const { t } = useLocale();
  const [allowed, setAllowed] = useState<boolean>();
  useEffect(
    () =>
      onSnapshot(
        doc(school, 'members', uid),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.fromCache) return;
          const member = snapshot.data();
          setAllowed(member?.role === 'DISPLAY' && member.active === true);
        },
        () => setAllowed(false),
      ),
    [uid],
  );
  if (allowed) return <DisplayBoard signOutButton={signOutButton} />;
  return (
    <section className="panel">
      <p role="status">
        {allowed === undefined
          ? t('Checking access…', '正在检查权限…')
          : t('A display account is required.', '请使用显示屏专用账号。')}
      </p>
      {signOutButton}
    </section>
  );
}

function DisplayBoard({ signOutButton }: { signOutButton?: React.ReactNode }) {
  const day = useSchoolDay();
  const { locale } = useLocale();
  // Sound stays enabled across the midnight day change.
  const chime = useArrivalChime();
  const speech = useArrivalSpeech(locale);
  return (
    <DayDisplayRoster
      key={day}
      signOutButton={signOutButton}
      day={day}
      chimeStatus={chime.status}
      onToggleChime={chime.toggle}
      playChime={chime.play}
      speechStatus={speech.status}
      onToggleSpeech={speech.toggle}
      announceArrivals={speech.announce}
      stopSpeech={speech.stop}
    />
  );
}

function DayDisplayRoster({
  signOutButton,
  day,
  chimeStatus,
  onToggleChime,
  playChime,
  speechStatus,
  onToggleSpeech,
  announceArrivals,
  stopSpeech,
}: {
  signOutButton?: React.ReactNode;
  day: string;
  chimeStatus: ArrivalChimeStatus;
  onToggleChime: () => void;
  playChime: (tune?: ChimeTune) => number;
  speechStatus: ArrivalSpeechStatus;
  onToggleSpeech: () => void;
  announceArrivals: (
    arrivals: readonly ArrivalAnnouncement[],
    afterMs?: number,
  ) => void;
  stopSpeech: () => void;
}) {
  const { t, displayTheme, w } = useLocale();
  const online = useBrowserOnline();
  // Each feed keeps its last server-confirmed value while offline.
  const [students, setStudents] = useState<{ id: string; label: string }[]>();
  const [attendance, setAttendance] = useState(noConfirmedAttendance);
  const [attendanceTimes, setAttendanceTimes] =
    useState<ReadonlyMap<string, DisplayAttendanceTimes>>();
  const [pickups, setPickups] = useState<ActivePickup[]>();
  const [estimates, setEstimates] =
    useState<ReadonlyMap<string, DisplayPickupEstimate>>();
  // Drop-off estimates (owner, 2026-12-27); a read failure just hides them.
  const [dropoffs, setDropoffs] = useState<ReadonlyMap<string, DropoffTime>>();
  const [offlineFeeds, setOfflineFeeds] = useState(noFeeds);
  const [failedFeeds, setFailedFeeds] = useState(noFeeds);
  const [attempt, setAttempt] = useState(0);
  const [tracker] = useState(createArrivalChimeTracker);
  const [dropoffTracker] = useState(createDropoffChimeTracker);
  // Read inside the feed callbacks, which keep their first render's state.
  const labels = useRef<ReadonlyMap<string, string>>(new Map());
  const arrived = useRef<ReadonlySet<string>>(new Set());
  const stale = !online || offlineFeeds.size > 0;
  const [staleSince, setStaleSince] = useState<number>();
  const absenceWindow = useAbsenceWindow(
    school,
    day,
    connectDisplayAccount,
    attempt,
  );
  const studentIdsKey = students
    ?.map(({ id }) => id)
    .sort()
    .join('/');

  useEffect(() => {
    setStaleSince(stale ? Date.now() : undefined);
  }, [stale]);

  useEffect(() => {
    labels.current = new Map(students?.map(({ id, label }) => [id, label]));
  }, [students]);

  function markOffline(name: FeedName, offline: boolean) {
    setOfflineFeeds((current) => toggleInSet(current, name, offline));
  }

  function markFailed(name: FeedName) {
    setFailedFeeds((current) => toggleInSet(current, name, true));
  }

  function reconnect() {
    setFailedFeeds(noFeeds);
    setAttempt((current) => current + 1);
  }

  useEffect(() => {
    let mounted = true;
    let stopRoster: (() => void) | undefined;
    let stopPickups: (() => void) | undefined;
    let stopEstimates: (() => void) | undefined;
    let stopDropoffs: (() => void) | undefined;
    // A new subscription's first snapshot is a baseline, never a new arrival.
    tracker.pause();
    dropoffTracker.pause();
    // Expected times already read; undefined until a confirmed baseline.
    let announcedEstimates: Map<string, number> | undefined;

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
            markOffline('roster', snapshot.metadata.fromCache);
            if (snapshot.metadata.fromCache) return;
            setStudents(
              snapshot.docs
                .flatMap((record) => {
                  const { label } = record.data();
                  return typeof label === 'string'
                    ? [{ id: record.id, label }]
                    : [];
                })
                .sort((a, b) => a.label.localeCompare(b.label)),
            );
          },
          () => {
            if (mounted) markFailed('roster');
          },
        );
        stopPickups = watchActivePickups(
          school,
          day,
          (active) => {
            if (!mounted) return;
            markOffline('pickups', active === undefined);
            if (active === undefined) {
              tracker.pause();
              stopSpeech();
              return;
            }
            setPickups(active);
            arrived.current = new Set(active.map(({ studentId }) => studentId));
            const fresh = new Set(tracker.update(active));
            if (fresh.size > 0) {
              // The announcement starts once the tune has played.
              const tuneSeconds = playChime();
              announceArrivals(
                active
                  .filter(({ requestId }) => fresh.has(requestId))
                  .map(({ label, relationship }) => ({ label, relationship })),
                tuneSeconds * 1000,
              );
            }
          },
          () => {
            if (!mounted) return;
            tracker.pause();
            stopSpeech();
            markFailed('pickups');
          },
        );
        stopDropoffs = watchDropoffTimes(
          school,
          day,
          (values) => {
            if (!mounted) return;
            setDropoffs(values);
            if (!values) {
              dropoffTracker.pause();
              return;
            }
            // A parent at the door for drop-off (owner, 2026-12-29): the
            // morning tune, then the voice, as pickup arrivals ring the
            // school bell. A child without a display label is not read out.
            const fresh = dropoffTracker.update(values);
            if (fresh.length > 0) {
              const tuneSeconds = playChime('dropoff');
              const arrivals = fresh.flatMap((studentId) => {
                const label = labels.current.get(studentId);
                const time = values.get(studentId);
                return label === undefined || !time
                  ? []
                  : [
                      {
                        label,
                        relationship: time.relationship,
                        dropoff: true as const,
                      },
                    ];
              });
              if (arrivals.length > 0)
                announceArrivals(arrivals, tuneSeconds * 1000);
            }
          },
          () => {
            if (!mounted) return;
            dropoffTracker.pause();
            setDropoffs(undefined);
          },
        );
        stopEstimates = watchDisplayPickupEstimates(
          school,
          day,
          (values) => {
            if (!mounted) return;
            markOffline('estimates', values === undefined);
            if (!values) {
              // After a gap the next confirmed snapshot is a new baseline.
              announcedEstimates = undefined;
              return;
            }
            setEstimates(values);
            if (announcedEstimates) {
              const onTheWay = estimateAnnouncements(
                announcedEstimates,
                values,
                labels.current,
                arrived.current,
                Date.now(),
              );
              if (onTheWay.length > 0) announceArrivals(onTheWay);
            }
            announcedEstimates = new Map(
              [...values].map(([studentId, { expectedAt }]) => [
                studentId,
                expectedAt.getTime(),
              ]),
            );
          },
          () => {
            if (mounted) markFailed('estimates');
          },
        );
      })
      .catch(() => {
        if (mounted) markFailed('roster');
      });
    return () => {
      mounted = false;
      stopRoster?.();
      stopPickups?.();
      stopEstimates?.();
      stopDropoffs?.();
      tracker.pause();
      dropoffTracker.pause();
      stopSpeech();
      for (const name of ['roster', 'pickups', 'estimates'] as const)
        markOffline(name, false);
    };
  }, [
    attempt,
    day,
    playChime,
    announceArrivals,
    stopSpeech,
    tracker,
    dropoffTracker,
  ]);

  useEffect(() => {
    if (studentIdsKey === undefined) return;
    const ids = studentIdsKey ? studentIdsKey.split('/') : [];
    if (ids.length === 0) {
      setAttendanceTimes(noAttendanceTimes);
      return;
    }
    let frame: number | undefined;
    let stopTimes: (() => void) | undefined;
    const everConfirmed = new Set<string>();
    function publishAttendance(update: DisplayAttendanceFeed) {
      for (const id of update.confirmed) everConfirmed.add(id);
      // In progressive mode a student only loses confirmation when its listener goes offline.
      markOffline(
        'attendance',
        [...everConfirmed].some((id) => !update.confirmed.has(id)),
      );
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      // Several confirmed students can arrive together. Render their updates in one frame.
      frame = window.requestAnimationFrame(() => {
        setAttendance((previous) => mergeDisplayAttendance(previous, update));
        if (update.confirmed.size > 0 && !stopTimes) {
          stopTimes = watchDisplayAttendanceTimes(
            school,
            day,
            ids,
            (records) => {
              markOffline('attendanceTimes', records === undefined);
              if (records) setAttendanceTimes(records);
            },
            () => markFailed('attendanceTimes'),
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
      () => markFailed('attendance'),
      { progressive: true },
    );
    return () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      stopAttendance();
      stopTimes?.();
      markOffline('attendance', false);
      markOffline('attendanceTimes', false);
    };
  }, [studentIdsKey, day, attempt]);

  if (students === undefined) {
    return (
      <section
        className="tv-attendance tv-roster-only"
        data-theme={displayTheme}
        aria-labelledby="tv-roster-heading"
      >
        <h1 id="tv-roster-heading">{w('tvAttendance')}</h1>
        {signOutButton}
        {failedFeeds.has('roster') ? (
          <div className="family-panel">
            <p role="alert">
              {t(
                'The read-only attendance board could not connect. Check your connection and try again.',
                '无法连接只读出勤看板，请检查网络后重试。',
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
            {online
              ? t(
                  'Connecting to the read-only attendance board…',
                  '正在连接只读出勤看板…',
                )
              : t(
                  'This device is offline. The attendance board will connect when the network returns.',
                  '此设备目前离线，网络恢复后会自动连接出勤看板。',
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
  const active = pickups ?? [];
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
      ? [
          {
            child,
            arrivedAt: pickup.arrivedAt,
            relationship: pickup.relationship,
          },
        ]
      : [];
  });
  const activeIds = new Set(active.map(({ studentId }) => studentId));
  const availableEstimates = estimates && pickups ? estimates : [];
  const upcoming = [...availableEstimates].flatMap(([id, estimate]) => {
    const child = childById.get(id);
    return child && !activeIds.has(id) && !attendanceRecords[id]?.clockOut
      ? [{ child, ...estimate }]
      : [];
  });
  const loading =
    roster.some(({ id }) => !confirmed.has(id)) ||
    attendanceTimes === undefined ||
    pickups === undefined ||
    estimates === undefined;

  return (
    <AttendanceDisplay
      signOutButton={signOutButton}
      roster={roster}
      records={attendanceRecords}
      arrivals={arrivals}
      upcoming={upcoming}
      attendanceTimes={attendanceTimes ?? noAttendanceTimes}
      confirmedAttendance={confirmed}
      syncStatus={
        failedFeeds.size > 0 ? 'failed' : loading ? 'loading' : undefined
      }
      staleSince={stale ? (staleSince ?? Date.now()) : undefined}
      onReconnect={reconnect}
      absenceWindow={absenceWindow}
      dropoffs={dropoffs}
      chime={{ status: chimeStatus, onToggle: onToggleChime }}
      speech={{ status: speechStatus, onToggle: onToggleSpeech }}
      renderAbsentName={
        !loading && !stale && failedFeeds.size === 0
          ? (child) => <ConfirmedAbsentName {...child} />
          : undefined
      }
    />
  );
}
