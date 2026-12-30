import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  readDemoFamilies,
  readDemoPickups,
  saveDemoFamilies,
  saveDemoPickups,
  type PickupChange,
} from '../../src/features/pickup/demoPickupSession';

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

test('restores only the preset caregivers’ selected preset child cards', () => {
  const guardians = ['demo-parent', 'demo-parent-2'];
  const children = new Set(['avery', 'blair', 'casey']);
  saveDemoFamilies(
    {
      'demo-parent': ['blair', 'avery', 'blair', 'custom-child'],
      'demo-parent-2': [],
      'custom-parent': ['avery'],
    },
    guardians,
    children,
  );
  expect(readDemoFamilies(guardians, children)).toEqual({
    'demo-parent': ['blair', 'avery'],
    'demo-parent-2': [],
  });
});

test('restores the saved arrival and original countdown deadline only for the same school day', () => {
  const day = '2026-12-12';
  const changes = new Map<string, PickupChange>([
    [
      'casey',
      {
        revision: 1,
        source: 'sample',
        dropoff: { expectedAt: 2000, arrived: true },
      },
    ],
    ['avery', { revision: 2, source: 'sample', expectedAt: new Date(300_000) }],
    [
      'blair',
      {
        revision: 1,
        source: 'sample',
        arrival: { arrivedAt: new Date(1_000), status: 'arrived' },
      },
    ],
  ]);
  saveDemoPickups(day, changes);
  expect(readDemoPickups(day, ['avery', 'blair', 'casey'])).toEqual(changes);
  expect(readDemoPickups(day, ['avery'])).toEqual(
    new Map([['avery', changes.get('avery')]]),
  );
  expect(readDemoPickups('2026-12-13', ['avery', 'blair', 'casey']).size).toBe(
    0,
  );
  expect(readDemoPickups(day, ['avery', 'blair', 'casey'], 3_000).size).toBe(0);
  saveDemoPickups(day, changes, 3_000);
  expect(readDemoPickups(day, ['avery', 'blair', 'casey'], 3_000)).toEqual(
    changes,
  );
});
