import { useEffect, useRef, useState } from 'react';
import type { DemoChild, DemoPickup, DemoPickupState } from './PickupDemo';
import { schoolDayAt } from './schoolPickupTime';

type PickupChange = {
  revision: number;
  source: string;
  arrival?: Pick<DemoPickup, 'arrivedAt' | 'status'>;
  expectedAt?: Date;
};

type PickupMessage =
  | { type: 'request' }
  | { type: 'changes'; changes: Record<string, PickupChange> };

const emptyPickups: DemoPickupState = { pickups: [], pickupPlans: [] };

export function useDemoPickups(
  day: string,
  initialize: () => DemoPickupState,
  sharedChildren: ReadonlyMap<string, DemoChild> | undefined,
) {
  const [daily, setDaily] = useState(() => ({ day, state: initialize() }));
  const current = useRef(daily);
  const sync = useRef<{
    day: string;
    channel: BroadcastChannel;
    source: string;
    changes: Map<string, PickupChange>;
  } | null>(null);

  useEffect(() => {
    if (!sharedChildren || typeof window.BroadcastChannel !== 'function')
      return;

    const channel = new window.BroadcastChannel(
      `sunflower-connect-preview-pickups:${day}`,
    );
    const changes = new Map<string, PickupChange>();
    sync.current = {
      day,
      channel,
      source: Math.random().toString(36),
      changes,
    };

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
        const pickups = next.pickups.filter((pickup) => pickup.child.id !== id);
        const pickupPlans = next.pickupPlans.filter(
          (plan) => plan.child.id !== id,
        );
        if (change.arrival) pickups.push({ child, ...change.arrival });
        if (change.expectedAt)
          pickupPlans.push({ child, expectedAt: change.expectedAt });
        next = { pickups, pickupPlans };
      }
      if (next === previous) return;

      current.current = { day, state: next };
      setDaily(current.current);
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
    const connection = sync.current;
    if (!sharedChildren || connection?.day !== day) return;

    // Share only the preset child's state, without names or caregiver details.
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
        revision: (connection.changes.get(id)?.revision ?? 0) + 1,
        source: connection.source,
        arrival: arrival && {
          arrivedAt: arrival.arrivedAt,
          status: arrival.status,
        },
        expectedAt,
      };
      connection.changes.set(id, change);
      changes[id] = change;
    }
    if (Object.keys(changes).length > 0) {
      connection.channel.postMessage({
        type: 'changes',
        changes,
      } satisfies PickupMessage);
    }
  }

  return [
    daily.day === day ? daily.state : emptyPickups,
    updatePickups,
  ] as const;
}
