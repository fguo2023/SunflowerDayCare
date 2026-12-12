import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import {
  getSchoolTime,
  resolveSchoolPickupTime,
  schoolClock,
} from './schoolPickupTime';

const fields = [
  {
    key: 'hour',
    label: 'Hour',
    options: Array.from({ length: 12 }, (_, i) => String(i + 1)),
  },
  {
    key: 'minute',
    label: 'Minute',
    options: Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')),
  },
  { key: 'period', label: 'AM or PM', options: ['AM', 'PM'] },
] as const;

function prefersTimeWheel() {
  if (typeof navigator === 'undefined') return false;

  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

type TimeControlProps = {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
};

function TimeSelect({ label, options, value, onChange }: TimeControlProps) {
  return (
    <label className="time-control">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function TimeWheel({ label, options, value, onChange }: TimeControlProps) {
  const id = useId();
  const wheelRef = useRef<HTMLDivElement>(null);
  const initialIndex = useRef(options.indexOf(value));

  useLayoutEffect(() => {
    const wheel = wheelRef.current;
    const row = wheel?.firstElementChild;
    if (wheel && row)
      wheel.scrollTop =
        initialIndex.current * row.getBoundingClientRect().height;
  }, []);

  function choose(index: number) {
    const wheel = wheelRef.current;
    const row = wheel?.firstElementChild;
    if (!wheel || !row) return;

    wheel.scrollTop = index * row.getBoundingClientRect().height;
    onChange(options[index]);
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    let index = options.indexOf(value);
    switch (event.key) {
      case 'ArrowUp':
        index = Math.max(0, index - 1);
        break;
      case 'ArrowDown':
        index = Math.min(options.length - 1, index + 1);
        break;
      case 'Home':
        index = 0;
        break;
      case 'End':
        index = options.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    choose(index);
  }

  return (
    <div className="time-control">
      <span id={`${id}-label`}>{label}</span>
      <div
        ref={wheelRef}
        className="time-wheel"
        role="listbox"
        aria-labelledby={`${id}-label`}
        aria-activedescendant={`${id}-${value}`}
        tabIndex={0}
        onKeyDown={handleKeys}
        onScroll={({ currentTarget }) => {
          const row = currentTarget.firstElementChild;
          if (!row) return;

          const index = Math.round(
            currentTarget.scrollTop / row.getBoundingClientRect().height,
          );
          const option = options[index];
          if (option !== undefined && option !== value) onChange(option);
        }}
      >
        {options.map((option, index) => (
          <div
            key={option}
            id={`${id}-${option}`}
            className="time-wheel-option"
            role="option"
            aria-selected={option === value}
            onClick={() => choose(index)}
          >
            {option}
          </div>
        ))}
      </div>
    </div>
  );
}

function PickupTimeEditor({
  value,
  onSave,
  onCancel,
}: {
  value: Date | null;
  onSave: (time: Date) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(() => getSchoolTime(value ?? new Date()));
  const [invalidTime, setInvalidTime] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const TimeControl = prefersTimeWheel() ? TimeWheel : TimeSelect;

  useEffect(() => {
    formRef.current
      ?.querySelector<HTMLElement>('select, [role="listbox"]')
      ?.focus();
  }, []);

  return (
    <form
      ref={formRef}
      className="pickup-time-editor"
      onSubmit={(event) => {
        event.preventDefault();
        const expectedAt = resolveSchoolPickupTime(draft, new Date());
        if (expectedAt) onSave(expectedAt);
        else setInvalidTime(true);
      }}
    >
      <p className="pickup-status">Choose a time for today in Pacific Time.</p>
      <div
        className="pickup-time-fields"
        role="group"
        aria-label="School pickup time in Pacific Time"
      >
        {fields.map(({ key, label, options }) => (
          <TimeControl
            key={key}
            label={label}
            options={options}
            value={draft[key]}
            onChange={(next) => {
              setDraft((time) => ({ ...time, [key]: next }));
              setInvalidTime(false);
            }}
          />
        ))}
      </div>
      {invalidTime && (
        <p role="alert">
          Choose another time. This time is skipped today when the clocks
          change.
        </p>
      )}
      <div className="pickup-time-buttons">
        <button className="secondary-button" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="primary-button" type="submit">
          Save time
        </button>
      </div>
    </form>
  );
}

const locationMessages = {
  requesting: 'Waiting for your device’s location…',
  received: 'Location received. Choose an estimated pickup time for this demo.',
  denied: 'Location permission was declined. You can choose a pickup time.',
  unavailable: 'Location is unavailable here. You can choose a pickup time.',
};

export function PickupTimePicker({
  value,
  onSave,
}: {
  value: Date | null;
  onSave: (time: Date) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [locationStatus, setLocationStatus] = useState<
    keyof typeof locationMessages | null
  >(null);
  const locationRequest = useRef(0);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (editing || !returnFocus.current) return;
    editButtonRef.current?.focus();
    returnFocus.current = false;
  }, [editing]);

  function closeEditor() {
    returnFocus.current = true;
    setEditing(false);
    setLocationStatus(null);
  }

  function editManually() {
    locationRequest.current += 1;
    setLocationStatus(null);
    setEditing(true);
  }

  function requestLocation() {
    const request = ++locationRequest.current;

    function finish(status: 'received' | 'denied' | 'unavailable') {
      if (request !== locationRequest.current) return;
      setLocationStatus(status);
      setEditing(true);
    }

    const geolocation = navigator.geolocation;
    if (!window.isSecureContext || !geolocation) {
      finish('unavailable');
      return;
    }

    setLocationStatus('requesting');
    geolocation.getCurrentPosition(
      () => finish('received'),
      (error) =>
        finish(
          error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable',
        ),
      { maximumAge: 0, timeout: 10_000 },
    );
  }

  return (
    <section
      className="panel pickup-time-panel"
      aria-labelledby="pickup-time-heading"
    >
      <div className="pickup-time-summary">
        <h2 id="pickup-time-heading">Expected pickup time</h2>
        <p role="status" className="pickup-status">
          {value
            ? `${schoolClock.format(value)} Pacific Time`
            : 'No time set · Pacific Time'}
        </p>
      </div>

      {!editing && (
        <div className="pickup-methods">
          <button
            ref={editButtonRef}
            className="primary-button"
            type="button"
            onClick={editManually}
          >
            {value ? 'Change pickup time' : 'Pickup with a time'}
          </button>
          <button
            className="secondary-button"
            type="button"
            aria-describedby="pickup-location-help"
            disabled={locationStatus === 'requesting'}
            onClick={requestLocation}
          >
            Pickup with my location
          </button>
        </div>
      )}

      {!editing && (
        <p
          className="pickup-location-note pickup-status"
          id="pickup-location-help"
        >
          Location is optional. This demo discards the coordinates and uses a
          manually chosen pickup time.
        </p>
      )}
      {locationStatus && (
        <p className="pickup-location-note pickup-status" role="status">
          {locationMessages[locationStatus]}
        </p>
      )}

      {editing && (
        <PickupTimeEditor
          value={value}
          onSave={(time) => {
            onSave(time);
            closeEditor();
          }}
          onCancel={closeEditor}
        />
      )}
    </section>
  );
}
