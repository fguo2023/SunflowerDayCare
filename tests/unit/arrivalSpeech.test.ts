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

test('announces the student, getting ready to leave and a parent arrival', () => {
  expect(arrivalAnnouncement('Avery H.', 'zh-CN')).toBe(
    'Avery H.，开始准备离园，有家长到达。',
  );
  expect(arrivalAnnouncement('Avery H.', 'en')).toBe(
    'Avery H., please get ready to go home. A parent has arrived.',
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
