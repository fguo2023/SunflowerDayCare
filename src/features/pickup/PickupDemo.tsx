import { useId, useRef, useState, type ReactNode } from 'react';
import { CurrentVersion } from '../../app/CurrentVersion';
import { useLocale } from '../../app/locale';
import parentIllustration from '../../assets/parent-hero.svg?no-inline';
import { isSchoolClosingSoon, type SchoolHours } from '../admin/openingTime';
import { hoursOnDay } from '../admin/schoolCalendar';
import { schoolDayAt } from './schoolPickupTime';
import { FamilyInfoIcon } from './FamilyHelp';
import {
  legacyRelationship,
  relationshipLabel,
  type RelationshipChoice,
} from './guardianRelationship';
import { ClockInAction } from '../attendance/ClockInAction';
import { ClockOutAction } from '../attendance/ClockOutAction';
import {
  canConfirmPickup,
  clockInChild,
  clockOutChild,
  type DemoAttendance,
} from '../attendance/demoAttendance';
import { ParentProfileForm, type ParentProfileDetails } from './ParentProfile';
import { pickupMapUrl, type PickupLocation } from './pickupLocation';
import { PickupTimePicker } from './PickupTimePicker';
import { DropoffTimePanel } from './DropoffTimePanel';
import { PickupMessageField } from './PickupMessageField';
import type { MessageReceipt } from './privateMessages';
import type { DropoffTime, ParentDropoff } from './dropoffEstimates';
import { SchoolTime } from './SchoolTime';
import {
  formatPickupCountdown,
  pickupSecondsRemaining,
} from './schoolPickupTime';
import { usePickupClock } from './usePickupClock';
import { FunTitle } from '../../app/FunTitle';
import { TodayClosingBadge } from '../../app/TodayClosing';

export type DemoChild = ChildDetails & {
  id: string;
  name: string;
  displayName: string;
  initials: string;
};

export type ChildDetails = {
  firstName: string;
  lastName: string;
  classroom: string;
  preferredName?: string;
};

export function createFamilyChild(
  id: string,
  { firstName, lastName, classroom, preferredName }: ChildDetails,
): DemoChild {
  const name =
    preferredName?.trim() || [firstName, lastName].filter(Boolean).join(' ');
  const [shownFirst = '', ...shownLast] = name.split(/\s+/);
  const firstInitial = Array.from(shownFirst)[0]?.toUpperCase() ?? '';
  const lastInitial =
    Array.from(shownLast[shownLast.length - 1] ?? '')[0]?.toUpperCase() ?? '';
  return {
    id,
    firstName,
    lastName,
    name,
    displayName: lastInitial ? `${shownFirst} ${lastInitial}.` : shownFirst,
    initials: `${firstInitial}${lastInitial}`,
    classroom,
  };
}

export type DemoPickup = {
  child: DemoChild;
  arrivedAt: Date;
  status: 'arrived' | 'cancelled' | 'completed';
  guardianId?: string;
  /** Who reported the arrival: staff see both, the display the relationship. */
  relationship?: RelationshipChoice;
  guardianName?: string;
};

export type DemoPickupPlan = {
  child: DemoChild;
  relationship?: RelationshipChoice;
  expectedAt: Date;
  guardianId?: string;
};

export type DemoDropoff = Pick<DropoffTime, 'expectedAt' | 'arrived'>;
export type DemoPickupState = {
  dropoffs?: Record<string, DemoDropoff | undefined>;
  pickups: DemoPickup[];
  pickupPlans: DemoPickupPlan[];
};

export function rescheduleDemoPickup(
  state: DemoPickupState,
  child: DemoChild,
  expectedAt: Date,
  guardianId?: string,
): DemoPickupState {
  const arrival = state.pickups.find((pickup) => pickup.child.id === child.id);
  const plan = state.pickupPlans.find((entry) => entry.child.id === child.id);
  if (
    arrival?.status === 'completed' ||
    (guardianId &&
      ((arrival?.status === 'arrived' &&
        arrival.guardianId &&
        arrival.guardianId !== guardianId) ||
        (plan?.guardianId && plan.guardianId !== guardianId)))
  ) {
    return state;
  }

  return {
    ...state,
    pickups: state.pickups.filter((pickup) => pickup.child.id !== child.id),
    pickupPlans: [
      ...state.pickupPlans.filter((plan) => plan.child.id !== child.id),
      { child, expectedAt, ...(guardianId && { guardianId }) },
    ],
  };
}

export function resolveDemoPickup(
  state: DemoPickupState,
  childId: string,
  status: 'cancelled' | 'completed',
): DemoPickupState {
  const arrival = state.pickups.find(
    (pickup) => pickup.child.id === childId && pickup.status === 'arrived',
  );
  if (!arrival) return state;

  return {
    ...state,
    pickups: state.pickups.map((pickup) =>
      pickup === arrival ? { ...pickup, status } : pickup,
    ),
  };
}

export const familyChild = createFamilyChild('avery', {
  firstName: 'Avery',
  lastName: 'Lane',
  classroom: 'Sunflower Room',
});

const otherChild = createFamilyChild('rowan', {
  firstName: 'Rowan',
  lastName: 'Park',
  classroom: 'Clover Room',
});

const expectedChild = createFamilyChild('casey', {
  firstName: 'Casey',
  lastName: 'Rivers',
  classroom: 'Sunflower Room',
});

const additionalStudents = [
  ['blair', 'Blair', 'Oak'],
  ['finley', 'Finley', 'Brooks'],
  ['harper', 'Harper', 'Shaw'],
  ['indigo', 'Indigo', 'Quinn'],
  ['jules', 'Jules', 'Bell'],
  ['kai', 'Kai', 'Vale'],
  ['lennon', 'Lennon', 'Fox'],
  ['morgan', 'Morgan', 'Stone'],
  ['river', 'River', 'Keen'],
] as const;

export const staffDemoChildren = [
  otherChild,
  expectedChild,
  ...additionalStudents.map(([id, firstName, lastName]) =>
    createFamilyChild(id, { firstName, lastName, classroom: 'Clover Room' }),
  ),
];

export function createDemoAttendance(): DemoAttendance {
  const now = Date.now();
  const checkedInAt = now - 90 * 60_000;
  const pickedUpAt = now - 20 * 60_000;
  let records: DemoAttendance = {};

  for (const id of [
    otherChild.id,
    expectedChild.id,
    'blair',
    'finley',
    'harper',
    'indigo',
    'jules',
    'kai',
  ]) {
    records = clockInChild(records, id, checkedInAt);
  }
  for (const id of ['jules', 'kai']) {
    records = clockOutChild(records, id, pickedUpAt);
  }
  return records;
}

export function createDemoPickupPlans(): DemoPickupPlan[] {
  const minutesByChild = new Map([
    [expectedChild.id, 12],
    ['finley', 7],
    ['harper', 3],
  ]);
  const nextMinute = Math.ceil(Date.now() / 60_000) * 60_000;
  return staffDemoChildren.flatMap((child) => {
    const minutes = minutesByChild.get(child.id);
    return minutes === undefined
      ? []
      : [{ child, expectedAt: new Date(nextMinute + minutes * 60_000) }];
  });
}

export function createDemoPickups(): DemoPickup[] {
  return [
    {
      child: otherChild,
      arrivedAt: new Date(Date.now() - 180_000),
      status: 'arrived',
    },
  ];
}

function ChildIdentity({
  child,
  headingId,
  badge,
}: {
  child: DemoChild;
  headingId: string;
  badge?: ReactNode;
}) {
  return (
    <div className="child-identity">
      <span className="child-initials" aria-hidden="true">
        {child.initials}
      </span>
      <div>
        <div className="child-identity-name">
          <h2 id={headingId}>{child.name}</h2>
          {badge}
        </div>
        {child.classroom && <p>{child.classroom}</p>}
      </div>
    </div>
  );
}

const pickupMessages = {
  arrived: ['Arrival registered.', '已登记到达。'],
  cancelled: ['Arrival cancelled.', '已取消到达登记。'],
  completed: ['Pickup completed.', '已完成接领。'],
  collected: ['Awaiting staff confirmation.', '等待工作人员确认接领。'],
} as const;

export type ParentPickupActionStatus =
  'saving' | 'waiting' | 'saved' | 'failed' | 'already-handled';

const pickupActionMessages = {
  saving: ['Saving pickup update…', '正在保存接领更新…'],
  waiting: [
    'Still waiting for school confirmation. You can keep choosing a time.',
    '仍在等园所确认。期间可以继续选择时间。',
  ],
  saved: [
    'The school service confirmed your pickup update.',
    '园所服务已确认接领更新。',
  ],
  'already-handled': [
    'A pickup update already exists. The original stays in effect.',
    '已有接领安排，原登记继续有效。',
  ],
  failed: [
    'The pickup update was not confirmed. Check the current status before trying again.',
    '接领更新未获确认，请先检查当前状态再重试。',
  ],
} as const;

type ArrivalPhase = 'dropoff' | 'pickup';

const dropoffActionMessages = {
  saving: ['Saving drop-off update…', '正在保存送园登记…'],
  waiting: ['Waiting for confirmation…', '正在等待园所确认…'],
  saved: ['Drop-off updated.', '送园登记已更新。'],
  failed: [
    'Drop-off update not confirmed. Check the current status and retry.',
    '送园登记未获确认，请检查当前状态后重试。',
  ],
  'already-handled': [
    'Another guardian has an active pickup. Check its status first.',
    '另一位家长已有接园登记，请先核对状态。',
  ],
} as const;

export type ParentPickupChild = {
  child: DemoChild;
  status: keyof typeof pickupMessages | undefined;
  pickupTime: Date | null;
  actionStatus?: ParentPickupActionStatus;
  dropoffActionStatus?: ParentPickupActionStatus;
  otherGuardianPickup?: 'arrived' | 'reported';
  inSchool?: boolean;
  /** On leave today: pickup pauses until staff end or cancel the leave. */
  onLeave?: boolean;
  /**
   * Today's closure name when the school is closed and the child is not on
   * the day's list: no drop-off or pickup (owner, 2026-12-31).
   */
  notListedOnClosure?: string;
  /** Not checked in yet today, so a drop-off estimate can be sent. */
  awaitingCheckIn?: boolean;
  /** When staff marked the child ready for pickup, if they did. */
  readyAt?: number;
  /** The drop-off estimate the server holds, if any. */
  dropoff?: ParentDropoff;
  /** Today's pickup message the server holds, if any. */
  pickupMessage?: MessageReceipt;
};

function pickupRequested({
  status,
  otherGuardianPickup,
  pickupTime,
}: Pick<ParentPickupChild, 'status' | 'otherGuardianPickup' | 'pickupTime'>) {
  return (
    status === 'arrived' ||
    status === 'collected' ||
    Boolean(otherGuardianPickup || pickupTime)
  );
}

function ParentPickupCard({
  phase,
  child,
  status,
  pickupTime,
  pickupLock,
  onArrive,
  onCancel,
  onSavePickupTime,
  actionStatus: pickupActionStatus,
  dropoffActionStatus,
  otherGuardianPickup,
  inSchool,
  onLeave,
  notListedOnClosure,
  maxMinutes,
  closingSoon,
  awaitingCheckIn,
  dropoff,
  onSaveDropoffMessage,
  onSendDropoff,
  onCancelDropoff,
  pickupMessage,
  onSavePickupMessage,
}: ParentPickupChild & {
  phase: ArrivalPhase;
  pickupLock?: 'checking' | 'locked' | 'error';
  onSavePickupMessage?: (
    expected: MessageReceipt | undefined,
    message: string,
    adminOnly?: boolean,
  ) => Promise<void>;
  onArrive: (phase: ArrivalPhase) => void;
  onCancel: (phase: ArrivalPhase) => void;
  onSavePickupTime: (time: Date, minutes: number) => void;
  maxMinutes?: number;
  closingSoon: boolean;
  onSendDropoff?: (minutes: number) => Promise<void>;
  onSaveDropoffMessage?: (
    estimate: ParentDropoff | undefined,
    message: string,
    adminOnly?: boolean,
  ) => Promise<void>;
  onCancelDropoff?: () => Promise<void>;
}) {
  const { t, localize, w } = useLocale();
  const childHeadingId = useId();
  // Only "checked in" is shown, as a tag beside the name, not a line of
  // its own (owner, 2026-12-30).
  const checkedInBadge = inSchool && status !== 'completed' && (
    <span className="parent-checkin-badge" role="status">
      {t('Checked in', '已签到')}
    </span>
  );
  if (pickupLock)
    return (
      <section className="panel parent-panel" aria-labelledby={childHeadingId}>
        <header className="parent-child-heading">
          <ChildIdentity
            child={child}
            headingId={childHeadingId}
            badge={checkedInBadge}
          />
        </header>
        <p
          className="pickup-status"
          role={pickupLock === 'error' ? 'alert' : 'status'}
        >
          {pickupLock === 'checking'
            ? t('Checking today’s attendance…', '正在核对今日出勤…')
            : pickupLock === 'error'
              ? t(
                  'Cannot verify today’s attendance. Refresh before sending an update.',
                  '无法核实今日出勤状态，请刷新后再操作。',
                )
              : t(
                  'Today’s attendance has been archived. Drop-off and pickup are closed. Please contact the school if needed.',
                  '今日出勤已归档，送园和接园登记已关闭。如需协助，请联系园方。',
                )}
        </p>
        {status && (
          <p className="pickup-status">{localize(pickupMessages[status])}</p>
        )}
        {dropoff?.receipt?.reply && <p>{dropoff.receipt.reply}</p>}
        {pickupMessage?.reply && <p>{pickupMessage.reply}</p>}
      </section>
    );
  // An arrival already sent can still be cancelled on a leave day.
  const pausedForLeave = Boolean(onLeave) && status !== 'arrived';
  // Not on a closure day's list and not in school: nothing to send, but an
  // arrival already sent can still be cancelled.
  const closedForChild =
    notListedOnClosure !== undefined &&
    Boolean(awaitingCheckIn) &&
    status !== 'arrived';
  const pickup = phase === 'pickup';
  const canUpdatePickup =
    pickup &&
    status !== 'completed' &&
    status !== 'collected' &&
    !pausedForLeave &&
    !closedForChild;
  const hasPickup = pickupRequested({
    status,
    otherGuardianPickup,
    pickupTime,
  });
  const canDropoff =
    !pickup &&
    awaitingCheckIn &&
    !onLeave &&
    !closedForChild &&
    status !== 'completed' &&
    !hasPickup;
  const busy = [pickupActionStatus, dropoffActionStatus].some(
    (value) => value === 'saving' || value === 'waiting',
  );
  const actionStatus = pickup ? pickupActionStatus : dropoffActionStatus;
  const arrivedForDropoff = !pickup && dropoff?.arrived;
  const actionMessages =
    phase === 'dropoff' ? dropoffActionMessages : pickupActionMessages;
  // No "Ready when you arrive." line before anything is sent (owner,
  // 2026-12-30).
  const pickupStatusText =
    otherGuardianPickup === 'arrived'
      ? t('Another caregiver has arrived.', '另一位家长已登记到达。')
      : otherGuardianPickup === 'reported'
        ? localize(pickupMessages.collected)
        : status
          ? localize(pickupMessages[status])
          : pausedForLeave
            ? t('Pickup is paused today.', '今天暂停接送登记。')
            : undefined;

  return (
    <section
      className="panel parent-panel"
      aria-labelledby={childHeadingId}
      aria-busy={busy}
    >
      <header className="parent-child-heading">
        <ChildIdentity
          child={child}
          headingId={childHeadingId}
          badge={checkedInBadge}
        />
        {(canUpdatePickup ||
          canDropoff ||
          (arrivedForDropoff && awaitingCheckIn)) && (
          <div className="board-links">
            {(pickup && status === 'arrived') || arrivedForDropoff ? (
              <button
                className="secondary-button"
                type="button"
                onClick={() => onCancel(phase)}
                disabled={busy}
              >
                {arrivedForDropoff
                  ? t('Cancel drop-off arrival', '取消送园到达')
                  : t('Cancel arrival', '取消到达登记')}
              </button>
            ) : (
              <button
                className="primary-button"
                type="button"
                onClick={() => onArrive(phase)}
                disabled={busy}
              >
                {w('imHere')}
              </button>
            )}
          </div>
        )}
      </header>
      {pausedForLeave && (
        <p className="leave-pickup-notice" role="status">
          {t(
            `${child.name} is on leave today. To pick up ${child.name}, ask an administrator to cancel the leave or record an early return.`,
            `${child.name}今天已请假。如需接送孩子，请联系管理员取消请假，或登记孩子提前返园。`,
          )}
        </p>
      )}
      {closedForChild && !pausedForLeave && (
        <p className="leave-pickup-notice" role="status">
          {t(
            `The school is closed today (${notListedOnClosure}) and ${child.name} is not on today’s list, so drop-off and pickup are unavailable. Please contact the school if ${child.name} needs to come.`,
            `今天园所闭园（${notListedOnClosure}），${child.name}不在今天的名单上，不能登记送园和接园。如需入园，请联系园方。`,
          )}
        </p>
      )}
      {pickup && closingSoon && inSchool && !pausedForLeave && (
        <p className="closing-reminder" role="status">
          {canUpdatePickup
            ? t(
                `The school closes in 10 minutes or less. Please pick up ${child.name} soon, or choose your estimated arrival time below.`,
                `园所将在 10 分钟内关闭，请尽快接走 ${child.name}，或在下方选择预计到园时间。`,
              )
            : t(
                `The school closes in 10 minutes or less. Please contact the school about ${child.name}.`,
                `园所将在 10 分钟内关闭，请联系园所确认 ${child.name} 的接领情况。`,
              )}
        </p>
      )}
      {canDropoff && onSendDropoff && onCancelDropoff && (
        <DropoffTimePanel
          childName={child.name}
          estimate={dropoff}
          onSaveMessage={onSaveDropoffMessage}
          onSend={onSendDropoff}
          onCancel={onCancelDropoff}
        />
      )}
      {((pickup && pickupStatusText) ||
        actionStatus ||
        (awaitingCheckIn && hasPickup)) && (
        <div className="parent-actions">
          {pickup
            ? pickupStatusText && (
                <p className="pickup-status" role="status">
                  {pickupStatusText}
                </p>
              )
            : awaitingCheckIn &&
              hasPickup && (
                <p className="pickup-status">
                  {t(
                    'Pickup requested. See Pickup for details.',
                    '已登记接园，请在「接园」查看。',
                  )}
                </p>
              )}
          {actionStatus && (
            <p
              className="pickup-status"
              role={actionStatus === 'failed' ? 'alert' : 'status'}
            >
              {localize(actionMessages[actionStatus])}
            </p>
          )}
        </div>
      )}
      {canUpdatePickup && (
        <PickupTimePicker
          value={status === 'arrived' ? null : pickupTime}
          arrived={status === 'arrived'}
          onSave={onSavePickupTime}
          busy={busy}
          maxMinutes={maxMinutes}
        />
      )}
      {/* One pickup message, with or without a countdown (owner,
          2026-12-28). */}
      {canUpdatePickup && onSavePickupMessage && (
        <PickupMessageField
          saved={pickupMessage}
          onSave={onSavePickupMessage}
        />
      )}
    </section>
  );
}

export function ParentView({
  pickupLock,
  familyChildren,
  pickupChildren,
  pickupLocation,
  profile,
  onSaveProfile,
  onArrive,
  onCancel,
  onSavePickupTime,
  testParentName,
  showIllustration = true,
  showProfileInitially = false,
  profileServerBacked = false,
  maxPickupMinutes,
  schoolHours,
  accountActions,
  signedInEmail,
  linkedChildren,
  passwordChange,
  onSendDropoff,
  onSaveDropoffMessage,
  onCancelDropoff,
  onSavePickupMessage,
}: {
  /** Sends, changes or deletes a pickup message; resolves once saved. */
  onSavePickupMessage?: (
    studentId: string,
    expected: MessageReceipt | undefined,
    message: string,
    adminOnly?: boolean,
  ) => Promise<void>;
  /** Sends a drop-off estimate; resolves once the server has it. */
  onSendDropoff?: (child: DemoChild, minutes: number) => Promise<void>;
  onSaveDropoffMessage?: (
    studentId: string,
    estimate: ParentDropoff | undefined,
    message: string,
    adminOnly?: boolean,
  ) => Promise<void>;
  onCancelDropoff?: (childId: string) => Promise<void>;
  familyChildren: DemoChild[];
  pickupChildren: ParentPickupChild[];
  pickupLock?: 'checking' | 'locked' | 'error';
  pickupLocation: PickupLocation;
  profile?: ParentProfileDetails;
  onSaveProfile: (profile: ParentProfileDetails) => void;
  onArrive: (child: DemoChild, phase: ArrivalPhase) => void;
  onCancel: (childId: string, phase: ArrivalPhase) => void;
  onSavePickupTime: (child: DemoChild, time: Date, minutes: number) => void;
  testParentName?: string;
  showIllustration?: boolean;
  showProfileInitially?: boolean;
  profileServerBacked?: boolean;
  maxPickupMinutes?: number;
  schoolHours?: SchoolHours;
  accountActions?: ReactNode;
  signedInEmail?: string;
  /**
   * Linked children and how this parent is related to each, shown beside
   * the login (owner, 2026-12-29). A child without a readable link shows
   * the name alone.
   */
  linkedChildren?: readonly {
    id: string;
    name: string;
    relationship?: RelationshipChoice;
  }[];
  /** Shown in the profile panel; call onSaved once the password changed. */
  passwordChange?: (onSaved: () => void) => ReactNode;
}) {
  const { t, localize, w } = useLocale();
  const Heading = testParentName ? 'h2' : 'h1';
  const pickupHeadingId = useId();
  const [phase, setPhase] = useState<ArrivalPhase>(() =>
    pickupChildren.some(
      (child) =>
        child.awaitingCheckIn && !child.onLeave && !pickupRequested(child),
    )
      ? 'dropoff'
      : 'pickup',
  );
  const profilePanelId = useId();
  const profileHeadingId = useId();
  // The how-to sentence opens from a small tag (owner, 2026-12-30).
  const introId = useId();
  const [introOpen, setIntroOpen] = useState(false);
  const showIntro =
    !pickupLock && familyChildren.length > 0 && pickupChildren.length > 0;
  const accountEmail = (
    <p className="parent-account-email">
      {t('Signed in as', '登录账号')} {signedInEmail}
    </p>
  );
  const profileButton = useRef<HTMLButtonElement>(null);
  const [profileOpen, setProfileOpen] = useState(showProfileInitially);
  // Saving the profile or the password closes the panel (owner,
  // 2026-12-25); this says what was saved.
  const [profileNotice, setProfileNotice] = useState<'profile' | 'password'>();
  const closeProfileAfter = (saved: 'profile' | 'password') => {
    setProfileOpen(false);
    setProfileNotice(saved);
    profileButton.current?.focus();
  };
  const now = usePickupClock();
  // A closure day has no reminder; a holiday-program day uses its own hours.
  const todayHours = hoursOnDay(schoolHours, schoolDayAt(now));
  const closingSoon =
    !pickupLock && todayHours ? isSchoolClosingSoon(todayHours, now) : false;
  const allChildrenPickedUp =
    familyChildren.length > 0 &&
    familyChildren.every((child) =>
      pickupChildren.some(
        (pickup) =>
          pickup.child.id === child.id && pickup.status === 'completed',
      ),
    );

  return (
    <>
      <section
        className="pickup-hero parent-pickup-hero"
        data-illustrated={showIllustration || undefined}
        aria-labelledby={pickupHeadingId}
      >
        {/* The title, the children and the how-to tag share one row,
            wrapping on narrow screens (owner, 2026-12-30). */}
        <div className="parent-hero-title">
          <Heading id={pickupHeadingId}>
            {testParentName ?? (
              // Drop-off and pickup both live here (owner, 2026-12-28): the
              // children are the sunflower's seeds.
              <FunTitle emoji="🌻">{w('parentTitle')}</FunTitle>
            )}
          </Heading>
          {showIntro && (
            <button
              className="board-info-toggle"
              type="button"
              aria-expanded={introOpen}
              aria-controls={introId}
              onClick={() => setIntroOpen(!introOpen)}
            >
              <FamilyInfoIcon />
              <span className="visually-hidden">
                {t('How it works', '使用说明')}
              </span>
            </button>
          )}
          {/* Beside the title, so a parent sees at once whose account
            this is (owner, 2026-12-29). */}
          {linkedChildren && linkedChildren.length > 0 && (
            <ul
              className="parent-account-children"
              aria-label={t('Your children', '已关联的孩子')}
            >
              {linkedChildren.map(({ id, name, relationship }) => (
                <li key={id}>
                  <span className="parent-account-child-name">{name}</span>
                  {relationship && (
                    <span className="parent-account-relationship">
                      {relationshipLabel(relationship, localize)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        {showIntro && (
          <p id={introId} className="parent-intro" hidden={!introOpen}>
            {w('parentIntro')}
          </p>
        )}
        <div className="hero-actions parent-hero-actions">
          <TodayClosingBadge />
          <div className="board-links">
            {profile && (
              <button
                ref={profileButton}
                className="secondary-button"
                type="button"
                aria-expanded={profileOpen}
                aria-controls={profileOpen ? profilePanelId : undefined}
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setProfileNotice(undefined);
                }}
              >
                {w('profile')}
              </button>
            )}
            {accountActions}
          </div>
        </div>
        {profileNotice && !profileOpen && (
          <p className="pickup-status" role="status">
            {profileNotice === 'password'
              ? t('Password updated.', '密码已更新。')
              : profileServerBacked
                ? t('Profile saved.', '资料已保存。')
                : t(
                    'Profile saved for this preview.',
                    '资料已保存到本次预览。',
                  )}
          </p>
        )}
        {showIllustration && (
          <img
            className="parent-pickup-illustration"
            src={parentIllustration}
            width={280}
            height={250}
            alt=""
          />
        )}
        {/* Without a profile panel the login stays in the header. */}
        {signedInEmail && !profile && accountEmail}
      </section>

      {profile && profileOpen && (
        <section
          id={profilePanelId}
          className="panel family-panel"
          aria-labelledby={profileHeadingId}
        >
          <h2 id={profileHeadingId}>{w('profile')}</h2>
          {/* The login sits under Profile (owner, 2026-12-30). */}
          {signedInEmail && accountEmail}
          <ParentProfileForm
            profile={profile}
            serverBacked={profileServerBacked}
            onSave={onSaveProfile}
            onSaved={() => closeProfileAfter('profile')}
            onCancel={() => {
              setProfileOpen(false);
              profileButton.current?.focus();
            }}
          />
          {passwordChange?.(() => closeProfileAfter('password'))}
          <CurrentVersion />
        </section>
      )}

      {familyChildren.length === 0 && (
        <p className="pickup-status">
          {t(
            'Ask the school to link your child to your account.',
            '请联系园所将孩子关联到您的家长账号。',
          )}
        </p>
      )}
      {pickupChildren.length > 0 && (
        <>
          {/* Ready for pickup shows once, above the drop-off and pickup
              tabs (owner, 2026-12-31). A notice only: staff still check the
              adult in person. */}
          {!pickupLock &&
            pickupChildren.map(
              ({ child, readyAt, inSchool, onLeave, status }) =>
                readyAt !== undefined &&
                inSchool &&
                !(onLeave && status !== 'arrived') && (
                  <p
                    key={child.id}
                    className="pickup-ready-notice"
                    role="status"
                  >
                    {t(
                      `${child.name} is ready for pickup (`,
                      `${child.name}已准备好，可以来接了（`,
                    )}
                    <SchoolTime at={readyAt} />
                    {t(')', '）')}
                  </p>
                ),
            )}
          {!pickupLock && (
            <div
              className="parent-trip-tabs"
              role="group"
              aria-label={t('Drop-off or pickup', '送园或接园')}
            >
              {(['dropoff', 'pickup'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={phase === option}
                  onClick={() => setPhase(option)}
                >
                  {option === 'dropoff'
                    ? t('Drop-off', '送园')
                    : t('Pickup', '接园')}
                </button>
              ))}
            </div>
          )}
          <div className="parent-pickup-cards">
            {pickupChildren.map((pickupChild) => {
              const { child } = pickupChild;
              return (
                <ParentPickupCard
                  key={child.id}
                  {...pickupChild}
                  phase={phase}
                  pickupLock={pickupLock}
                  onArrive={(phase) => onArrive(child, phase)}
                  onCancel={(phase) => onCancel(child.id, phase)}
                  onSavePickupTime={(time, minutes) =>
                    onSavePickupTime(child, time, minutes)
                  }
                  maxMinutes={maxPickupMinutes}
                  closingSoon={closingSoon}
                  onSendDropoff={
                    onSendDropoff &&
                    ((minutes) => onSendDropoff(child, minutes))
                  }
                  onSaveDropoffMessage={
                    onSaveDropoffMessage &&
                    ((estimate, message, adminOnly) =>
                      onSaveDropoffMessage(
                        child.id,
                        estimate,
                        message,
                        adminOnly,
                      ))
                  }
                  onCancelDropoff={
                    onCancelDropoff && (() => onCancelDropoff(child.id))
                  }
                  onSavePickupMessage={
                    onSavePickupMessage &&
                    ((expected, message, adminOnly) =>
                      onSavePickupMessage(
                        child.id,
                        expected,
                        message,
                        adminOnly,
                      ))
                  }
                />
              );
            })}
          </div>
        </>
      )}
      {!pickupLock && (!pickupLocation.address || !allChildrenPickedUp) && (
        <section className="panel family-panel pickup-map-panel">
          {pickupLocation.address ? (
            <a
              className="secondary-button pickup-map-button"
              href={pickupMapUrl(
                pickupLocation.mapConfirmed
                  ? pickupLocation
                  : { address: pickupLocation.address },
                'directions',
              )}
              target="_blank"
              rel="noreferrer"
            >
              {t(
                'Check travel time in Google Maps',
                '打开 Google Maps 查看路程时间',
              )}
            </a>
          ) : (
            <p>
              {t(
                'The school has not set a pickup address. You can still enter the countdown manually.',
                '园所尚未设置接领地址，您仍可手动选择倒计时。',
              )}
            </p>
          )}
        </section>
      )}
      {/* Route help and pickup-door notes as tabs (owner, 2026-12-25):
          closed until tapped, so the phone screen stays short. */}
      <ParentInfoTabs
        tabs={[
          ...(!pickupLock && pickupLocation.address && !allChildrenPickedUp
            ? [
                {
                  id: 'route',
                  label: t('Route and location information', '路线与定位说明'),
                  content: (
                    <p>
                      {t(
                        'Open Google Maps to check the route. Google Maps may ask to use your current location. Return here to choose and confirm your countdown.',
                        '打开 Google Maps 查看路线，地图可能会请求使用您的当前位置。查看后返回这里选择并确认倒计时。',
                      )}
                    </p>
                  ),
                },
              ]
            : []),
          {
            id: 'door',
            label: t('At the pickup door', '到园接领'),
            content: (
              <>
                {pickupLocation.address && (
                  <address className="school-address">
                    {pickupLocation.address}
                  </address>
                )}
                <p>
                  {t(
                    'Staff verify the pickup person’s identity in person before releasing a child.',
                    '工作人员会当面核验接领人的身份，再交接孩子。',
                  )}
                </p>
              </>
            ),
          },
        ]}
      />
    </>
  );
}

/**
 * A row of tabs; each opens its note below, and tapping it again closes it.
 * None is open at first.
 */
function ParentInfoTabs({
  tabs,
}: {
  tabs: readonly { id: string; label: string; content: ReactNode }[];
}) {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState<string>();
  return (
    <section
      className="panel family-panel parent-info-tabs"
      aria-label={t('Pickup notes', '接领说明')}
    >
      <div className="parent-info-tab-list">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className="secondary-button parent-info-tab"
            aria-expanded={open === tab.id}
            aria-controls={`${id}-${tab.id}`}
            onClick={() => setOpen(open === tab.id ? undefined : tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          id={`${id}-${tab.id}`}
          className="parent-info-tab-panel"
          hidden={open !== tab.id}
        >
          {tab.content}
        </div>
      ))}
    </section>
  );
}

type MakeUpCheckIn = {
  ids: ReadonlySet<string>;
  onCheckIn: (childId: string, checkInAt?: number) => void;
};

type PickupClockOut = {
  records: DemoAttendance;
  onClockOut: (childId: string, makeUpCheckIn?: boolean) => void;
  allowMakeUpOnConfirm?: boolean;
  pendingActions?: ReadonlyMap<string, 'in' | 'out'>;
  confirmedClockOuts?: ReadonlyMap<string, number>;
};

function PickupCardAction({
  child,
  makeUpCheckIn,
  pickupClockOut,
  reported = false,
  expected = false,
}: {
  child: DemoChild;
  makeUpCheckIn?: MakeUpCheckIn;
  pickupClockOut?: PickupClockOut;
  reported?: boolean;
  expected?: boolean;
}) {
  const { t } = useLocale();
  const pending = pickupClockOut?.pendingActions?.get(child.id);
  if (pending) {
    return (
      <p className="pickup-status" role="status">
        {pending === 'out'
          ? t('Saving clock-out…', '正在保存签退…')
          : t('Saving check-in…', '正在保存签到…')}
      </p>
    );
  }

  const needsCheckIn = makeUpCheckIn?.ids.has(child.id) ?? false;
  const canMakeUpOnConfirm =
    expected && needsCheckIn && pickupClockOut?.allowMakeUpOnConfirm !== false;

  return (
    <>
      {pickupClockOut &&
        (canMakeUpOnConfirm ||
          canConfirmPickup(pickupClockOut.records[child.id])) && (
          <ClockOutAction
            child={child}
            makeUpCheckIn={canMakeUpOnConfirm}
            onClockOut={(id) =>
              pickupClockOut.onClockOut(id, canMakeUpOnConfirm)
            }
          >
            {t('Confirm pickup', '确认接领')}
          </ClockOutAction>
        )}
      {makeUpCheckIn && needsCheckIn && (
        <ClockInAction
          child={child}
          mode="makeup"
          pickupLabel={
            reported
              ? t(
                  `Verify ${child.name} attended and make up check-in`,
                  `核实 ${child.name} 今日到园并补签到`,
                )
              : t(
                  `Confirm ${child.name} is at school and check in`,
                  `确认 ${child.name} 在园并补签到`,
                )
          }
          onClockIn={makeUpCheckIn.onCheckIn}
        />
      )}
    </>
  );
}

function ExpectedPickupList({
  upcoming,
  makeUpCheckIn,
  pickupClockOut,
}: {
  upcoming: DemoPickupPlan[];
  makeUpCheckIn?: MakeUpCheckIn;
  pickupClockOut?: PickupClockOut;
}) {
  const { t, localize, w } = useLocale();
  const now = usePickupClock();

  return (
    <ol className="teacher-grid" role="list" aria-label={w('pickupExpected')}>
      {upcoming.map(({ child, expectedAt, relationship }) => {
        const remaining = pickupSecondsRemaining(expectedAt, now);
        return (
          <li className="pickup-card" key={child.id}>
            {/* One line: name · Expected pickup · Dad (owner, 2026-12-28). */}
            <div className="pickup-card-head">
              <h4>{child.name}</h4>
              <p className="pickup-card-guardian">
                {t('Expected pickup · ', '预计接领 · ')}
                {relationshipLabel(
                  relationship ?? legacyRelationship,
                  localize,
                )}
              </p>
            </div>
            <div
              className="pickup-card-time"
              data-phase={remaining === 0 ? 'due' : 'expected'}
            >
              <strong
                role="timer"
                aria-label={t(
                  `Time remaining for ${child.name}`,
                  `${child.name} 的接领倒计时`,
                )}
              >
                {formatPickupCountdown(remaining)}
              </strong>
              <span>
                {remaining === 0
                  ? t('Time reached', '预计时间已到')
                  : t('Expected', '预计到园')}
              </span>
              <SchoolTime at={expectedAt} shortZone />
            </div>
            <div className="pickup-card-actions">
              <PickupCardAction
                child={child}
                makeUpCheckIn={makeUpCheckIn}
                pickupClockOut={pickupClockOut}
                expected
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function PickupBoardSection({
  headingId,
  title,
  collapsible,
  children,
}: {
  headingId: string;
  title: ReactNode;
  collapsible: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const heading = <h3 id={headingId}>{title}</h3>;
  return collapsible ? (
    <details
      className="board-section board-section-collapsible"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{heading}</summary>
      {children}
    </details>
  ) : (
    <section className="board-section" aria-labelledby={headingId}>
      {heading}
      {children}
    </section>
  );
}

export function PickupBoard({
  queue,
  upcoming,
  reportedPickups = [],
  makeUpCheckIn,
  pickupClockOut,
  collapsible = false,
  subheading = false,
}: {
  queue: DemoPickup[];
  upcoming: DemoPickupPlan[];
  reportedPickups?: { child: DemoChild; reportedAt: number }[];
  makeUpCheckIn?: MakeUpCheckIn;
  pickupClockOut?: PickupClockOut;
  collapsible?: boolean;
  /** Under the 星光接园 heading of 花朵送接 (owner, 2026-12-28). */
  subheading?: boolean;
}) {
  const { t, localize, w } = useLocale();
  const Heading = subheading ? 'h3' : 'h2';
  const isPending = ({ child }: { child: DemoChild }) => {
    const record = pickupClockOut?.records[child.id];
    return (
      !record?.clockOut &&
      (record?.clockInAt === undefined ||
        pickupClockOut?.confirmedClockOuts?.get(child.id) !== record.clockInAt)
    );
  };
  const pendingArrivals = queue.filter(isPending);
  const pendingUpcoming = upcoming.filter(isPending);
  const pendingReports = reportedPickups.filter(isPending);
  return (
    <section className="pickup-board" aria-labelledby="pickup-board-heading">
      <Heading id="pickup-board-heading">{w('pickupQueue')}</Heading>
      {pendingReports.length > 0 && (
        <section
          className="board-section"
          aria-labelledby="reported-pickups-heading"
        >
          <h3 id="reported-pickups-heading">
            {t(...pickupMessages.collected)}
          </h3>
          <ol
            className="teacher-grid"
            role="list"
            aria-labelledby="reported-pickups-heading"
          >
            {pendingReports.map(({ child, reportedAt }) => (
              <li className="pickup-card" key={child.id}>
                <div className="pickup-card-head">
                  <h4>{child.name}</h4>
                </div>
                <div className="pickup-card-time" data-phase="due">
                  <span>
                    {makeUpCheckIn?.ids.has(child.id)
                      ? t('Needs check-in', '待补签到')
                      : t('Awaiting clock-out', '待签退')}
                  </span>
                  <SchoolTime at={reportedAt} shortZone />
                </div>
                <div className="pickup-card-actions">
                  <PickupCardAction
                    child={child}
                    makeUpCheckIn={makeUpCheckIn}
                    pickupClockOut={pickupClockOut}
                    reported
                  />
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
      <PickupBoardSection
        headingId="arrivals-heading"
        collapsible={collapsible}
        title={
          <>
            {w('pickupArrived')}{' '}
            <span className="queue-count">{pendingArrivals.length}</span>
          </>
        }
      >
        {pendingArrivals.length > 0 && (
          <ol
            className="teacher-grid"
            role="list"
            aria-label={t('Pickup arrivals', '接领人到达名单')}
          >
            {pendingArrivals.map(
              ({ child, arrivedAt, relationship, guardianName }) => (
                <li className="pickup-card" key={child.id}>
                  <div className="pickup-card-head">
                    <h4>{child.name}</h4>
                    {(relationship || guardianName) && (
                      <p className="pickup-card-guardian">
                        {[
                          relationship &&
                            relationshipLabel(relationship, localize),
                          guardianName,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="pickup-card-time" data-phase="arrived">
                    <span>{t('Arrived', '已到园')}</span>
                    <SchoolTime at={arrivedAt} shortZone />
                  </div>
                  <div className="pickup-card-actions">
                    <PickupCardAction
                      child={child}
                      makeUpCheckIn={makeUpCheckIn}
                      pickupClockOut={pickupClockOut}
                    />
                  </div>
                </li>
              ),
            )}
          </ol>
        )}
      </PickupBoardSection>
      <PickupBoardSection
        headingId="expected-pickups-heading"
        collapsible={collapsible}
        title={w('pickupExpected')}
      >
        {pendingUpcoming.length > 0 ? (
          <ExpectedPickupList
            upcoming={pendingUpcoming}
            makeUpCheckIn={makeUpCheckIn}
            pickupClockOut={pickupClockOut}
          />
        ) : (
          <p className="pickup-status">
            {t('No pickup times set.', '暂无预计接领时间。')}
          </p>
        )}
      </PickupBoardSection>
    </section>
  );
}
