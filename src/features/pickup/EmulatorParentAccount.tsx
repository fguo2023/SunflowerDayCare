import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { useMatch } from 'react-router';
import { useLocale } from '../../app/locale';
import { watchSchoolPickupLocation } from '../admin/schoolAddress';
import type { PickupLocation } from './pickupLocation';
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
  watchOwnPickupEstimates,
  watchPickupEstimate,
  type PickupEstimate,
} from './firebasePickupEstimates';
import {
  cancelPickupArrival,
  hasPickupReopened,
  parentPickupStatus,
  PickupAlreadyHandledError,
  submitPickupArrival,
  submitPickupEstimate,
  watchParentPickupStates,
  watchSharedPickup,
  type ParentPickupState,
  type SharedPickup,
} from './firebasePickupRequests';
import {
  saveParentAccount,
  submitParentApplication,
  watchParentChildren,
  type FamilyChild,
} from './parentAccountData';
import { watchParentContact, type ParentContact } from './parentContact';
import { PhoneInput } from './PhoneInput';
import { ParentView, createFamilyChild } from './PickupDemo';
import type { ParentPickupActionStatus, ParentPickupChild } from './PickupDemo';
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
          const fields = new FormData(event.currentTarget);
          const name = String(fields.get('name') ?? '').trim();
          if (!name || status === 'sending') return;
          setStatus('sending');
          try {
            await submitParentApplication(school, uid, name, email, {
              email: String(fields.get('contactEmail') ?? '').trim(),
              phone: String(fields.get('phone') ?? '').trim(),
            });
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
        <label className="family-field">
          {t('Contact email (optional)', '联系邮箱（选填）')}
          <input
            name="contactEmail"
            type="email"
            maxLength={254}
            autoComplete="email"
          />
        </label>
        <label className="family-field">
          {t('Phone number (required)', '联系电话（必填）')}
          <PhoneInput required />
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
  const [contact, setContact] = useState<ParentContact | null>();
  const [contactFailed, setContactFailed] = useState(false);
  const [children, setChildren] = useState<FamilyChild[]>();
  const [pickupLocation, setPickupLocation] = useState<PickupLocation>();
  const [pickupStates, setPickupStates] =
    useState<ReadonlyMap<string, ParentPickupState>>();
  const [estimates, setEstimates] =
    useState<ReadonlyMap<string, PickupEstimate | null>>();
  const [ownEstimateIds, setOwnEstimateIds] = useState<ReadonlySet<string>>();
  const [sharedPickups, setSharedPickups] = useState<
    ReadonlyMap<string, SharedPickup>
  >(new Map());
  const [attendance, setAttendance] = useState<DemoAttendance>();
  const [reopenedRequests, setReopenedRequests] = useState<
    ReadonlyMap<string, string>
  >(new Map());
  const [failed, setFailed] = useState(false);
  const [pickupActions, setPickupActions] = useState(
    () => new Map<string, ParentPickupActionStatus>(),
  );
  const saving = useRef(new Set<string>());
  const studentIdsKey = children
    ?.map(({ id }) => id)
    .sort()
    .join('/');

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
    const stopContact = watchParentContact(school, uid, setContact, () => {
      setContact(null);
      setContactFailed(true);
    });
    const stopAddress = watchSchoolPickupLocation(
      school,
      setPickupLocation,
      fail,
    );
    return () => {
      stopProfile();
      stopChildren();
      stopContact();
      stopAddress();
    };
  }, [uid]);

  useEffect(() => {
    setPickupStates(undefined);
    setOwnEstimateIds(undefined);
    const stopPickupStates = watchParentPickupStates(
      school,
      uid,
      day,
      setPickupStates,
      () => setFailed(true),
    );
    const stopOwners = watchOwnPickupEstimates(
      school,
      day,
      uid,
      setOwnEstimateIds,
      () => setOwnEstimateIds(undefined),
    );
    return () => {
      stopPickupStates();
      stopOwners();
    };
  }, [day, uid]);

  useEffect(() => {
    setEstimates(undefined);
    setAttendance(undefined);
    setSharedPickups(new Map());
    if (studentIdsKey === undefined) return;
    const studentIds = studentIdsKey ? studentIdsKey.split('/') : [];
    const estimateValues = new Map<string, PickupEstimate | null>();
    const shared = new Map<string, SharedPickup>();
    if (studentIds.length === 0) setEstimates(estimateValues);
    const stopEstimates = studentIds.map((id) =>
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
    const stopSharedPickups = studentIds.map((id) =>
      watchSharedPickup(school, day, id, (pickup) => {
        if (pickup) shared.set(id, pickup);
        else if (!shared.delete(id)) return;
        setSharedPickups(new Map(shared));
      }),
    );
    const stopAttendance = watchDisplayAttendance(
      school,
      day,
      studentIds,
      setAttendance,
      () => setFailed(true),
    );
    return () => {
      stopEstimates.forEach((stop) => stop());
      stopSharedPickups.forEach((stop) => stop());
      stopAttendance();
    };
  }, [studentIdsKey, day]);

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
    contact === undefined ||
    pickupLocation === undefined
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
    const shared = sharedPickups.get(id);
    return [
      {
        child,
        status: parentPickupStatus(
          pickup,
          attendance[id],
          reopenedRequests.get(id),
        ),
        pickupTime: estimates.get(id)?.expectedAt ?? null,
        otherGuardianPickup:
          shared && shared.requestId !== pickup?.requestId
            ? shared.status
            : undefined,
        actionStatus: pickupActions.get(`${day}/${id}`),
      },
    ];
  });

  async function perform(
    studentId: string,
    action: () => Promise<unknown>,
    updatesCountdown = false,
  ) {
    const key = `${day}/${studentId}`;
    if (saving.current.has(key)) return;
    const setStatus = (status: ParentPickupActionStatus) =>
      setPickupActions((current) => new Map(current).set(key, status));
    const shared = sharedPickups.get(studentId);
    if (
      (shared &&
        shared.requestId !== pickupStates?.get(studentId)?.requestId) ||
      (updatesCountdown &&
        estimates?.get(studentId)?.claimed &&
        ownEstimateIds &&
        !ownEstimateIds.has(studentId))
    ) {
      setStatus('already-handled');
      return;
    }
    saving.current.add(key);
    setStatus('saving');
    const wait = window.setTimeout(() => setStatus('waiting'), 3_000);
    try {
      await action();
      setStatus('saved');
    } catch (error) {
      setStatus(
        error instanceof PickupAlreadyHandledError
          ? 'already-handled'
          : 'failed',
      );
    } finally {
      window.clearTimeout(wait);
      saving.current.delete(key);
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
      {contactFailed && (
        <p role="alert">
          {t(
            'Contact details are unavailable. Check the emulator rules and connection.',
            '无法读取联系方式，请检查模拟器规则和连接。',
          )}
        </p>
      )}
      <ParentView
        familyChildren={demoChildren}
        pickupChildren={pickupChildren}
        pickupLocation={pickupLocation}
        profile={
          !contactFailed && profile
            ? {
                ...profile,
                email: contact?.email ?? profile.email,
                phone: contact?.phone ?? '',
              }
            : undefined
        }
        showProfileInitially={profileRoute !== null}
        profileServerBacked
        onSaveProfile={(details) => saveParentAccount(school, uid, details)}
        onArrive={(child) =>
          void perform(child.id, () =>
            submitPickupArrival(school, day, child.id, uid),
          )
        }
        onCancel={(childId) =>
          void perform(childId, () => {
            const requestId = pickupStates.get(childId)?.requestId;
            if (!requestId) throw new Error('The arrival is no longer active.');
            return cancelPickupArrival(school, childId, requestId, uid);
          })
        }
        maxPickupMinutes={maximumPickupMinutes}
        onSavePickupTime={(child, _time, minutes) =>
          void perform(
            child.id,
            () => submitPickupEstimate(school, day, child.id, uid, minutes),
            true,
          )
        }
      />
    </>
  );
}
