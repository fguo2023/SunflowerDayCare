import { signInWithEmailAndPassword } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { DeviceClock } from '../../app/DeviceClock';
import { LanguageToggle, useLocale } from '../../app/locale';
import {
  createEmulatorClient,
  demoEmulatorPassword,
  localSchoolId,
} from '../../config/firebaseEmulator';
import { watchDisplayPickupEstimates } from '../pickup/firebasePickupEstimates';
import { SchoolTime } from '../pickup/SchoolTime';
import {
  formatPickupCountdown,
  pickupSecondsRemaining,
} from '../pickup/schoolPickupTime';
import { usePickupClock } from '../pickup/usePickupClock';
import { useSchoolDay } from './useSchoolDay';

const { auth, firestore } = createEmulatorClient('sunflower-local-display');
const school = doc(firestore, 'schools', localSchoolId);

export default function EmulatorDisplayRoster() {
  const { t } = useLocale();
  const [students, setStudents] = useState<
    { id: string; label: string }[] | 'offline' | 'failed'
  >('offline');
  const [feed, setFeed] = useState<{
    day: string;
    estimates: ReadonlyMap<string, Date> | 'offline' | 'failed';
  }>();
  const [attempt, setAttempt] = useState(0);
  const day = useSchoolDay();
  const now = usePickupClock();
  const estimates = feed?.day === day ? feed.estimates : 'offline';

  function reconnect() {
    setStudents('offline');
    setFeed(undefined);
    setAttempt((current) => current + 1);
  }

  useEffect(() => {
    let mounted = true;
    let stopRoster: (() => void) | undefined;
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
        stopEstimates = watchDisplayPickupEstimates(
          school,
          day,
          (values) => {
            if (mounted) setFeed({ day, estimates: values ?? 'offline' });
          },
          () => {
            if (mounted) setFeed({ day, estimates: 'failed' });
          },
        );
      })
      .catch(fail);
    return () => {
      mounted = false;
      stopRoster?.();
      stopEstimates?.();
    };
  }, [attempt, day]);

  const rows = Array.isArray(students)
    ? students
        .map((student) => ({
          ...student,
          expectedAt:
            typeof estimates === 'string'
              ? undefined
              : estimates.get(student.id),
        }))
        .sort(
          (a, b) =>
            (a.expectedAt?.getTime() ?? Number.MAX_SAFE_INTEGER) -
              (b.expectedAt?.getTime() ?? Number.MAX_SAFE_INTEGER) ||
            a.label.localeCompare(b.label),
        )
    : [];

  return (
    <section
      className="tv-attendance tv-roster-only"
      aria-labelledby="tv-roster-heading"
    >
      <header className="tv-attendance-heading">
        <h1 id="tv-roster-heading">{t('Student roster', '学生名册')}</h1>
        <div className="tv-header-tools">
          <DeviceClock />
          <LanguageToggle />
        </div>
      </header>
      {students === 'failed' ? (
        <div className="family-panel">
          <p role="alert">
            {t(
              'The local roster could not connect. Check that Firebase and the demo data are running.',
              '无法连接本机名册，请检查 Firebase 模拟器是否运行以及演示数据是否已导入。',
            )}
          </p>
          <div className="board-links">
            <button
              className="secondary-button"
              type="button"
              onClick={reconnect}
            >
              {t('Reconnect', '重新连接')}
            </button>
          </div>
        </div>
      ) : students === 'offline' ? (
        <p role="status">
          {t('Waiting for the roster connection…', '正在连接学生名册…')}
        </p>
      ) : (
        <>
          {estimates === 'offline' && (
            <p role="status">
              {t('Connecting to pickup countdowns…', '正在连接接领倒计时…')}
            </p>
          )}
          {estimates === 'failed' && (
            <div className="board-links">
              <p role="alert">
                {t('Pickup countdowns could not load.', '无法读取接领倒计时。')}
              </p>
              <button
                className="secondary-button"
                type="button"
                onClick={reconnect}
              >
                {t('Reconnect', '重新连接')}
              </button>
            </div>
          )}
          {rows.length > 0 ? (
            <ul
              className="tv-roster"
              aria-label={t('Student roster', '学生名册')}
            >
              {rows.map(({ id, label, expectedAt }) => {
                const remaining = expectedAt
                  ? pickupSecondsRemaining(expectedAt, now)
                  : 0;
                return (
                  <li
                    className="tv-student"
                    key={id}
                    data-estimated={expectedAt ? 'true' : undefined}
                  >
                    <strong className="tv-student-name">{label}</strong>
                    {expectedAt && (
                      <div
                        className="tv-pickup-detail tv-pickup-estimate"
                        data-due={remaining === 0}
                      >
                        <span className="tv-expected-time">
                          <span>
                            {remaining === 0
                              ? t('Time reached', '预计时间已到')
                              : t('Expected', '预计到园')}
                          </span>
                          <SchoolTime at={expectedAt} shortZone />
                        </span>
                        <strong
                          className="tv-countdown"
                          role="timer"
                          aria-label={t(
                            `Time remaining for ${label}`,
                            `${label} 的接领倒计时`,
                          )}
                        >
                          {formatPickupCountdown(remaining)}
                        </strong>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>{t('No students on the roster.', '学生名册为空。')}</p>
          )}
        </>
      )}
    </section>
  );
}
