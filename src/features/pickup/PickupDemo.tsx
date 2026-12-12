import { useEffect, useId, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import { ClockOutAction } from '../attendance/ClockOutAction';
import {
  canConfirmPickup,
  clockInChild,
  clockOutChild,
  type DemoAttendance,
} from '../attendance/demoAttendance';
import { ParentProfileForm, type ParentProfileDetails } from './ParentProfile';
import { PickupTimePicker } from './PickupTimePicker';
import { SchoolTime } from './SchoolTime';
import {
  formatPickupCountdown,
  pickupSecondsRemaining,
} from './schoolPickupTime';
import { usePickupClock } from './usePickupClock';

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
};

export function createFamilyChild(
  id: string,
  { firstName, lastName, classroom }: ChildDetails,
): DemoChild {
  const firstInitial = Array.from(firstName)[0]?.toUpperCase() ?? '';
  const lastInitial = Array.from(lastName)[0]?.toUpperCase() ?? '';
  return {
    id,
    firstName,
    lastName,
    name: [firstName, lastName].filter(Boolean).join(' '),
    displayName: lastInitial ? `${firstName} ${lastInitial}.` : firstName,
    initials: `${firstInitial}${lastInitial}`,
    classroom,
  };
}

export type DemoPickup = {
  child: DemoChild;
  arrivedAt: Date;
  status: 'arrived' | 'cancelled' | 'completed';
};

export type DemoPickupPlan = {
  child: DemoChild;
  expectedAt: Date;
};

export type DemoPickupState = {
  pickups: DemoPickup[];
  pickupPlans: DemoPickupPlan[];
};

export function rescheduleDemoPickup(
  state: DemoPickupState,
  child: DemoChild,
  expectedAt: Date,
): DemoPickupState {
  if (
    state.pickups.some(
      (pickup) => pickup.child.id === child.id && pickup.status === 'completed',
    )
  ) {
    return state;
  }

  return {
    pickups: state.pickups.filter((pickup) => pickup.child.id !== child.id),
    pickupPlans: [
      ...state.pickupPlans.filter((plan) => plan.child.id !== child.id),
      { child, expectedAt },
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
}: {
  child: DemoChild;
  headingId: string;
}) {
  return (
    <div className="child-identity">
      <span className="child-initials" aria-hidden="true">
        {child.initials}
      </span>
      <div>
        <h2 id={headingId}>{child.name}</h2>
        {child.classroom && <p>{child.classroom}</p>}
      </div>
    </div>
  );
}

const pickupMessages = {
  arrived: ['Arrival added to the demo queue.', '已加入演示接领队列。'],
  cancelled: ['Demo arrival cancelled.', '已取消演示到达登记。'],
  completed: ['Demo pickup completed.', '已完成演示接领。'],
  collected: [
    'Pickup reported. Awaiting teacher clock-out.',
    '已确认接走孩子，等待老师签退。',
  ],
} as const;

function FamilyChildPicker({
  choices,
  selectedIds,
  replacing,
  onConfirm,
  onCancel,
}: {
  choices: DemoChild[];
  selectedIds: ReadonlySet<string>;
  replacing?: DemoChild;
  onConfirm: (childId: string) => void;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  const [choice, setChoice] = useState('');
  const childSelectRef = useRef<HTMLSelectElement>(null);
  const canConfirm =
    !selectedIds.has(choice) && choices.some(({ id }) => id === choice);
  useEffect(() => {
    childSelectRef.current?.focus();
  }, []);

  return (
    <form
      className="family-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (canConfirm) onConfirm(choice);
      }}
    >
      {replacing && (
        <p className="pickup-status">
          {t(
            `Replace ${replacing.name} in your pickup list.`,
            `更换接领列表中的 ${replacing.name}。`,
          )}
        </p>
      )}
      <label className="family-field">
        {t('Select child', '选择孩子')}
        <select
          ref={childSelectRef}
          value={choice}
          required
          onChange={(event) => setChoice(event.currentTarget.value)}
        >
          <option value="">{t('Choose a child', '请选择孩子')}</option>
          {choices.map(({ id, name, classroom }) => (
            <option key={id} value={id}>
              {classroom ? `${name} · ${classroom}` : name}
              {selectedIds.has(id) && t(' · Added', ' · 已添加')}
            </option>
          ))}
        </select>
      </label>
      <div className="board-links">
        <button className="primary-button" type="submit" disabled={!canConfirm}>
          {replacing
            ? t('Confirm selection', '确认选择')
            : t('Confirm add child', '确认添加孩子')}
        </button>
        <button type="button" className="secondary-button" onClick={onCancel}>
          {t('Cancel', '取消')}
        </button>
      </div>
    </form>
  );
}

function ParentCollectionAction({
  child,
  onCollected,
}: {
  child: DemoChild;
  onCollected: () => void;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button
        className="secondary-button"
        type="button"
        onClick={() => setConfirming(true)}
      >
        {t('I picked up my child', '我已接走孩子')}
      </button>
    );
  }
  return (
    <div className="pickup-time-confirmation">
      <p>
        {t(
          `Have you picked up ${child.name}?`,
          `您已经接走 ${child.name} 了吗？`,
        )}
      </p>
      <div className="pickup-time-buttons">
        <button
          className="secondary-button"
          type="button"
          onClick={() => setConfirming(false)}
        >
          {t('Cancel', '取消')}
        </button>
        <button className="primary-button" type="button" onClick={onCollected}>
          {t('Confirm picked up', '确认已接走')}
        </button>
      </div>
    </div>
  );
}

export type ParentPickupChild = {
  child: DemoChild;
  status: keyof typeof pickupMessages | undefined;
  pickupTime: Date | null;
};

function ParentPickupCard({
  child,
  status,
  pickupTime,
  onArrive,
  onCollected,
  onCancel,
  onSavePickupTime,
  onChange,
  onRemove,
}: ParentPickupChild & {
  onArrive: () => void;
  onCollected: () => void;
  onCancel: () => void;
  onSavePickupTime: (time: Date) => void;
  onChange?: () => void;
  onRemove: () => void;
}) {
  const { t, localize } = useLocale();
  const childHeadingId = useId();
  const canUpdatePickup = status !== 'completed' && status !== 'collected';

  return (
    <section className="panel parent-panel" aria-labelledby={childHeadingId}>
      <header className="parent-child-heading">
        <ChildIdentity child={child} headingId={childHeadingId} />
        <div className="board-links parent-list-actions">
          {onChange && (
            <button
              className="secondary-button"
              type="button"
              aria-label={t(
                `Change child ${child.name}`,
                `换孩子 ${child.name}`,
              )}
              onClick={onChange}
            >
              {t('Change child', '换孩子')}
            </button>
          )}
          <button
            className="secondary-button"
            type="button"
            aria-label={t(
              `Remove child ${child.name} from the pickup list`,
              `移除孩子 ${child.name}（接领列表）`,
            )}
            onClick={onRemove}
          >
            {t('Remove child', '移除孩子')}
          </button>
        </div>
      </header>
      <div className="parent-actions">
        <p className="pickup-status" role="status">
          {status
            ? localize(pickupMessages[status])
            : t('Ready when you arrive.', '到园后可登记到达。')}
        </p>
        {canUpdatePickup && (
          <div className="board-links">
            {status === 'arrived' ? (
              <button
                className="secondary-button"
                type="button"
                onClick={onCancel}
              >
                {t('Cancel arrival', '取消到达登记')}
              </button>
            ) : (
              <button
                className="primary-button"
                type="button"
                onClick={onArrive}
              >
                {t('I’m here', '我到了')}
              </button>
            )}
            <ParentCollectionAction child={child} onCollected={onCollected} />
          </div>
        )}
      </div>
      {canUpdatePickup && (
        <PickupTimePicker
          value={status === 'arrived' ? null : pickupTime}
          arrived={status === 'arrived'}
          onSave={onSavePickupTime}
        />
      )}
    </section>
  );
}

export function ParentView({
  familyChildren,
  pickupChildren,
  schoolAddress,
  profile,
  onSaveProfile,
  onSelectChild,
  onRemoveChild,
  onArrive,
  onCollected,
  onCancel,
  onSavePickupTime,
  testParentName,
}: {
  familyChildren: DemoChild[];
  pickupChildren: ParentPickupChild[];
  schoolAddress: string;
  profile?: ParentProfileDetails;
  onSaveProfile: (profile: ParentProfileDetails) => void;
  onSelectChild: (childId: string, replaceChildId?: string) => void;
  onRemoveChild: (childId: string) => void;
  onArrive: (child: DemoChild) => void;
  onCollected: (childId: string) => void;
  onCancel: (childId: string) => void;
  onSavePickupTime: (child: DemoChild, time: Date) => void;
  testParentName?: string;
}) {
  const { t } = useLocale();
  const Heading = testParentName ? 'h2' : 'h1';
  const pickupHeadingId = useId();
  const familyPanelId = useId();
  const familyHeadingId = useId();
  const profilePanelId = useId();
  const profileHeadingId = useId();
  const addChildButton = useRef<HTMLButtonElement>(null);
  const profileButton = useRef<HTMLButtonElement>(null);
  const [picker, setPicker] = useState<{ replaceChildId?: string } | null>(
    null,
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const replacing = pickupChildren.find(
    ({ child }) => child.id === picker?.replaceChildId,
  )?.child;
  const selectedIds = new Set(pickupChildren.map(({ child }) => child.id));
  const canReplace = familyChildren.some(({ id }) => !selectedIds.has(id));
  const adding = picker !== null && !replacing;

  function closePicker() {
    setPicker(null);
    addChildButton.current?.focus();
  }

  return (
    <>
      <section className="pickup-hero" aria-labelledby={pickupHeadingId}>
        <Heading id={pickupHeadingId}>
          {testParentName ?? t('School pickup', '接孩子')}
        </Heading>
        {familyChildren.length > 0 && (
          <p>
            {pickupChildren.length > 0
              ? t(
                  'Start your pickup countdown. Tap I’m here when you reach the school.',
                  '设置接领倒计时。到园后，点击「我到了」。',
                )
              : t(
                  'Add a child to set your pickup countdown.',
                  '添加孩子后即可设置还有几分钟到园。',
                )}
          </p>
        )}
        <div className="board-links">
          {familyChildren.length > 0 && (
            <button
              ref={addChildButton}
              className="primary-button"
              type="button"
              aria-expanded={adding}
              aria-controls={picker ? familyPanelId : undefined}
              onClick={() => setPicker(adding ? null : {})}
            >
              {t('Add child', '添加孩子')}
            </button>
          )}
          {profile && (
            <button
              ref={profileButton}
              className="secondary-button"
              type="button"
              aria-expanded={profileOpen}
              aria-controls={profileOpen ? profilePanelId : undefined}
              onClick={() => setProfileOpen(!profileOpen)}
            >
              {t('Profile', '个人资料')}
            </button>
          )}
        </div>
      </section>

      {profile && profileOpen && (
        <section
          id={profilePanelId}
          className="panel family-panel"
          aria-labelledby={profileHeadingId}
        >
          <h2 id={profileHeadingId}>{t('Profile', '个人资料')}</h2>
          <ParentProfileForm
            profile={profile}
            onSave={onSaveProfile}
            onCancel={() => {
              setProfileOpen(false);
              profileButton.current?.focus();
            }}
          />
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
      {familyChildren.length > 0 && picker && (
        <section
          id={familyPanelId}
          className="panel family-panel"
          aria-labelledby={familyHeadingId}
        >
          <h2 id={familyHeadingId}>{t('Your children', '我的孩子')}</h2>
          <FamilyChildPicker
            key={replacing?.id ?? 'select'}
            choices={familyChildren}
            selectedIds={selectedIds}
            replacing={replacing}
            onConfirm={(id) => {
              onSelectChild(id, replacing?.id);
              closePicker();
            }}
            onCancel={closePicker}
          />
        </section>
      )}

      {pickupChildren.length > 0 && (
        <div className="parent-pickup-cards">
          {pickupChildren.map((pickupChild) => {
            const { child } = pickupChild;
            return (
              <ParentPickupCard
                key={child.id}
                {...pickupChild}
                onArrive={() => onArrive(child)}
                onCollected={() => onCollected(child.id)}
                onCancel={() => onCancel(child.id)}
                onSavePickupTime={(time) => onSavePickupTime(child, time)}
                onChange={
                  canReplace
                    ? () => setPicker({ replaceChildId: child.id })
                    : undefined
                }
                onRemove={() => {
                  if (picker?.replaceChildId === child.id) closePicker();
                  onRemoveChild(child.id);
                }}
              />
            );
          })}
        </div>
      )}

      <aside className="pickup-note">
        <h2>{t('At the pickup door', '到园接领')}</h2>
        {schoolAddress && (
          <address className="school-address">{schoolAddress}</address>
        )}
        <p>
          {t(
            'Staff verify the pickup person’s identity in person before releasing a child.',
            '工作人员会当面核验接领人的身份，再交接孩子。',
          )}
        </p>
      </aside>
    </>
  );
}

type MakeUpCheckIn = {
  ids: ReadonlySet<string>;
  onCheckIn: (childId: string) => void;
};

type PickupClockOut = {
  records: DemoAttendance;
  onClockOut: (childId: string, makeUpCheckIn?: boolean) => void;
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
  const needsCheckIn = makeUpCheckIn?.ids.has(child.id) ?? false;
  const canMakeUpOnConfirm = expected && needsCheckIn;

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
        <button
          type="button"
          className="secondary-button"
          aria-label={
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
          onClick={() => makeUpCheckIn.onCheckIn(child.id)}
        >
          {t('Make up check-in', '补签到')}
        </button>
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
  const { t } = useLocale();
  const now = usePickupClock();

  return (
    <ol
      className="teacher-grid"
      role="list"
      aria-label={t('Expected pickups', '预计接领')}
    >
      {upcoming.map(({ child, expectedAt }) => {
        const remaining = pickupSecondsRemaining(expectedAt, now);
        return (
          <li className="pickup-card" key={child.id}>
            <h4>{child.name}</h4>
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
            <PickupCardAction
              child={child}
              makeUpCheckIn={makeUpCheckIn}
              pickupClockOut={pickupClockOut}
              expected
            />
          </li>
        );
      })}
    </ol>
  );
}

export function PickupBoard({
  queue,
  upcoming,
  reportedPickups = [],
  makeUpCheckIn,
  pickupClockOut,
}: {
  queue: DemoPickup[];
  upcoming: DemoPickupPlan[];
  reportedPickups?: { child: DemoChild; reportedAt: number }[];
  makeUpCheckIn?: MakeUpCheckIn;
  pickupClockOut?: PickupClockOut;
}) {
  const { t } = useLocale();
  return (
    <section className="pickup-board" aria-labelledby="pickup-board-heading">
      <h2 id="pickup-board-heading">{t('Pickup queue', '接领队列')}</h2>
      {reportedPickups.length > 0 && (
        <section
          className="board-section"
          aria-labelledby="reported-pickups-heading"
        >
          <h3 id="reported-pickups-heading">
            {t('Parent reported pickup', '家长已确认接走')}
          </h3>
          <ol
            className="teacher-grid"
            role="list"
            aria-labelledby="reported-pickups-heading"
          >
            {reportedPickups.map(({ child, reportedAt }) => (
              <li className="pickup-card" key={child.id}>
                <h4>{child.name}</h4>
                <div className="pickup-card-time" data-phase="due">
                  <span>
                    {makeUpCheckIn?.ids.has(child.id)
                      ? t('Needs check-in', '待补签到')
                      : t('Awaiting clock-out', '待签退')}
                  </span>
                  <SchoolTime at={reportedAt} shortZone />
                </div>
                <PickupCardAction
                  child={child}
                  makeUpCheckIn={makeUpCheckIn}
                  pickupClockOut={pickupClockOut}
                  reported
                />
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="board-section" aria-labelledby="arrivals-heading">
        <h3 id="arrivals-heading">
          {t('Arrived', '接领人已到园')}{' '}
          <span className="queue-count">{queue.length}</span>
        </h3>
        {queue.length > 0 && (
          <ol
            className="teacher-grid"
            role="list"
            aria-label={t('Pickup arrivals', '接领人到达名单')}
          >
            {queue.map(({ child, arrivedAt }) => (
              <li className="pickup-card" key={child.id}>
                <h4>{child.name}</h4>
                <div className="pickup-card-time" data-phase="arrived">
                  <span>{t('Arrived', '已到园')}</span>
                  <SchoolTime at={arrivedAt} shortZone />
                </div>
                <PickupCardAction
                  child={child}
                  makeUpCheckIn={makeUpCheckIn}
                  pickupClockOut={pickupClockOut}
                />
              </li>
            ))}
          </ol>
        )}
      </section>
      <section
        className="board-section"
        aria-labelledby="expected-pickups-heading"
      >
        <h3 id="expected-pickups-heading">
          {t('Expected pickups', '预计接领')}
        </h3>
        {upcoming.length > 0 ? (
          <ExpectedPickupList
            upcoming={upcoming}
            makeUpCheckIn={makeUpCheckIn}
            pickupClockOut={pickupClockOut}
          />
        ) : (
          <p className="pickup-status">
            {t('No pickup times set.', '暂无预计接领时间。')}
          </p>
        )}
      </section>
    </section>
  );
}
