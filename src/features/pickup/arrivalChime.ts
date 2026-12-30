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
 * Decides which drop-off arrivals (a parent tapping I'm here before
 * check-in) deserve the morning tune, with the same baseline rule as
 * pickups: the first confirmed snapshot after (re)subscribing only records
 * who is already here. A child chimes again only after their arrival was
 * withdrawn and made anew.
 */
export function createDropoffChimeTracker() {
  const seen = new Set<string>();
  let baseline = true;
  return {
    pause() {
      baseline = true;
    },
    /** Returns the student IDs whose drop-off arrival is new. */
    update(times: ReadonlyMap<string, { arrived?: true }>) {
      const arrived = [...times]
        .filter(([, time]) => time.arrived === true)
        .map(([studentId]) => studentId);
      const fresh = baseline ? [] : arrived.filter((id) => !seen.has(id));
      seen.clear();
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

type ChimeNote = { frequency: number; at: number; length: number };

const tuneSeconds = (notes: readonly ChimeNote[]) =>
  Math.max(...notes.map(({ at, length }) => at + length + 0.05));

/** Seconds from the first note until the tune has faded out. */
export const arrivalChimeSeconds = tuneSeconds(arrivalChimeNotes);

/**
 * The morning drop-off tune (owner, 2026-12-29): a short rising "sunrise"
 * arpeggio, G C E G C, on the same mallet tone, so staff can tell a
 * drop-off from the evening school bell. About one and a half seconds.
 */
const G6 = 1567.98;
const C7 = 2093.0;
const step = 0.16;
export const dropoffChimeNotes = [
  { frequency: G5, at: 0, length: 0.35 },
  { frequency: C6, at: step, length: 0.35 },
  { frequency: E6, at: step * 2, length: 0.35 },
  { frequency: G6, at: step * 3, length: 0.4 },
  { frequency: C7, at: step * 4, length: 0.8 },
] as const;
export const dropoffChimeSeconds = tuneSeconds(dropoffChimeNotes);

export type ChimeTune = 'pickup' | 'dropoff';

export function playArrivalChime(
  context: AudioContext,
  notes: readonly ChimeNote[] = arrivalChimeNotes,
) {
  const start = context.currentTime + 0.01;
  for (const note of notes) {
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

  /** Plays a tune; returns how many seconds it lasts (0 when sound is off). */
  const play = useCallback((tune: ChimeTune = 'pickup') => {
    const audio = context.current;
    if (!enabled.current || !audio) return 0;
    const notes = tune === 'dropoff' ? dropoffChimeNotes : arrivalChimeNotes;
    if (audio.state === 'running') {
      playArrivalChime(audio, notes);
    } else {
      void audio
        .resume()
        .then(() => playArrivalChime(audio, notes))
        .catch(() => undefined);
    }
    return tune === 'dropoff' ? dropoffChimeSeconds : arrivalChimeSeconds;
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
