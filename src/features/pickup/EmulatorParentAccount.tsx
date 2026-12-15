import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { useMatch } from 'react-router';
import { useLocale } from '../../app/locale';
import { watchSchoolAddress } from '../admin/schoolAddress';
import {
  emulatorBrowser,
  localSchoolId,
} from '../../config/firebaseEmulatorBrowser';
import EmulatorAccountAccess from './EmulatorAccountAccess';
import type { DemoAttendance } from '../attendance/demoAttendance';
import { watchDisplayAttendance } from '../attendance/firebaseAttendance';
import { useSchoolDay } from '../attendance/useSchoolDay';
import {
  maximumPickupMinutes,
  submitPickupEstimate,
  watchPickupEstimate,
} from './firebasePickupEstimates';
import {
  cancelPickupArrival,
  hasPickupReopened,
  parentPickupStatus,
  replaceArrivalWithEstimate,
  reportPickupCollected,
  submitPickupArrival,
  watchParentPickupStates,
  type ParentPickupState,
} from './firebasePickupRequests';
import {
  saveParentAccount,
  submitParentApplication,
  watchParentChildren,
  type FamilyChild,
} from './parentAccountData';
import { ParentView, createFamilyChild } from './PickupDemo';
import type { ParentPickupChild } from './PickupDemo';
import type { ParentProfileDetails } from './ParentProfile';

const db = emulatorBrowser.firestore;
const school = doc(db, 'schools', localSchoolId);

export default function EmulatorParentAccount() {
  return (
    <EmulatorAccountAccess role="parent">
      {(uid, email, displayName) => (
        <ParentHome
          key={uid}
          uid={uid}
          email={email}
          displayName={displayName}
        />
      )}
    </EmulatorAccountAccess>
  );
}

function ParentHome({
  uid,
  email,
  displayName,
}: {
  uid: string;
  email: string;
  displayName: string | null;
}) {
  const { t } = useLocale();
  const [membership, setMembership] = useState<'parent' | 'other' | 'none'>();
  const [application, setApplication] = useState<
    'pending' | 'linked' | 'none'
  >();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const fail = () => setFailed(true);
    const stopMembership = onSnapshot(
      doc(school, 'members', uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        const member = snapshot.data();
        setMembership(
          snapshot.metadata.fromCache
            ? undefined
            : member?.active === true && member.role === 'PARENT'
              ? 'parent'
              : member
                ? 'other'
                : 'none',
        );
      },
      fail,
    );
    const stopApplication = onSnapshot(
      doc(school, 'parentApplications', uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        const status = snapshot.data()?.status;
        setApplication(
          snapshot.metadata.fromCache
            ? undefined
            : status === 'pending' || status === 'linked'
              ? status
              : 'none',
        );
      },
      fail,
    );
    return () => {
      stopMembership();
      stopApplication();
    };
  }, [uid, attempt]);

  if (failed) {
    return (
      <section className="panel family-panel">
        <p role="alert">
          {t(
            'Could not load access. Check the emulator connection.',
            '无法读取账号权限，请检查模拟器连接。',
          )}
        </p>
        <div className="board-links">
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setFailed(false);
              setMembership(undefined);
              setApplication(undefined);
              setAttempt((current) => current + 1);
            }}
          >
            {t('Retry', '重试')}
          </button>
        </div>
      </section>
    );
  }
  if (!membership || !application) {
    return (
      <p role="status">{t('Checking school access…', '正在检查园所权限…')}</p>
    );
  }
  if (membership === 'parent')
    return <ParentChildren uid={uid} email={email} />;
  if (membership === 'other' || application === 'linked') {
    return (
      <p role="status">
        {t(
          'This account has no active parent access. Contact the school.',
          '此账号没有有效的家长权限，请联系园方。',
        )}
      </p>
    );
  }
  if (application === 'pending') {
    return (
      <section className="panel family-panel">
        <h2>
          {t('Waiting for the school to link children', '等待园方关联孩子')}
        </h2>
        <p role="status">
          {t(
            'The school has received your application. Show the administrator this application number when they confirm your account.',
            '园方已收到您的申请。请在管理员核验身份时出示此申请编号。',
          )}
        </p>
        <p className="application-number">
          {t('Application number', '申请编号')} <strong>{uid}</strong>
        </p>
      </section>
    );
  }
  const registrationName = displayName?.trim() ?? '';
  return (
    <ParentApplication
      uid={uid}
      email={email}
      registrationName={registrationName.length <= 100 ? registrationName : ''}
    />
  );
}

function ParentApplication({
  uid,
  email,
  registrationName,
}: {
  uid: string;
  email: string;
  registrationName: string;
}) {
  const { t } = useLocale();
  const [status, setStatus] = useState<'sending' | 'failed'>();

  useEffect(() => {
    if (!registrationName) return;
    let active = true;
    void submitParentApplication(school, uid, registrationName, email).catch(
      () => {
        if (active) setStatus('failed');
      },
    );
    return () => {
      active = false;
    };
  }, [uid, email, registrationName]);

  if (registrationName && status === undefined) {
    return (
      <p role="status">
        {t(
          'Sending your application to the school…',
          '正在向园方提交关联申请…',
        )}
      </p>
    );
  }

  return (
    <section className="panel family-panel">
      <h2>{t('Request a child link', '申请关联孩子')}</h2>
      <p>
        {t(
          'The school administrator will receive your name and login email in the admin dashboard.',
          '您的姓名和登录邮箱会出现在管理员的待审核列表。',
        )}
      </p>
      <form
        className="family-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const name = String(
            new FormData(event.currentTarget).get('name') ?? '',
          ).trim();
          if (!name || status === 'sending') return;
          setStatus('sending');
          try {
            await submitParentApplication(school, uid, name, email);
          } catch {
            setStatus('failed');
          }
        }}
      >
        <label className="family-field">
          {t('Name (required)', '姓名（必填）')}
          <input
            name="name"
            autoComplete="name"
            maxLength={100}
            required
            pattern=".*\S.*"
            defaultValue={registrationName}
          />
        </label>
        <label className="family-field">
          {t('Login email', '登录邮箱')}
          <input type="email" value={email} readOnly />
        </label>
        <button
          className="primary-button"
          disabled={status === 'sending'}
          type="submit"
        >
          {status === 'sending'
            ? t('Submitting…', '正在提交…')
            : t('Submit to school', '提交给园方')}
        </button>
        {status === 'failed' && (
          <p role="alert">
            {t(
              'Could not submit the application. Please try again.',
              '无法提交申请，请重试。',
            )}
          </p>
        )}
      </form>
    </section>
  );
}

function ParentChildren({ uid, email }: { uid: string; email: string }) {
  const { t } = useLocale();
  const profileRoute = useMatch('/profile');
  const day = useSchoolDay();
  const [profile, setProfile] = useState<ParentProfileDetails>();
  const [children, setChildren] = useState<FamilyChild[]>();
  const [schoolAddress, setSchoolAddress] = useState<string>();
  const [pickupStates, setPickupStates] =
    useState<ReadonlyMap<string, ParentPickupState>>();
  const [estimates, setEstimates] =
    useState<ReadonlyMap<string, Date | null>>();
  const [attendance, setAttendance] = useState<DemoAttendance>();
  const [reopenedRequests, setReopenedRequests] = useState<
    ReadonlyMap<string, string>
  >(new Map());
  const [failed, setFailed] = useState(false);
  const [actionStatus, setActionStatus] = useState<
    'saving' | 'saved' | 'failed'
  >();
  const saving = useRef(false);

  useEffect(() => {
    const fail = () => setFailed(true);
    const stopProfile = onSnapshot(
      doc(db, 'users', uid),
      { includeMetadataChanges: true },
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        const data = snapshot.metadata.fromCache ? undefined : snapshot.data();
        setProfile(
          data
            ? { name: data.displayName ?? '', email: data.contactEmail ?? '' }
            : undefined,
        );
      },
      fail,
    );
    const stopChildren = watchParentChildren(school, uid, setChildren, fail);
    const stopAddress = watchSchoolAddress(school, setSchoolAddress, fail);
    return () => {
      stopProfile();
      stopChildren();
      stopAddress();
    };
  }, [uid]);

  useEffect(() => {
    if (!children) return;
    setPickupStates(undefined);
    setEstimates(undefined);
    setAttendance(undefined);
    const stopStates = watchParentPickupStates(
      school,
      uid,
      day,
      setPickupStates,
      () => setFailed(true),
    );
    const estimateValues = new Map<string, Date | null>();
    if (children.length === 0) setEstimates(estimateValues);
    const stopEstimates = children.map(({ id }) =>
      watchPickupEstimate(
        school,
        day,
        id,
        (time) => {
          if (time === undefined) return;
          estimateValues.set(id, time);
          setEstimates(new Map(estimateValues));
        },
        () => setFailed(true),
      ),
    );
    const stopAttendance = watchDisplayAttendance(
      school,
      day,
      children.map(({ id }) => id),
      setAttendance,
      () => setFailed(true),
    );
    return () => {
      stopStates();
      stopEstimates.forEach((stop) => stop());
      stopAttendance();
    };
  }, [children, day, uid]);

  useEffect(() => {
    let active = true;
    setReopenedRequests(new Map());
    if (!pickupStates || !attendance) return;
    const candidates = [...pickupStates].flatMap(([studentId, pickup]) => {
      const record = attendance[studentId];
      return pickup.status === 'completed' &&
        pickup.requestId &&
        record?.clockInAt !== undefined &&
        !record.clockOut
        ? [{ studentId, requestId: pickup.requestId }]
        : [];
    });
    void Promise.all(
      candidates.map(async ({ studentId, requestId }) => ({
        studentId,
        requestId,
        reopened: await hasPickupReopened(school, day, studentId, requestId),
      })),
    )
      .then((results) => {
        if (active) {
          setReopenedRequests(
            new Map(
              results
                .filter(({ reopened }) => reopened)
                .map(({ studentId, requestId }) => [studentId, requestId]),
            ),
          );
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [pickupStates, attendance, day]);

  if (failed) {
    return (
      <p role="alert">
        {t(
          'Could not load authorized children. Refresh this page to try again.',
          '无法读取获授权的孩子，请刷新页面重试。',
        )}
      </p>
    );
  }
  if (
    !children ||
    !pickupStates ||
    !estimates ||
    !attendance ||
    schoolAddress === undefined
  ) {
    return (
      <p role="status">
        {t(
          'Connecting to your children and today’s pickup status…',
          '正在连接已关联孩子和今日接领状态…',
        )}
      </p>
    );
  }

  const demoChildren = children.map((child) => {
    const [firstName = '', ...lastNames] = child.name.trim().split(/\s+/);
    return createFamilyChild(child.id, {
      firstName,
      lastName: lastNames.join(' '),
      classroom: '',
    });
  });
  const studentsById = new Map(demoChildren.map((child) => [child.id, child]));
  const pickupChildren = children.flatMap<ParentPickupChild>(({ id }) => {
    const child = studentsById.get(id);
    if (!child) return [];
    const pickup = pickupStates.get(id);
    return [
      {
        child,
        status: parentPickupStatus(
          pickup,
          attendance[id],
          reopenedRequests.get(id),
        ),
        pickupTime: estimates.get(id) ?? null,
      },
    ];
  });

  async function perform(action: () => Promise<unknown>) {
    if (saving.current) return;
    saving.current = true;
    setActionStatus('saving');
    try {
      await action();
      setActionStatus('saved');
    } catch {
      setActionStatus('failed');
    } finally {
      saving.current = false;
    }
  }

  return (
    <>
      {profile && (
        <>
          <p className="pickup-status">
            {t('Signed in as', '登录账号')} {email}
          </p>
        </>
      )}
      <ParentView
        familyChildren={demoChildren}
        pickupChildren={pickupChildren}
        schoolAddress={schoolAddress}
        profile={profile}
        showProfileInitially={profileRoute !== null}
        profileServerBacked
        onSaveProfile={(details) => saveParentAccount(db, uid, details)}
        onArrive={(child) =>
          void perform(() =>
            submitPickupArrival(school, day, child.id, child.name, uid),
          )
        }
        onCollected={(childId) =>
          void perform(() => {
            const child = studentsById.get(childId);
            if (!child) throw new Error('The student is not authorized.');
            return reportPickupCollected(
              school,
              day,
              child.id,
              child.name,
              uid,
            );
          })
        }
        onCancel={(childId) =>
          void perform(() => {
            const requestId = pickupStates.get(childId)?.requestId;
            if (!requestId) throw new Error('The arrival is no longer active.');
            return cancelPickupArrival(school, childId, requestId, uid);
          })
        }
        onSavePickupTime={(child, time) =>
          void perform(() => {
            const minutes = Math.min(
              maximumPickupMinutes,
              Math.max(1, Math.ceil((time.getTime() - Date.now()) / 60_000)),
            );
            const pickup = pickupStates.get(child.id);
            if (pickup?.status === 'arrived' && pickup.requestId) {
              return replaceArrivalWithEstimate(
                school,
                day,
                child.id,
                pickup.requestId,
                uid,
                minutes,
              );
            }
            return submitPickupEstimate(school, day, child.id, minutes);
          })
        }
      />
      {actionStatus === 'saving' && (
        <p role="status">{t('Saving pickup update…', '正在保存接领更新…')}</p>
      )}
      {actionStatus === 'saved' && (
        <p role="status">
          {t(
            'The school service confirmed your pickup update.',
            '园所服务已确认接领更新。',
          )}
        </p>
      )}
      {actionStatus === 'failed' && (
        <p role="alert">
          {t(
            'The pickup update was not confirmed. Check the current status before trying again.',
            '接领更新未获确认，请先检查当前状态再重试。',
          )}
        </p>
      )}
    </>
  );
}
