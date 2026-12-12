import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { PickupTimePicker } from './PickupTimePicker';
import {
  formatPickupCountdown,
  pickupSecondsRemaining,
  schoolClock,
} from './schoolPickupTime';

type DemoChild = {
  id: string;
  name: string;
  displayName: string;
  initials: string;
  classroom: string;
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
    name: [firstName, lastName].filter(Boolean).join(' '),
    displayName: lastInitial ? `${firstName} ${lastInitial}.` : firstName,
    initials: `${firstInitial}${lastInitial}`,
    classroom,
  };
}

type DemoPickup = {
  child: DemoChild;
  arrivedAt: Date;
  status: 'arrived' | 'cancelled' | 'completed';
};

type DemoPickupPlan = {
  child: DemoChild;
  expectedAt: Date;
};

export const familyChild: DemoChild = {
  id: 'avery',
  name: 'Avery Lane',
  displayName: 'Avery L.',
  initials: 'AL',
  classroom: 'Sunflower Room',
};

const otherChild: DemoChild = {
  id: 'rowan',
  name: 'Rowan Park',
  displayName: 'Rowan P.',
  initials: 'RP',
  classroom: 'Clover Room',
};

const expectedChild: DemoChild = {
  id: 'casey',
  name: 'Casey Rivers',
  displayName: 'Casey R.',
  initials: 'CR',
  classroom: 'Sunflower Room',
};

export const staffDemoChildren = [otherChild, expectedChild];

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

function SchoolTime({ at }: { at: Date }) {
  return <time dateTime={at.toISOString()}>{schoolClock.format(at)} PT</time>;
}

function ChildIdentity({
  child,
  heading: Heading = 'h2',
}: {
  child: DemoChild;
  heading?: 'h2' | 'h3';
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
  arrived: 'Arrival added to the demo queue.',
  cancelled: 'Demo arrival cancelled.',
  completed: 'Demo pickup completed.',
};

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
        <h2 id="family-heading">Your children</h2>
        <button
          className="secondary-button"
          type="button"
          aria-expanded={adding}
          onClick={() => {
            if (adding) closeForm();
            else setAdding(true);
          }}
        >
          {adding ? 'Cancel' : 'Add child'}
        </button>
      </div>
      <label className="family-field">
        Select child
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
      {adding && (
        <form
          className="family-form"
          aria-label="Add a demo child"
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
            Use fictional child details in this demo.
          </p>
          <div className="family-fields">
            <label className="family-field">
              First name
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
              Last name (optional)
              <input name="lastName" maxLength={50} />
            </label>
            <label className="family-field">
              Classroom (optional)
              <input name="classroom" maxLength={70} />
            </label>
          </div>
          {missingName && <p role="alert">Enter a first name.</p>}
          <button className="primary-button" type="submit">
            Save child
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
  selectedChild: DemoChild;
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
  const status = handoffConfirmed ? 'completed' : pickup?.status;

  return (
    <>
      <section className="pickup-hero" aria-labelledby="pickup-heading">
        <h1 id="pickup-heading">School pickup</h1>
        <p>Mark your demo arrival when you reach the school.</p>
      </section>

      <FamilyChildPicker
        familyChildren={familyChildren}
        selectedChildId={selectedChild.id}
        onAddChild={onAddChild}
        onSelectChild={onSelectChild}
      />

      <section className="panel parent-panel" aria-label="Your child">
        <ChildIdentity child={selectedChild} />
        <div className="parent-actions">
          <p className="pickup-status" role="status">
            {status ? pickupMessages[status] : 'Ready when you arrive.'}
          </p>
          {status === 'arrived' && (
            <button
              className="secondary-button"
              type="button"
              onClick={onCancel}
            >
              Cancel arrival
            </button>
          )}
          {(!status || status === 'cancelled') && (
            <button className="primary-button" type="button" onClick={onArrive}>
              I’m here
            </button>
          )}
        </div>
      </section>

      <PickupTimePicker
        key={selectedChild.id}
        value={pickupTime}
        onSave={onSavePickupTime}
      />

      <aside className="pickup-note">
        <h2>At the pickup door</h2>
        {schoolAddress && (
          <address className="school-address">{schoolAddress}</address>
        )}
        <p>
          Staff verify the pickup person’s identity in person before releasing a
          child.
        </p>
      </aside>
    </>
  );
}

type StaffActions = {
  toggleReady: (childId: string) => void;
  complete: (childId: string) => void;
};

function BoardChild({
  child,
  ready,
  abbreviated,
}: {
  child: DemoChild;
  ready: boolean;
  abbreviated: boolean;
}) {
  return (
    <div className="board-child">
      {abbreviated ? (
        <h3 className="display-pickup-name">{child.displayName}</h3>
      ) : (
        <ChildIdentity child={child} heading="h3" />
      )}
      {ready && <span className="ready-label">Ready</span>}
    </div>
  );
}

function ReadyButton({
  child,
  ready,
  onToggle,
}: {
  child: DemoChild;
  ready: boolean;
  onToggle: (childId: string) => void;
}) {
  const label = ready ? 'Undo ready' : 'Mark ready';
  return (
    <button
      className="secondary-button"
      type="button"
      aria-label={`${label} for ${child.name}`}
      onClick={() => onToggle(child.id)}
    >
      {label}
    </button>
  );
}

function ArrivalActions({
  child,
  ready,
  staff,
}: {
  child: DemoChild;
  ready: boolean;
  staff: StaffActions;
}) {
  const [verified, setVerified] = useState(false);

  return (
    <div className="queue-actions arrival-actions">
      <ReadyButton child={child} ready={ready} onToggle={staff.toggleReady} />
      <label className="verify-label">
        <input
          type="checkbox"
          checked={verified}
          onChange={(event) => setVerified(event.currentTarget.checked)}
        />
        I verified the pickup person’s identity in person.
      </label>
      <button
        className="primary-button"
        type="button"
        disabled={!verified}
        onClick={() => staff.complete(child.id)}
      >
        Complete demo pickup
      </button>
    </div>
  );
}

function QueueCount({ count }: { count: number }) {
  return (
    <p className="queue-count" role="status">
      {count} {count === 1 ? 'arrival' : 'arrivals'} waiting
    </p>
  );
}

function ExpectedPickupList({
  upcoming,
  readyChildren,
  staff,
}: {
  upcoming: DemoPickupPlan[];
  readyChildren: readonly string[];
  staff?: StaffActions;
}) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <ol className="queue-list" aria-label="Expected pickups">
      {upcoming.map(({ child, expectedAt }) => {
        const remaining = pickupSecondsRemaining(expectedAt, now);
        const name = staff ? child.name : child.displayName;
        const ready = readyChildren.includes(child.id);
        return (
          <li className="panel expected-pickup" key={child.id}>
            <BoardChild child={child} ready={ready} abbreviated={!staff} />
            <div className="expected-time">
              <span>Expected </span>
              <SchoolTime at={expectedAt} />
            </div>
            <div className="pickup-countdown" data-due={remaining === 0}>
              <span>
                {remaining === 0 ? 'Expected time reached' : 'Time remaining'}
              </span>
              <strong role="timer" aria-label={`Time remaining for ${name}`}>
                {formatPickupCountdown(remaining)}
              </strong>
            </div>
            {staff && (
              <div className="queue-actions expected-actions">
                <ReadyButton
                  child={child}
                  ready={ready}
                  onToggle={staff.toggleReady}
                />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function PickupBoard({
  queue,
  upcoming,
  readyChildren,
  staff,
}: {
  queue: DemoPickup[];
  upcoming: DemoPickupPlan[];
  readyChildren: readonly string[];
  staff?: StaffActions;
}) {
  return (
    <section className="pickup-board" aria-labelledby="pickup-board-heading">
      <div className="board-heading">
        <h1 id="pickup-board-heading">
          {staff ? 'Pickup queue' : 'Pickup arrivals'}
        </h1>
        {staff && (
          <div className="board-links">
            <a className="secondary-button settings-link" href="#attendance">
              Attendance
            </a>
            <Link className="secondary-button settings-link" to="/admin">
              School settings
            </Link>
          </div>
        )}
      </div>
      <section className="board-section" aria-labelledby="arrivals-heading">
        <h2 id="arrivals-heading">Arrived</h2>
        <QueueCount count={queue.length} />
        {queue.length > 0 && (
          <ol className="queue-list" aria-label="Pickup arrivals">
            {queue.map(({ child, arrivedAt }) => {
              const ready = readyChildren.includes(child.id);
              return (
                <li className="panel queue-panel" key={child.id}>
                  <div className="queue-heading">
                    <BoardChild
                      child={child}
                      ready={ready}
                      abbreviated={!staff}
                    />
                    <span className="arrival-time">
                      Arrived <SchoolTime at={arrivedAt} />
                    </span>
                  </div>
                  {staff && (
                    <ArrivalActions child={child} ready={ready} staff={staff} />
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
      <section
        className="board-section"
        aria-labelledby="expected-pickups-heading"
      >
        <h2 id="expected-pickups-heading">Expected pickups</h2>
        {upcoming.length > 0 ? (
          <ExpectedPickupList
            upcoming={upcoming}
            readyChildren={readyChildren}
            staff={staff}
          />
        ) : (
          <p className="pickup-status">No pickup times set.</p>
        )}
      </section>
    </section>
  );
}
