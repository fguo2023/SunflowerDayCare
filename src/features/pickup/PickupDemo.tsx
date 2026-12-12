import { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../app/locale';
import {
  clockInChild,
  clockOutChild,
  confirmAttendanceHandoff,
  type DemoAttendance,
} from '../attendance/demoAttendance';
import { PickupTimePicker } from './PickupTimePicker';
import { SchoolTime } from './SchoolTime';
import {
  formatPickupCountdown,
  pickupSecondsRemaining,
} from './schoolPickupTime';
import { usePickupClock } from './usePickupClock';

type DemoChild = ChildDetails & {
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
    const handedOff = confirmAttendanceHandoff(records, id, pickedUpAt);
    records = clockOutChild(handedOff, id, pickedUpAt);
  }
  return records;
}

export function createDemoPickupPlans(): DemoPickupPlan[] {
  const expectedAt = new Date(
    Math.ceil((Date.now() + 12 * 60_000) / 60_000) * 60_000,
  );
  return [{ child: expectedChild, expectedAt }];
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
  heading: Heading = 'h2',
}: {
  child: DemoChild;
  heading?: 'h2' | 'h4';
}) {
  return (
    <div className="child-identity">
      <span className="child-initials" aria-hidden="true">
        {child.initials}
      </span>
      <div>
        <Heading>{child.name}</Heading>
        {child.classroom && <p>{child.classroom}</p>}
      </div>
    </div>
  );
}

const pickupMessages = {
  arrived: ['Arrival added to the demo queue.', '已加入演示接领队列。'],
  cancelled: ['Demo arrival cancelled.', '已取消演示到达登记。'],
  completed: ['Demo pickup completed.', '已完成演示接领。'],
} as const;

function FamilyChildPicker({
  familyChildren,
  selectedChildId,
  onSelectChild,
  onAddChild,
}: {
  familyChildren: DemoChild[];
  selectedChildId: string;
  onSelectChild: (childId: string) => void;
  onAddChild: (details: ChildDetails) => void;
}) {
  const { t } = useLocale();
  const [adding, setAdding] = useState(false);
  const [missingName, setMissingName] = useState(false);
  const childSelectRef = useRef<HTMLSelectElement>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (adding) firstNameRef.current?.focus();
  }, [adding]);

  function closeForm() {
    setAdding(false);
    setMissingName(false);
    childSelectRef.current?.focus();
  }

  return (
    <section className="panel family-panel" aria-labelledby="family-heading">
      <div className="family-heading">
        <h2 id="family-heading">{t('Your children', '我的孩子')}</h2>
        <button
          className="secondary-button"
          type="button"
          aria-expanded={adding}
          onClick={() => {
            if (adding) closeForm();
            else setAdding(true);
          }}
        >
          {adding ? t('Cancel', '取消') : t('Add child', '添加孩子')}
        </button>
      </div>
      {familyChildren.length > 0 ? (
        <label className="family-field">
          {t('Select child', '选择孩子')}
          <select
            ref={childSelectRef}
            value={selectedChildId}
            onChange={(event) => onSelectChild(event.currentTarget.value)}
          >
            {familyChildren.map((child) => (
              <option key={child.id} value={child.id}>
                {child.classroom
                  ? `${child.name} · ${child.classroom}`
                  : child.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="pickup-status">
          {t(
            'No active children in this demo family.',
            '这个演示家庭暂无启用的孩子资料。',
          )}
        </p>
      )}
      {adding && (
        <form
          className="family-form"
          aria-label={t('Add a demo child', '添加演示孩子')}
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const firstName = String(fields.get('firstName') ?? '').trim();
            if (!firstName) {
              setMissingName(true);
              firstNameRef.current?.focus();
              return;
            }
            onAddChild({
              firstName,
              lastName: String(fields.get('lastName') ?? '').trim(),
              classroom: String(fields.get('classroom') ?? '').trim(),
            });
            closeForm();
          }}
        >
          <p className="pickup-status">
            {t(
              'Use fictional child details in this demo.',
              '请在演示中填写虚构的孩子资料。',
            )}
          </p>
          <div className="family-fields">
            <label className="family-field">
              {t('First name', '名')}
              <input
                ref={firstNameRef}
                name="firstName"
                maxLength={50}
                required
                aria-invalid={missingName}
                onChange={() => setMissingName(false)}
              />
            </label>
            <label className="family-field">
              {t('Last name (optional)', '姓（选填）')}
              <input name="lastName" maxLength={50} />
            </label>
            <label className="family-field">
              {t('Classroom (optional)', '班级（选填）')}
              <input name="classroom" maxLength={70} />
            </label>
          </div>
          {missingName && (
            <p role="alert">{t('Enter a first name.', '请输入名。')}</p>
          )}
          <button className="primary-button" type="submit">
            {t('Save child', '保存孩子资料')}
          </button>
        </form>
      )}
    </section>
  );
}

export function ParentView({
  familyChildren,
  selectedChild,
  pickup,
  handoffConfirmed,
  pickupTime,
  schoolAddress,
  onAddChild,
  onSelectChild,
  onArrive,
  onCancel,
  onSavePickupTime,
}: {
  familyChildren: DemoChild[];
  selectedChild: DemoChild | undefined;
  pickup: DemoPickup | undefined;
  handoffConfirmed: boolean;
  pickupTime: Date | null;
  schoolAddress: string;
  onAddChild: (details: ChildDetails) => void;
  onSelectChild: (childId: string) => void;
  onArrive: () => void;
  onCancel: () => void;
  onSavePickupTime: (time: Date) => void;
}) {
  const { t, localize } = useLocale();
  const status = handoffConfirmed ? 'completed' : pickup?.status;

  return (
    <>
      <section className="pickup-hero" aria-labelledby="pickup-heading">
        <h1 id="pickup-heading">{t('School pickup', '接孩子')}</h1>
        <p>
          {t(
            'Start your pickup countdown. Tap I’m here when you reach the school.',
            '设置接领倒计时。到园后，点击「我到了」。',
          )}
        </p>
      </section>

      <FamilyChildPicker
        familyChildren={familyChildren}
        selectedChildId={selectedChild?.id ?? ''}
        onAddChild={onAddChild}
        onSelectChild={onSelectChild}
      />

      {selectedChild && (
        <>
          <PickupTimePicker
            key={selectedChild.id}
            value={pickupTime}
            onSave={onSavePickupTime}
          />

          <section
            className="panel parent-panel"
            aria-label={t('Your child', '当前孩子')}
          >
            <ChildIdentity child={selectedChild} />
            <div className="parent-actions">
              <p className="pickup-status" role="status">
                {status
                  ? localize(pickupMessages[status])
                  : t('Ready when you arrive.', '到园后可登记到达。')}
              </p>
              {status === 'arrived' && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={onCancel}
                >
                  {t('Cancel arrival', '取消到达登记')}
                </button>
              )}
              {(!status || status === 'cancelled') && (
                <button
                  className="primary-button"
                  type="button"
                  onClick={onArrive}
                >
                  {t('I’m here', '我到了')}
                </button>
              )}
            </div>
          </section>
        </>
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

function BoardChild({ child }: { child: DemoChild }) {
  return (
    <div className="board-child">
      <ChildIdentity child={child} heading="h4" />
    </div>
  );
}

function QueueCount({ count }: { count: number }) {
  const { t } = useLocale();
  return (
    <p className="queue-count" role="status">
      {t(
        `${count} ${count === 1 ? 'arrival' : 'arrivals'} waiting`,
        `${count} 位接领人正在等候`,
      )}
    </p>
  );
}

function ExpectedPickupList({ upcoming }: { upcoming: DemoPickupPlan[] }) {
  const { t } = useLocale();
  const now = usePickupClock();

  return (
    <ol className="queue-list" aria-label={t('Expected pickups', '预计接领')}>
      {upcoming.map(({ child, expectedAt }) => {
        const remaining = pickupSecondsRemaining(expectedAt, now);
        return (
          <li className="panel expected-pickup" key={child.id}>
            <BoardChild child={child} />
            <div className="expected-time">
              <span>{t('Expected ', '预计到园 ')}</span>
              <SchoolTime at={expectedAt} />
            </div>
            <div className="pickup-countdown" data-due={remaining === 0}>
              <span>
                {remaining === 0
                  ? t('Expected time reached', '预计到园时间已到')
                  : t('Time remaining', '剩余时间')}
              </span>
              <strong
                role="timer"
                aria-label={t(
                  `Time remaining for ${child.name}`,
                  `${child.name} 的接领倒计时`,
                )}
              >
                {formatPickupCountdown(remaining)}
              </strong>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function PickupBoard({
  queue,
  upcoming,
}: {
  queue: DemoPickup[];
  upcoming: DemoPickupPlan[];
}) {
  const { t } = useLocale();
  return (
    <section className="pickup-board" aria-labelledby="pickup-board-heading">
      <h2 id="pickup-board-heading">{t('Pickup queue', '接领队列')}</h2>
      <section className="board-section" aria-labelledby="arrivals-heading">
        <h3 id="arrivals-heading">{t('Arrived', '接领人已到园')}</h3>
        <QueueCount count={queue.length} />
        {queue.length > 0 && (
          <ol
            className="queue-list"
            aria-label={t('Pickup arrivals', '接领人到达名单')}
          >
            {queue.map(({ child, arrivedAt }) => (
              <li className="panel queue-panel" key={child.id}>
                <div className="queue-heading">
                  <BoardChild child={child} />
                  <span className="arrival-time">
                    {t('Arrived ', '到园时间 ')}
                    <SchoolTime at={arrivedAt} />
                  </span>
                </div>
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
          <ExpectedPickupList upcoming={upcoming} />
        ) : (
          <p className="pickup-status">
            {t('No pickup times set.', '暂无预计接领时间。')}
          </p>
        )}
      </section>
    </section>
  );
}
