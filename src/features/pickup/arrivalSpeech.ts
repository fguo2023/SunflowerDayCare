import { useCallback, useEffect, useRef, useState } from 'react';
import type { Locale } from '../../app/locale';
import {
  restoreAtFirstGesture,
  saveDisplaySound,
  savedDisplaySoundOn,
} from './displaySoundSetting';
import {
  legacyRelationship,
  relationshipLabel,
  type RelationshipChoice,
} from './guardianRelationship';

export type ArrivalSpeechStatus =
  | 'off'
  | 'on'
  /** Saved as on; waits for the first tap after a reload. */
  | 'waiting'
  | 'unavailable'
  | 'failed';

/**
 * Select only voices the browser reports as local, with no remote voice fallback.
 */
export function localArrivalVoice(
  voices: readonly SpeechSynthesisVoice[],
  locale: Locale,
) {
  const language = locale === 'zh-CN' ? 'zh' : 'en';
  return voices.find(
    (voice) =>
      voice.localService && voice.lang.toLowerCase().split('-')[0] === language,
  );
}

export type ArrivalAnnouncement = {
  label: string;
  /** Only the relationship is read aloud, never the adult's name. */
  relationship?: RelationshipChoice;
  /** Set for a parent on the way: whole minutes until the expected arrival. */
  minutesAway?: number;
  /** A parent at the door for drop-off, before check-in (owner, 2026-12-29). */
  dropoff?: true;
};

export function arrivalAnnouncement(
  {
    label,
    relationship = legacyRelationship,
    minutesAway,
    dropoff,
  }: ArrivalAnnouncement,
  locale: Locale,
) {
  const who = relationshipLabel(
    relationship,
    (text) => text[locale === 'en' ? 0 : 1],
  );
  if (dropoff)
    return locale === 'zh-CN'
      ? `${label}，${who}送孩子到了，请准备签到。`
      : `${label}, ${who} is here for drop-off. Please get ready to check in.`;
  if (minutesAway !== undefined)
    return locale === 'zh-CN'
      ? `${label}：${who}还有${minutesAway}分钟到园。请准备。`
      : `${label}: ${who} will arrive in ${minutesAway} ${minutesAway === 1 ? 'minute' : 'minutes'}. Please get ready.`;
  return locale === 'zh-CN'
    ? `${label}，${who}到园接领，请准备离园。`
    : `${label}, ${who} has arrived for pickup. Please get ready to go home.`;
}

export type AnnouncedEstimate = {
  expectedAt: Date;
  relationship: RelationshipChoice;
};

/**
 * Estimates that are new or moved since the last confirmed snapshot, as
 * announcements. A child whose adult has already arrived, a child not on the
 * board and an estimate already due are skipped.
 */
export function estimateAnnouncements(
  previous: ReadonlyMap<string, number>,
  current: ReadonlyMap<string, AnnouncedEstimate>,
  labels: ReadonlyMap<string, string>,
  arrived: ReadonlySet<string>,
  now: number,
): ArrivalAnnouncement[] {
  const announcements: ArrivalAnnouncement[] = [];
  for (const [studentId, { expectedAt, relationship }] of current) {
    if (previous.get(studentId) === expectedAt.getTime()) continue;
    const label = labels.get(studentId);
    const minutesAway = Math.round((expectedAt.getTime() - now) / 60_000);
    if (label === undefined || arrived.has(studentId) || minutesAway < 1)
      continue;
    announcements.push({ label, relationship, minutesAway });
  }
  return announcements;
}

const voiceWaitMs = 3000;

/**
 * Safari on iPad returns an empty voice list until the voices finish loading,
 * so wait for `voiceschanged` (with a short poll as a fallback) before giving up.
 */
export function waitForVoices(
  synth: SpeechSynthesis,
  timeoutMs = voiceWaitMs,
): Promise<SpeechSynthesisVoice[]> {
  const ready = synth.getVoices();
  if (ready.length > 0) return Promise.resolve(ready);
  return new Promise((resolve) => {
    const finish = () => {
      clearInterval(poll);
      clearTimeout(timeout);
      synth.removeEventListener?.('voiceschanged', check);
      resolve(synth.getVoices());
    };
    const check = () => {
      if (synth.getVoices().length > 0) finish();
    };
    synth.addEventListener?.('voiceschanged', check);
    const poll = setInterval(check, 250);
    const timeout = setTimeout(finish, timeoutMs);
  });
}

function speechSynthesisOrUndefined() {
  return typeof window !== 'undefined' &&
    window.speechSynthesis &&
    typeof SpeechSynthesisUtterance !== 'undefined'
    ? window.speechSynthesis
    : undefined;
}

export function useArrivalSpeech(locale: Locale) {
  const [status, setStatus] = useState<ArrivalSpeechStatus>('off');
  const enabled = useRef(false);
  const currentLocale = useRef(locale);
  const generation = useRef(0);
  // Announcements wait in order behind the voice list on first use.
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    currentLocale.current = locale;
  }, [locale]);

  const stop = useCallback(() => {
    generation.current += 1;
    queue.current = Promise.resolve();
    speechSynthesisOrUndefined()?.cancel();
  }, []);

  const disable = useCallback(
    (next: ArrivalSpeechStatus) => {
      enabled.current = false;
      setStatus(next);
      stop();
    },
    [stop],
  );

  const speak = useCallback(
    (text: string, delayMs = 0) => {
      const synth = speechSynthesisOrUndefined();
      if (!synth) {
        disable('unavailable');
        return;
      }
      const speechGeneration = generation.current;
      queue.current = queue.current.then(async () => {
        // Waits for the arrival tune to finish; stop() cancels it all.
        if (delayMs > 0)
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        if (!enabled.current || generation.current !== speechGeneration) return;
        const voices = await waitForVoices(synth);
        if (!enabled.current || generation.current !== speechGeneration) return;
        const voice = localArrivalVoice(voices, currentLocale.current);
        if (!voice) {
          disable('unavailable');
          return;
        }
        try {
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.voice = voice;
          utterance.lang = voice.lang;
          utterance.onerror = (event) => {
            // Cancelling queued speech is not a failure.
            if (event.error === 'canceled' || event.error === 'interrupted')
              return;
            if (enabled.current && generation.current === speechGeneration)
              disable('failed');
          };
          synth.speak(utterance);
        } catch {
          disable('failed');
        }
      });
    },
    [disable],
  );

  // Turns voice on; confirm says so aloud.
  const enable = useCallback(
    (confirm: boolean) => {
      const synth = speechSynthesisOrUndefined();
      if (!synth) {
        setStatus('unavailable');
        return;
      }
      // iPad only allows speech that starts inside a tap; an empty utterance
      // unlocks it without sending or saying anything.
      try {
        synth.speak(new SpeechSynthesisUtterance(''));
      } catch {
        // The real check below reports a failure if speech is blocked.
      }
      enabled.current = true;
      setStatus('on');
      if (confirm)
        speak(
          currentLocale.current === 'zh-CN'
            ? '语音播报已开启'
            : 'Voice announcements are on',
        );
    },
    [speak],
  );

  const toggle = useCallback(() => {
    if (enabled.current) {
      saveDisplaySound('voice', false);
      disable('off');
      return;
    }
    saveDisplaySound('voice', true);
    enable(true);
  }, [disable, enable]);

  // Brings back voice that was on before the reload, at the first tap.
  useEffect(() => {
    if (enabled.current || !savedDisplaySoundOn('voice')) return;
    if (!speechSynthesisOrUndefined()) return;
    setStatus('waiting');
    return restoreAtFirstGesture('voice', () => {
      if (!enabled.current) enable(false);
    });
  }, [enable]);

  const announce = useCallback(
    (arrivals: readonly ArrivalAnnouncement[], afterMs = 0) => {
      if (!enabled.current) return;
      // Several arrivals are read one after another, after the tune.
      arrivals.forEach((arrival, index) =>
        speak(
          arrivalAnnouncement(arrival, currentLocale.current),
          index === 0 ? afterMs : 0,
        ),
      );
    },
    [speak],
  );

  useEffect(
    () => () => {
      enabled.current = false;
      stop();
      // Show the button as off whenever speech was switched off here (for
      // example by a hot reload during development), so it never looks on
      // while staying silent.
      setStatus((current) =>
        current === 'on' || current === 'waiting' ? 'off' : current,
      );
    },
    [stop],
  );

  return { status, toggle, announce, stop };
}
