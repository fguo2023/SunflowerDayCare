import { useState } from 'react';
import { schoolClock } from '../pickup/schoolPickupTime';
import { autoClockOutAt, type DemoAttendance } from './demoAttendance';

type AttendanceChild = { id: string; name: string; classroom: string };

function AttendanceTime({ at }: { at: number }) {
  return (
    <time dateTime={new Date(at).toISOString()}>
      {schoolClock.format(at)} PT
    </time>
  );
}

function ClockOutAction({
  child,
  handoffConfirmed,
  onClockOut,
}: {
  child: AttendanceChild;
  handoffConfirmed: boolean;
  onClockOut: (childId: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);

  if (confirming && !handoffConfirmed) {
    return (
      <div className="clock-out-confirmation">
        <p>
          Confirm that you verified the pickup person’s identity in person and
          handed over the child.
        </p>
        <div className="board-links">
          <button
            className="secondary-button"
            type="button"
            autoFocus
            onClick={() => setConfirming(false)}
          >
            Cancel
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={() => onClockOut(child.id)}
          >
            Confirm clock out
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      className="primary-button"
      type="button"
      aria-label={`Clock out ${child.name}`}
      onClick={() => {
        if (handoffConfirmed) onClockOut(child.id);
        else setConfirming(true);
      }}
    >
      Clock out
    </button>
  );
}

export function AttendancePanel({
  roster,
  records,
  onClockIn,
  onClockOut,
}: {
  roster: AttendanceChild[];
  records: DemoAttendance;
  onClockIn: (childId: string) => void;
  onClockOut?: (childId: string) => void;
}) {
  return (
    <section
      className="panel attendance-panel"
      id="attendance"
      aria-labelledby="attendance-heading"
    >
      <h2 id="attendance-heading">Attendance</h2>
      <p className="pickup-status">
        Clock out after pickup. The demo automatically clocks out one hour after
        a confirmed handoff.
      </p>
      <ul className="attendance-roster" aria-label="Attendance roster">
        {roster.map((child) => {
          const entry = records[child.id];
          const clockedIn = entry && !entry.clockOut;
          const deadline = autoClockOutAt(entry);
          return (
            <li className="attendance-row" key={child.id}>
              <div className="attendance-child">
                <h3>{child.name}</h3>
                {child.classroom && (
                  <p className="pickup-status">{child.classroom}</p>
                )}
              </div>
              <div className="attendance-status" role="status">
                {entry ? (
                  <>
                    <p>
                      Clocked in at <AttendanceTime at={entry.clockInAt} />
                    </p>
                    {entry.handoffAt !== undefined && (
                      <p>
                        Pickup completed at{' '}
                        <AttendanceTime at={entry.handoffAt} />
                      </p>
                    )}
                    {entry.clockOut ? (
                      <p className="attendance-result">
                        {entry.clockOut.method === 'automatic'
                          ? 'Automatically clocked out at '
                          : 'Clocked out at '}
                        <AttendanceTime at={entry.clockOut.at} />
                      </p>
                    ) : (
                      deadline !== undefined && (
                        <p>
                          Auto clock-out at <AttendanceTime at={deadline} />
                        </p>
                      )
                    )}
                  </>
                ) : (
                  <p>Awaiting clock-in</p>
                )}
              </div>
              {!clockedIn ? (
                <button
                  className="primary-button"
                  type="button"
                  aria-label={`Clock in ${child.name}`}
                  onClick={() => onClockIn(child.id)}
                >
                  Clock in
                </button>
              ) : (
                onClockOut && (
                  <ClockOutAction
                    child={child}
                    handoffConfirmed={deadline !== undefined}
                    onClockOut={onClockOut}
                  />
                )
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
