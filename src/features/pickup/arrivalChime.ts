import { useCallback, useEffect, useRef, useState } from 'react';
import {
  restoreAtFirstGesture,
  saveDisplaySound,
  savedDisplaySoundOn,
} from './displaySoundSetting';

type ChimePickup = { requestId: string; status: string };

/**
 * Decides which pickup arrivals deserve a chime. The first server snapshot of
 * a subscription, and the first one after the feed went offline or was
 * restarted, only records the current requests as a baseline, so earlier
 * arrivals are never replayed. Each request ID chimes at most once.
 */
export function createArrivalChimeTracker() {
  const seen = new Set<string>();
  let baseline = true;
  return {
    /** Call when the feed is offline, failed or resubscribing. */
    pause() {
      baseline = true;
    },
    /** Call with each server-confirmed snapshot; returns request IDs to chime for. */
    update(pickups: readonly ChimePickup[]) {
      const arrived = pickups
        .filter(({ status }) => status === 'arrived')
        .map(({ requestId }) => requestId);
      const fresh = baseline ? [] : arrived.filter((id) => !seen.has(id));
      for (const id of arrived) seen.add(id);
      baseline = false;
      return fresh;
    },
  };
}

/**
 * The arrival tune (owner, 2026-12-25): the school bell many children know
 * from home time, the Westminster Quarters (1793, public domain), played as
 * two phrases on a bright xylophone-and-bell tone. About three seconds; the
 * spoken announcement waits until it ends.
 */
const E6 = 1318.51;
const D6 = 1174.66;
const C6 = 1046.5;
const G5 = 783.99;
const beat = 0.32;

export const arrivalChimeNotes = [
  { frequency: E6, at: 0, length: 0.45 },
  { frequency: C6, at: beat, length: 0.45 },
  { frequency: D6, at: beat * 2, length: 0.45 },
  { frequency: G5, at: beat * 3, length: 0.7 },
  { frequency: G5, at: beat * 4.5, length: 0.45 },
  { frequency: D6, at: beat * 5.5, length: 0.45 },
  { frequency: E6, at: beat * 6.5, length: 0.45 },
  { frequency: C6, at: beat * 7.5, length: 0.85 },
] as const;

/** Seconds from the first note until the tune has faded out. */
export const arrivalChimeSeconds = Math.max(
  ...arrivalChimeNotes.map(({ at, length }) => at + length + 0.05),
);

export function playArrivalChime(context: AudioContext) {
  const start = context.currentTime + 0.01;
  for (const note of arrivalChimeNotes) {
    // A mallet tone, with a soft octave above it that rings like a bell.
    for (const [type, multiple, volume] of [
      ['triangle', 1, 0.2],
      ['sine', 2, 0.05],
    ] as const) {
      const at = start + note.at;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(note.frequency * multiple, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + note.length);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + note.length + 0.05);
    }
  }
}

export type ArrivalChimeStatus =
  | 'off'
  | 'on'
  /** Saved as on; waits for the first tap after a reload. */
  | 'waiting'
  | 'blocked'
  | 'unsupported';

function audioContextConstructor() {
  if (typeof window === 'undefined') return undefined;
  const scope = window as typeof window & {
    webkitAudioContext?: typeof AudioContext;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

/**
 * Sound stays off until staff press the button: browsers only allow audio
 * after a user gesture, and a display should never start chiming by itself.
 * The choice is remembered: after a reload, sound that was on comes back at
 * the first tap anywhere on the page.
 */
export function useArrivalChime() {
  const context = useRef<AudioContext | undefined>(undefined);
  const enabled = useRef(false);
  const [status, setStatus] = useState<ArrivalChimeStatus>(() =>
    audioContextConstructor() ? 'off' : 'unsupported',
  );

  // Turns sound on; testChime plays the tune to confirm the speaker works.
  const enable = useCallback((testChime: boolean) => {
    const AudioContextType = audioContextConstructor();
    if (!AudioContextType) {
      setStatus('unsupported');
      return;
    }
    try {
      context.current ??= new AudioContextType();
    } catch {
      setStatus('unsupported');
      return;
    }
    const audio = context.current;
    void audio
      .resume()
      .then(() => {
        if (audio.state !== 'running') throw new Error('Audio is blocked');
        enabled.current = true;
        setStatus('on');
        if (testChime) playArrivalChime(audio);
      })
      .catch(() => {
        enabled.current = false;
        setStatus('blocked');
      });
  }, []);

  const toggle = useCallback(() => {
    if (enabled.current) {
      enabled.current = false;
      setStatus('off');
      saveDisplaySound('chime', false);
      void context.current?.suspend().catch(() => undefined);
      return;
    }
    saveDisplaySound('chime', true);
    enable(true);
  }, [enable]);

  // Brings back sound that was on before the reload, quietly.
  useEffect(() => {
    if (enabled.current || !savedDisplaySoundOn('chime')) return;
    if (!audioContextConstructor()) return;
    setStatus('waiting');
    return restoreAtFirstGesture('chime', () => {
      if (!enabled.current) enable(false);
    });
  }, [enable]);

  /** Plays the tune; returns how many seconds it lasts (0 when sound is off). */
  const play = useCallback(() => {
    const audio = context.current;
    if (!enabled.current || !audio) return 0;
    if (audio.state === 'running') {
      playArrivalChime(audio);
    } else {
      void audio
        .resume()
        .then(() => playArrivalChime(audio))
        .catch(() => undefined);
    }
    return arrivalChimeSeconds;
  }, []);

  useEffect(
    () => () => {
      enabled.current = false;
      void context.current?.close().catch(() => undefined);
      context.current = undefined;
      setStatus((current) =>
        current === 'on' || current === 'waiting' ? 'off' : current,
      );
    },
    [],
  );

  return { status, toggle, play };
}
