import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMatch } from 'react-router';
import { useLocale } from '../../app/locale';
import { watchSchoolPickupLocation } from '../admin/schoolAddress';
import { watchOpeningTime } from '../admin/schoolOpeningTime';
import { hoursOnDay } from '../admin/schoolCalendar';
import { watchChildOnDayList } from '../attendance/studentPrograms';
import type { SchoolHours } from '../admin/openingTime';
import type { PickupLocation } from './pickupLocation';
import {
  emulatorBrowser,
  localSchoolId,
} from '../../config/firebaseEmulatorBrowser';
import EmulatorAccountAccess from './EmulatorAccountAccess';
import { maxChildNamesLength } from './parentRegistration';
import { ParentConnectionStatus } from './ParentConnectionStatus';
import {
  canConfirmPickup,
  type DemoAttendance,
} from '../attendance/demoAttendance';
import { watchDisplayAttendance } from '../attendance/firebaseAttendance';
import { watchChildOnLeave } from '../attendance/studentLeaves';
import { watchChildPickupReady } from '../attendance/pickupReady';
import {
  cancelDropoffEstimate,
  saveDropoffMessage,
  submitDropoffEstimate,
  watchChildDropoffEstimate,
  type ParentDropoff,
} from './dropoffEstimates';
import type { MessageReceipt } from './privateMessages';
import { useAttendanceLock } from '../attendance/useAttendanceLock';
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
  watchOwnRelationships,
  watchParentChildren,
  type FamilyChild,
} from './parentAccountData';
import { watchParentContact, type ParentContact } from './parentContact';
import { PhoneInput } from './PhoneInput';
import { savePickupMessage, watchChildPickupMessage } from './pickupMessages';
import { ParentView, createFamilyChild } from './PickupDemo';
import type { ParentPickupActionStatus, ParentPickupChild } from './PickupDemo';
import type { ParentProfileDetails } from './ParentProfile';
import { useMessageNotifications } from '../../app/messageNotifications';
import { ParentBoard } from '../board/BoardViews';
import { useNotificationBell } from '../../app/MessageNotificationToggle';
import { useTodayClosingInHeader } from '../../app/TodayClosing';
import { ParentPasswordChange } from './ParentPasswordChange';
import {
  relationshipComplete,
  type RelationshipChoice,
} from './guardianRelationship';
import { RelationshipFields } from './RelationshipFields';

const db = emulatorBrowser.firestore;
const school = doc(db, 'schools', localSchoolId);

export default function EmulatorParentAccount() {
  return (
    <EmulatorAccountAccess role="parent">
      {(uid, email, displayName, signOutButton) => (
        <ParentHome
          key={uid}
          uid={uid}
          email={email}
          displayName={displayName}
          signOutButton={signOutButton}
        />
      )}
    </EmulatorAccountAccess>
  );
}

function ParentHome({
  uid,
  email,
  displayName,
  signOutButton,
}: {
  uid: string;
  email: string;
  displayName: string | null;
  signOutButton: ReactNode;
}) {
  const { t, w } = useLocale();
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
      <ParentAccessFallback signOutButton={signOutButton}>
        <section className="panel family-panel">
          <p role="alert">
            {t(
              'Could not load access. Check your connection.',
              '无法读取账号权限，请检查网络连接。',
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
      </ParentAccessFallback>
    );
  }
  if (!membership || !application) {
    return (
      <ParentAccessFallback signOutButton={signOutButton}>
        <ParentConnectionStatus>
          {t('Checking school access…', '正在检查园所权限…')}
        </ParentConnectionStatus>
      </ParentAccessFallback>
    );
  }
  if (membership === 'parent')
    return (
      <ParentChildren uid={uid} email={email} signOutButton={signOutButton} />
    );
  if (membership === 'other' || application === 'linked') {
    return (
      <ParentAccessFallback signOutButton={signOutButton}>
        <p role="status">
          {t(
            'This account has no active parent access. Contact the school.',
            '此账号没有有效的家长权限，请联系园方。',
          )}
        </p>
      </ParentAccessFallback>
    );
  }
  if (application === 'pending') {
    return (
      <ParentAccessFallback signOutButton={signOutButton}>
        <section className="panel family-panel">
          <h2>{w('waitingLink')}</h2>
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
      </ParentAccessFallback>
    );
  }
  const registrationName = displayName?.trim() ?? '';
  return (
    <ParentAccessFallback signOutButton={signOutButton}>
      <ParentApplication
        uid={uid}
        email={email}
        registrationName={
          registrationName.length <= 100 ? registrationName : ''
        }
      />
    </ParentAccessFallback>
  );
}

function ParentAccessFallback({
  children,
  signOutButton,
}: {
  children: ReactNode;
  signOutButton: ReactNode;
}) {
  return (
    <>
      {children}
      <div className="board-links">{signOutButton}</div>
    </>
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
  const { t, w } = useLocale();
  const [status, setStatus] = useState<'sending' | 'failed'>();
  const [relationship, setRelationship] = useState<RelationshipChoice>();

  return (
    <section className="panel family-panel">
      <h2>{w('requestLink')}</h2>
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
          const childNames = String(fields.get('childNames') ?? '').trim();
          if (
            !name ||
            !childNames ||
            status === 'sending' ||
            !relationship ||
            !relationshipComplete(relationship)
          )
            return;
          setStatus('sending');
          try {
            await submitParentApplication(
              school,
              uid,
              name,
              email,
              {
                email: String(fields.get('contactEmail') ?? '').trim(),
                phone: String(fields.get('phone') ?? '').trim(),
              },
              relationship,
              { childNames },
            );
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
        <RelationshipFields
          value={relationship}
          onChange={setRelationship}
          disabled={status === 'sending'}
        />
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
          {t('Phone number (optional)', '联系电话（选填）')}
          <PhoneInput />
        </label>
        <label className="family-field">
          {t('Your children’s names (required)', '孩子姓名（必填）')}
          <input
            name="childNames"
            maxLength={maxChildNamesLength}
            autoComplete="off"
            required
            pattern=".*\S.*"
          />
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

function ParentChildren({
  uid,
  email,
  signOutButton,
}: {
  uid: string;
  email: string;
  signOutButton: ReactNode;
}) {
  const { t } = useLocale();
  const profileRoute = useMatch('/profile');
  const day = useSchoolDay();
  const pickupLock = useAttendanceLock(school, day);
  const [profile, setProfile] = useState<ParentProfileDetails>();
  const [contact, setContact] = useState<ParentContact | null>();
  const [contactFailed, setContactFailed] = useState(false);
  const [children, setChildren] = useState<FamilyChild[]>();
  const [relationships, setRelationships] = useState<
    ReadonlyMap<string, RelationshipChoice>
  >(new Map());
  const [pickupLocation, setPickupLocation] = useState<PickupLocation>();
  const [schoolHours, setSchoolHours] = useState<SchoolHours>();
  useTodayClosingInHeader(schoolHours);
  const [schoolHoursFailed, setSchoolHoursFailed] = useState(false);
  const [pickupStates, setPickupStates] =
    useState<ReadonlyMap<string, ParentPickupState>>();
  const [estimates, setEstimates] =
    useState<ReadonlyMap<string, PickupEstimate | null>>();
  const [ownEstimateIds, setOwnEstimateIds] = useState<ReadonlySet<string>>();
  const [sharedPickups, setSharedPickups] = useState<
    ReadonlyMap<string, SharedPickup>
  >(new Map());
  const [attendance, setAttendance] = useState<DemoAttendance>();
  // Ready for pickup and the drop-off estimate (owner, 2026-12-27): only
  // what the server confirmed; a read failure just leaves them out.
  const [readyTimes, setReadyTimes] = useState<ReadonlyMap<string, number>>(
    new Map(),
  );
  const [dropoffEstimates, setDropoffEstimates] = useState<
    ReadonlyMap<string, ParentDropoff>
  >(new Map());
  const [pickupMessages, setPickupMessages] = useState<
    ReadonlyMap<string, MessageReceipt>
  >(new Map());
  // Replies and ready marks count as new only after each was first heard.
  const [updatesHeard, setUpdatesHeard] = useState(false);
  const [onLeave, setOnLeave] = useState<ReadonlyMap<string, boolean>>();
  // On a closure day only listed children come (owner, 2026-12-31).
  const [listedToday, setListedToday] = useState<ReadonlyMap<string, boolean>>(
    new Map(),
  );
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
    const stopHours = watchOpeningTime(
      school,
      (hours) => {
        setSchoolHours(hours);
        setSchoolHoursFailed(hours === undefined);
      },
      () => {
        setSchoolHours(undefined);
        setSchoolHoursFailed(true);
      },
    );
    return () => {
      stopProfile();
      stopChildren();
      stopContact();
      stopAddress();
      stopHours();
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
    setRelationships(new Map());
    if (!studentIdsKey) return;
    return watchOwnRelationships(
      school,
      uid,
      studentIdsKey.split('/'),
      setRelationships,
    );
  }, [uid, studentIdsKey]);

  useEffect(() => {
    setEstimates(undefined);
    setAttendance(undefined);
    setOnLeave(undefined);
    setSharedPickups(new Map());
    setReadyTimes(new Map());
    setDropoffEstimates(new Map());
    setPickupMessages(new Map());
    if (studentIdsKey === undefined) return;
    const studentIds = studentIdsKey ? studentIdsKey.split('/') : [];
    // Shown only once every child's leave has been heard from the server.
    const leaveValues = new Map<string, boolean>();
    if (studentIds.length === 0) setOnLeave(leaveValues);
    const stopLeaves = studentIds.map((id) =>
      watchChildOnLeave(
        school,
        id,
        day,
        (value) => {
          leaveValues.set(id, value);
          if (leaveValues.size === studentIds.length)
            setOnLeave(new Map(leaveValues));
        },
        () => setFailed(true),
      ),
    );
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
    const heard = new Set<string>();
    setUpdatesHeard(studentIds.length === 0);
    function hear(key: string) {
      heard.add(key);
      if (heard.size === studentIds.length * 3) setUpdatesHeard(true);
    }
    const ready = new Map<string, number>();
    const stopReady = studentIds.map((id) =>
      watchChildPickupReady(
        school,
        day,
        id,
        (at) => {
          if (at !== undefined) hear(`ready/${id}`);
          if (typeof at === 'number') ready.set(id, at);
          else if (!ready.delete(id)) return;
          setReadyTimes(new Map(ready));
        },
        () => {
          hear(`ready/${id}`);
          if (ready.delete(id)) setReadyTimes(new Map(ready));
        },
      ),
    );
    const dropoffs = new Map<string, ParentDropoff>();
    const stopDropoffs = studentIds.map((id) =>
      watchChildDropoffEstimate(
        school,
        day,
        id,
        (estimate) => {
          if (estimate !== undefined) hear(`dropoff/${id}`);
          if (estimate) dropoffs.set(id, estimate);
          else if (!dropoffs.delete(id)) return;
          setDropoffEstimates(new Map(dropoffs));
        },
        () => {
          hear(`dropoff/${id}`);
          if (dropoffs.delete(id)) setDropoffEstimates(new Map(dropoffs));
        },
      ),
    );
    const messages = new Map<string, MessageReceipt>();
    const stopMessages = studentIds.map((id) =>
      watchChildPickupMessage(
        school,
        day,
        id,
        (message) => {
          if (message !== undefined) hear(`pickup/${id}`);
          if (message) messages.set(id, message);
          else if (!messages.delete(id)) return;
          setPickupMessages(new Map(messages));
        },
        () => {
          hear(`pickup/${id}`);
          if (messages.delete(id)) setPickupMessages(new Map(messages));
        },
      ),
    );
    const listed = new Map<string, boolean>();
    setListedToday(new Map());
    const stopListed = studentIds.map((id) =>
      watchChildOnDayList(
        school,
        day,
        id,
        (value) => {
          if (value === undefined) return;
          listed.set(id, value);
          setListedToday(new Map(listed));
        },
        // Unknown: the server still refuses an unlisted child.
        () => undefined,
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
      stopLeaves.forEach((stop) => stop());
      stopSharedPickups.forEach((stop) => stop());
      stopReady.forEach((stop) => stop());
      stopDropoffs.forEach((stop) => stop());
      stopMessages.forEach((stop) => stop());
      stopListed.forEach((stop) => stop());
      stopAttendance();
    };
  }, [studentIdsKey, day, uid]);

  // The header bell (owner, 2026-12-28): a new reply from the school, or a
  // child marked ready for pickup, notifies without names or text.
  const notifyOn = useNotificationBell(uid, 'parent');
  useMessageNotifications(
    notifyOn,
    'ready',
    updatesHeard
      ? [...readyTimes].map(([id, at]) => `${id}\n${at}`)
      : undefined,
    '/parent',
  );
  useMessageNotifications(
    notifyOn,
    'reply',
    updatesHeard
      ? [
          ...[...dropoffEstimates].flatMap(([id, { receipt }]) =>
            receipt?.reply ? [`dropoff\n${id}\n${receipt.submittedAt}`] : [],
          ),
          ...[...pickupMessages].flatMap(([id, receipt]) =>
            receipt.reply ? [`pickup\n${id}\n${receipt.submittedAt}`] : [],
          ),
        ]
      : undefined,
    '/parent',
  );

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
      <ParentAccessFallback signOutButton={signOutButton}>
        <p role="alert">
          {t(
            'Could not load authorized children. Refresh this page to try again.',
            '无法读取获授权的孩子，请刷新页面重试。',
          )}
        </p>
      </ParentAccessFallback>
    );
  }
  if (
    !children ||
    !pickupStates ||
    !estimates ||
    !attendance ||
    !onLeave ||
    contact === undefined ||
    pickupLocation === undefined
  ) {
    return (
      <ParentAccessFallback signOutButton={signOutButton}>
        <ParentConnectionStatus>
          {t(
            'Connecting to your children and today’s pickup status…',
            '正在连接已关联孩子和今日接领状态…',
          )}
        </ParentConnectionStatus>
      </ParentAccessFallback>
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
  const closedToday = hoursOnDay(schoolHours, day)?.closed;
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
        actionStatus: pickupActions.get(`${day}/${id}/pickup`),
        dropoffActionStatus: pickupActions.get(`${day}/${id}/dropoff`),
        inSchool: canConfirmPickup(attendance[id]),
        onLeave: onLeave.get(id) === true,
        notListedOnClosure:
          closedToday !== undefined && listedToday.get(id) === false
            ? closedToday
            : undefined,
        awaitingCheckIn: attendance[id] === undefined,
        readyAt: readyTimes.get(id),
        dropoff: dropoffEstimates.get(id),
        pickupMessage: pickupMessages.get(id),
      },
    ];
  });

  async function perform(
    studentId: string,
    action: () => Promise<unknown>,
    phase: 'dropoff' | 'pickup',
    updatesCountdown = false,
  ) {
    const key = `${day}/${studentId}`;
    if (pickupLock || saving.current.has(key)) return;
    const setStatus = (status: ParentPickupActionStatus) =>
      setPickupActions((current) =>
        new Map(current).set(`${key}/${phase}`, status),
      );
    const shared = sharedPickups.get(studentId);
    if (
      (phase === 'pickup' &&
        shared &&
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
      {contactFailed && (
        <p role="alert">
          {t(
            'Contact details are unavailable. Check your access and connection.',
            '无法读取联系方式，请检查账号权限和网络连接。',
          )}
        </p>
      )}
      {schoolHoursFailed && (
        <p role="alert">
          {t(
            'School hours are unavailable, so closing reminders cannot be shown.',
            '无法读取园所时间，因此无法显示关园提醒。',
          )}
        </p>
      )}
      <ParentView
        familyChildren={demoChildren}
        pickupChildren={pickupChildren}
        pickupLock={pickupLock}
        pickupLocation={pickupLocation}
        schoolHours={schoolHours}
        accountActions={signOutButton}
        signedInEmail={email}
        linkedChildren={children.map((child) => ({
          ...child,
          relationship: relationships.get(child.id),
        }))}
        passwordChange={(onSaved) => (
          <ParentPasswordChange onSaved={onSaved} auth={emulatorBrowser.auth} />
        )}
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
        onArrive={(child, phase) => {
          // Paused on a leave day, or a closure day the child is not listed
          // for; the card hides the button too.
          if (
            onLeave.get(child.id) ||
            pickupChildren.find((entry) => entry.child.id === child.id)
              ?.notListedOnClosure !== undefined
          )
            return;
          void perform(
            child.id,
            () =>
              phase === 'dropoff'
                ? submitDropoffEstimate(school, day, child.id, uid, 'arrived')
                : submitPickupArrival(school, day, child.id, uid),
            phase,
          );
        }}
        onCancel={(childId, phase) =>
          void perform(
            childId,
            () => {
              if (phase === 'dropoff')
                return cancelDropoffEstimate(school, day, childId);
              const requestId = pickupStates.get(childId)?.requestId;
              if (!requestId)
                throw new Error('The arrival is no longer active.');
              return cancelPickupArrival(school, childId, requestId, uid);
            },
            phase,
          )
        }
        maxPickupMinutes={maximumPickupMinutes}
        onSendDropoff={(child, minutes) =>
          submitDropoffEstimate(school, day, child.id, uid, minutes)
        }
        onSaveDropoffMessage={(id, estimate, message, adminOnly) =>
          saveDropoffMessage(school, day, id, uid, estimate, message, adminOnly)
        }
        onSavePickupMessage={(id, expected, message, adminOnly) =>
          savePickupMessage(school, day, id, uid, expected, message, adminOnly)
        }
        onCancelDropoff={(childId) =>
          cancelDropoffEstimate(school, day, childId)
        }
        onSavePickupTime={(child, _time, minutes) =>
          !onLeave.get(child.id) &&
          void perform(
            child.id,
            () => submitPickupEstimate(school, day, child.id, uid, minutes),
            'pickup',
            true,
          )
        }
      />
      {/* Keep the family tabs and their subscriptions available on the home page. */}
      {profileRoute === null && (
        <ParentBoard
          attendanceLocked={Boolean(pickupLock)}
          notifyOn={notifyOn}
          school={school}
          uid={uid}
          today={day}
          familyChildren={children}
        />
      )}
    </>
  );
}
