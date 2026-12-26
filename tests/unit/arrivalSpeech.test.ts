import { afterEach, expect, test, vi } from 'vitest';
import {
  arrivalAnnouncement,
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
