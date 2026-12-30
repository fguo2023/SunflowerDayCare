import type { DemoDropoff, DemoPickup } from './PickupDemo';

const familyKey = 'sunflower-connect-demo-families:v1';
const pickupKey = 'sunflower-connect-demo-pickup-session:v1';

export type DemoFamilies = Record<string, string[] | undefined>;

export type PickupChange = {
  revision: number;
  source: string;
  arrival?: Pick<DemoPickup, 'arrivedAt' | 'status'>;
  expectedAt?: Date;
  dropoff?: DemoDropoff;
};

function readSession(key: string): unknown {
  if (typeof window === 'undefined') return undefined;
  try {
    const value = window.sessionStorage.getItem(key);
    return value === null ? undefined : JSON.parse(value);
  } catch {
    return undefined;
  }
}

function writeSession(key: string, value: unknown) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The preview can continue in memory if session storage is unavailable.
  }
}

function presetSelections(
  families: DemoFamilies | undefined,
  guardians: readonly string[],
  presetIds: ReadonlySet<string>,
): DemoFamilies {
  return Object.fromEntries(
    guardians.flatMap((id) => {
      const children = families?.[id];
      return Array.isArray(children)
        ? [[id, [...new Set(children.filter((child) => presetIds.has(child)))]]]
        : [];
    }),
  );
}

export function readDemoFamilies(
  guardians: readonly string[],
  presetIds: ReadonlySet<string>,
) {
  return presetSelections(
    readSession(familyKey) as DemoFamilies | undefined,
    guardians,
    presetIds,
  );
}

export function saveDemoFamilies(
  families: DemoFamilies,
  guardians: readonly string[],
  presetIds: ReadonlySet<string>,
) {
  writeSession(familyKey, presetSelections(families, guardians, presetIds));
}

type StoredChange = {
  revision: number;
  source: string;
  arrival?: { at: number; status: DemoPickup['status'] };
  expectedAt?: number;
  dropoff?: DemoDropoff;
};

function readTime(time: number | undefined) {
  if (time === undefined || !Number.isFinite(time)) return undefined;
  const date = new Date(time);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function readDemoPickups(
  day: string,
  presetIds: Iterable<string>,
  version = 0,
): Map<string, PickupChange> {
  const saved = readSession(pickupKey) as
    | {
        day: string;
        version?: number;
        changes: Record<string, StoredChange | undefined>;
      }
    | undefined;
  const changes = new Map<string, PickupChange>();
  if (saved?.day !== day || (saved.version ?? 0) !== version || !saved.changes)
    return changes;

  for (const id of presetIds) {
    const stored = saved.changes[id];
    if (
      !stored ||
      !Number.isSafeInteger(stored.revision) ||
      stored.revision < 1 ||
      typeof stored.source !== 'string'
    )
      continue;

    const at = readTime(stored.arrival?.at);
    const status = stored.arrival?.status;
    const arrival =
      at &&
      (status === 'arrived' || status === 'cancelled' || status === 'completed')
        ? { arrivedAt: at, status }
        : undefined;
    changes.set(id, {
      revision: stored.revision,
      source: stored.source,
      arrival,
      expectedAt: readTime(stored.expectedAt),
      ...(readTime(stored.dropoff?.expectedAt) && { dropoff: stored.dropoff }),
    });
  }
  return changes;
}

export function saveDemoPickups(
  day: string,
  changes: ReadonlyMap<string, PickupChange>,
  version = 0,
) {
  writeSession(pickupKey, {
    day,
    version,
    changes: Object.fromEntries(
      Array.from(
        changes,
        ([id, { revision, source, arrival, expectedAt, dropoff }]) => [
          id,
          {
            revision,
            source,
            arrival: arrival && {
              at: arrival.arrivedAt.getTime(),
              status: arrival.status,
            },
            expectedAt: expectedAt?.getTime(),
            dropoff,
          } satisfies StoredChange,
        ],
      ),
    ),
  });
}
