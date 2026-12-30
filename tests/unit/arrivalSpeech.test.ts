import { afterEach, expect, test, vi } from 'vitest';
import {
  arrivalAnnouncement,
  estimateAnnouncements,
  localArrivalVoice,
  waitForVoices,
} from '../../src/features/pickup/arrivalSpeech';

afterEach(() => {
  vi.useRealTimers();
});

const voice = (lang: string, localService = true) =>
  ({ lang, localService, name: lang }) as SpeechSynthesisVoice;

function fakeSynth(initial: SpeechSynthesisVoice[]) {
  let voices = initial;
  const listeners = new Set<() => void>();
  return {
    synth: {
      getVoices: () => voices,
      addEventListener: (_: string, listener: () => void) =>
        listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) =>
        listeners.delete(listener),
    } as unknown as SpeechSynthesis,
    load(next: SpeechSynthesisVoice[]) {
      voices = next;
      for (const listener of listeners) listener();
    },
    listenerCount: () => listeners.size,
  };
}

test('announces the student and who has arrived, by relationship only', () => {
  const mother = { relationship: 'mother', relationshipNote: '' } as const;
  expect(
    arrivalAnnouncement({ label: 'Avery H.', relationship: mother }, 'zh-CN'),
  ).toBe('Avery H.，妈妈到园接领，请准备离园。');
  expect(
    arrivalAnnouncement({ label: 'Avery H.', relationship: mother }, 'en'),
  ).toBe(
    'Avery H., Mother has arrived for pickup. Please get ready to go home.',
  );
  const aunt = { relationship: 'other', relationshipNote: '姑姑' } as const;
  expect(
    arrivalAnnouncement({ label: 'Avery H.', relationship: aunt }, 'zh-CN'),
  ).toBe('Avery H.，姑姑到园接领，请准备离园。');
});

test('announces a drop-off arrival so staff get ready to check the child in', () => {
  const father = { relationship: 'father', relationshipNote: '' } as const;
  const dropoff = {
    label: 'Avery H.',
    relationship: father,
    dropoff: true,
  } as const;
  expect(arrivalAnnouncement(dropoff, 'zh-CN')).toBe(
    'Avery H.，爸爸送孩子到了，请准备签到。',
  );
  expect(arrivalAnnouncement(dropoff, 'en')).toBe(
    'Avery H., Father is here for drop-off. Please get ready to check in.',
  );
});

test('falls back to a parent when no relationship was recorded', () => {
  expect(arrivalAnnouncement({ label: 'Avery H.' }, 'zh-CN')).toBe(
    'Avery H.，家长到园接领，请准备离园。',
  );
});

test('waits for Safari to load its voices instead of reporting none', async () => {
  const fake = fakeSynth([]);
  const pending = waitForVoices(fake.synth, 3000);
  fake.load([voice('zh-CN'), voice('en-US')]);
  const voices = await pending;
  expect(localArrivalVoice(voices, 'zh-CN')?.lang).toBe('zh-CN');
  expect(fake.listenerCount()).toBe(0);
});

test('gives up after the timeout when a device has no voices', async () => {
  vi.useFakeTimers();
  const fake = fakeSynth([]);
  const pending = waitForVoices(fake.synth, 3000);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await pending).toEqual([]);
  expect(fake.listenerCount()).toBe(0);
});

test('still uses only on-device voices', async () => {
  const fake = fakeSynth([voice('zh-CN', false)]);
  expect(localArrivalVoice(await waitForVoices(fake.synth), 'zh-CN')).toBe(
    undefined,
  );
});

test('a parent on the way is read with the minutes left', () => {
  const father = { relationship: 'father', relationshipNote: '' } as const;
  expect(
    arrivalAnnouncement(
      { label: 'Sample A', relationship: father, minutesAway: 15 },
      'zh-CN',
    ),
  ).toBe('Sample A：爸爸还有15分钟到园。请准备。');
  expect(
    arrivalAnnouncement(
      { label: 'Sample A', relationship: father, minutesAway: 1 },
      'en',
    ),
  ).toBe('Sample A: Father will arrive in 1 minute. Please get ready.');
});

test('only new or moved estimates are announced', () => {
  const now = Date.UTC(2026, 11, 27, 16);
  const father = { relationship: 'father', relationshipNote: '' } as const;
  const at = (minutes: number) => ({
    expectedAt: new Date(now + minutes * 60_000),
    relationship: father,
  });
  const labels = new Map([
    ['a', 'Sample A'],
    ['b', 'Sample B'],
    ['c', 'Sample C'],
    ['d', 'Sample D'],
  ]);
  const previous = new Map([['a', now + 10 * 60_000]]);
  const current = new Map([
    ['a', at(10)], // unchanged
    ['b', at(15)], // new
    ['c', at(20)], // already arrived
    ['d', at(0)], // already due
    ['x', at(5)], // not on the board
  ]);
  expect(
    estimateAnnouncements(previous, current, labels, new Set(['c']), now),
  ).toEqual([{ label: 'Sample B', relationship: father, minutesAway: 15 }]);
  // A changed time is read again.
  expect(
    estimateAnnouncements(
      previous,
      new Map([['a', at(25)]]),
      labels,
      new Set(),
      now,
    ),
  ).toEqual([{ label: 'Sample A', relationship: father, minutesAway: 25 }]);
});
