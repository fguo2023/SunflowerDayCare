import { useEffect, useRef, useState } from 'react';
import { currentDemoDayReset } from '../attendance/demoDayReset';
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
  return {
    pickups,
    pickupPlans,
    dropoffs: { ...state.dropoffs, [child.id]: change.dropoff },
  };
}

export function useDemoPickups(
  day: string,
  initialize: () => DemoPickupState,
  sharedChildren: ReadonlyMap<string, DemoChild> | undefined,
  version: number,
) {
  const [initial] = useState(() => {
    const changes = sharedChildren
      ? readDemoPickups(day, sharedChildren.keys(), version)
      : new Map<string, PickupChange>();
    let state = initialize();
    for (const [id, change] of changes) {
      const child = sharedChildren?.get(id);
      if (child) state = applyChange(state, child, change);
    }
    return { daily: { day, version, state }, changes };
  });
  const [daily, setDaily] = useState(initial.daily);
  const current = useRef(daily);
  const session = useRef({ day, version, changes: initial.changes });
  const source = useRef('');
  const sync = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (!sharedChildren) return;
    if (session.current.day !== day || session.current.version !== version) {
      session.current = { day, version, changes: new Map() };
      saveDemoPickups(day, session.current.changes, version);
    }
    source.current ||= Math.random().toString(36);
    if (typeof window.BroadcastChannel !== 'function') return;

    const channel = new window.BroadcastChannel(
      `sunflower-connect-preview-pickups:${day}${version ? `:${version}` : ''}`,
    );
    const changes = session.current.changes;
    sync.current = channel;

    channel.onmessage = ({ data }: MessageEvent<PickupMessage>) => {
      if (
        day !== schoolDayAt(Date.now()) ||
        version !== currentDemoDayReset(day)
      )
        return;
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
        current.current.day === day && current.current.version === version
          ? current.current.state
          : emptyPickups;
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

      current.current = { day, version, state: next };
      setDaily(current.current);
      saveDemoPickups(day, changes, version);
    };
    channel.postMessage({ type: 'request' } satisfies PickupMessage);

    return () => {
      sync.current = null;
      channel.close();
    };
  }, [day, sharedChildren, version]);

  function updatePickups(update: (state: DemoPickupState) => DemoPickupState) {
    if (day !== schoolDayAt(Date.now())) return;
    if (sharedChildren && version !== currentDemoDayReset(day)) return;
    const previous =
      current.current.day === day && current.current.version === version
        ? current.current.state
        : emptyPickups;
    const next = update(previous);
    if (previous === next) return;

    current.current = { day, version, state: next };
    setDaily(current.current);
    if (
      !sharedChildren ||
      session.current.day !== day ||
      session.current.version !== version
    )
      return;

    // Share only the preset child's state, without names or caregiver details.
    const known = session.current.changes;
    const changes: Record<string, PickupChange> = {};
    for (const id of sharedChildren.keys()) {
      const arrival = next.pickups.find((pickup) => pickup.child.id === id);
      const expectedAt = next.pickupPlans.find(
        (plan) => plan.child.id === id,
      )?.expectedAt;
      if (
        next.dropoffs?.[id] === previous.dropoffs?.[id] &&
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
        dropoff: next.dropoffs?.[id],
      };
      known.set(id, change);
      changes[id] = change;
    }
    if (Object.keys(changes).length > 0) {
      saveDemoPickups(day, known, version);
      sync.current?.postMessage({
        type: 'changes',
        changes,
      } satisfies PickupMessage);
    }
  }

  return [
    daily.day === day && daily.version === version ? daily.state : emptyPickups,
    updatePickups,
  ] as const;
}
