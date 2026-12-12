import { useEffect, useRef, useState } from 'react';
import type { DemoChild, DemoPickupState } from './PickupDemo';
import {
  readDemoPickups,
  saveDemoPickups,
  type PickupChange,
} from './demoPickupSession';
import { schoolDayAt } from './schoolPickupTime';

type PickupMessage =
  | { type: 'request' }
  | { type: 'changes'; changes: Record<string, PickupChange> };

const emptyPickups: DemoPickupState = { pickups: [], pickupPlans: [] };

function applyChange(
  state: DemoPickupState,
  child: DemoChild,
  change: PickupChange,
): DemoPickupState {
  const pickups = state.pickups.filter(
    (pickup) => pickup.child.id !== child.id,
  );
  const pickupPlans = state.pickupPlans.filter(
    (plan) => plan.child.id !== child.id,
  );
  if (change.arrival) pickups.push({ child, ...change.arrival });
  if (change.expectedAt)
    pickupPlans.push({ child, expectedAt: change.expectedAt });
  return { pickups, pickupPlans };
}

export function useDemoPickups(
  day: string,
  initialize: () => DemoPickupState,
  sharedChildren: ReadonlyMap<string, DemoChild> | undefined,
) {
  const [initial] = useState(() => {
    const changes = sharedChildren
      ? readDemoPickups(day, sharedChildren.keys())
      : new Map<string, PickupChange>();
    let state = initialize();
    for (const [id, change] of changes) {
      const child = sharedChildren?.get(id);
      if (child) state = applyChange(state, child, change);
    }
    return { daily: { day, state }, changes };
  });
  const [daily, setDaily] = useState(initial.daily);
  const current = useRef(daily);
  const session = useRef({ day, changes: initial.changes });
  const source = useRef('');
  const sync = useRef<{
    day: string;
    channel: BroadcastChannel;
  } | null>(null);

  useEffect(() => {
    if (!sharedChildren) return;
    if (session.current.day !== day) {
      session.current = { day, changes: new Map() };
      saveDemoPickups(day, session.current.changes);
    }
    source.current ||= Math.random().toString(36);
    if (typeof window.BroadcastChannel !== 'function') return;

    const channel = new window.BroadcastChannel(
      `sunflower-connect-preview-pickups:${day}`,
    );
    const changes = session.current.changes;
    sync.current = { day, channel };

    channel.onmessage = ({ data }: MessageEvent<PickupMessage>) => {
      if (day !== schoolDayAt(Date.now())) return;
      if (data?.type === 'request') {
        if (changes.size > 0) {
          channel.postMessage({
            type: 'changes',
            changes: Object.fromEntries(changes),
          } satisfies PickupMessage);
        }
        return;
      }
      if (data?.type !== 'changes' || !data.changes) return;

      const previous =
        current.current.day === day ? current.current.state : emptyPickups;
      let next = previous;
      for (const [id, change] of Object.entries(data.changes)) {
        const child = sharedChildren.get(id);
        if (!child || !change) continue;
        const known = changes.get(id);
        if (
          known &&
          (change.revision < known.revision ||
            (change.revision === known.revision &&
              change.source <= known.source))
        )
          continue;

        changes.set(id, change);
        next = applyChange(next, child, change);
      }
      if (next === previous) return;

      current.current = { day, state: next };
      setDaily(current.current);
      saveDemoPickups(day, changes);
    };
    channel.postMessage({ type: 'request' } satisfies PickupMessage);

    return () => {
      sync.current = null;
      channel.close();
    };
  }, [day, sharedChildren]);

  function updatePickups(update: (state: DemoPickupState) => DemoPickupState) {
    if (day !== schoolDayAt(Date.now())) return;
    const previous =
      current.current.day === day ? current.current.state : emptyPickups;
    const next = update(previous);
    if (previous === next) return;

    current.current = { day, state: next };
    setDaily(current.current);
    if (!sharedChildren || session.current.day !== day) return;

    // Share only the preset child's state, without names or caregiver details.
    const known = session.current.changes;
    const changes: Record<string, PickupChange> = {};
    for (const id of sharedChildren.keys()) {
      const arrival = next.pickups.find((pickup) => pickup.child.id === id);
      const expectedAt = next.pickupPlans.find(
        (plan) => plan.child.id === id,
      )?.expectedAt;
      if (
        arrival === previous.pickups.find((pickup) => pickup.child.id === id) &&
        expectedAt ===
          previous.pickupPlans.find((plan) => plan.child.id === id)?.expectedAt
      )
        continue;

      const change: PickupChange = {
        revision: (known.get(id)?.revision ?? 0) + 1,
        source: source.current,
        arrival: arrival && {
          arrivedAt: arrival.arrivedAt,
          status: arrival.status,
        },
        expectedAt,
      };
      known.set(id, change);
      changes[id] = change;
    }
    if (Object.keys(changes).length > 0) {
      saveDemoPickups(day, known);
      const connection = sync.current;
      if (connection?.day === day) {
        connection.channel.postMessage({
          type: 'changes',
          changes,
        } satisfies PickupMessage);
      }
    }
  }

  return [
    daily.day === day ? daily.state : emptyPickups,
    updatePickups,
  ] as const;
}
