import { useCallback, useEffect, useRef, useState } from 'react';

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

export function playArrivalChime(context: AudioContext) {
  const start = context.currentTime + 0.01;
  [880, 1318.5].forEach((frequency, index) => {
    const at = start + index * 0.18;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.55);
  });
}

export type ArrivalChimeStatus = 'off' | 'on' | 'blocked' | 'unsupported';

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
 */
export function useArrivalChime() {
  const context = useRef<AudioContext | undefined>(undefined);
  const enabled = useRef(false);
  const [status, setStatus] = useState<ArrivalChimeStatus>(() =>
    audioContextConstructor() ? 'off' : 'unsupported',
  );

  const toggle = useCallback(() => {
    if (enabled.current) {
      enabled.current = false;
      setStatus('off');
      void context.current?.suspend().catch(() => undefined);
      return;
    }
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
        // A test chime confirms the speaker and volume work.
        playArrivalChime(audio);
      })
      .catch(() => {
        enabled.current = false;
        setStatus('blocked');
      });
  }, []);

  const play = useCallback(() => {
    const audio = context.current;
    if (!enabled.current || !audio) return;
    if (audio.state === 'running') {
      playArrivalChime(audio);
      return;
    }
    void audio
      .resume()
      .then(() => playArrivalChime(audio))
      .catch(() => undefined);
  }, []);

  useEffect(
    () => () => {
      enabled.current = false;
      void context.current?.close().catch(() => undefined);
      context.current = undefined;
    },
    [],
  );

  return { status, toggle, play };
}
