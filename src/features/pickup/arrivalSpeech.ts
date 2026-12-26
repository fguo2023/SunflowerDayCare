import { useCallback, useEffect, useRef, useState } from 'react';
import type { Locale } from '../../app/locale';
import {
  legacyRelationship,
  relationshipLabel,
  type RelationshipChoice,
} from './guardianRelationship';

export type ArrivalSpeechStatus = 'off' | 'on' | 'unavailable' | 'failed';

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
};

export function arrivalAnnouncement(
  { label, relationship = legacyRelationship }: ArrivalAnnouncement,
  locale: Locale,
) {
  const who = relationshipLabel(
    relationship,
    (text) => text[locale === 'en' ? 0 : 1],
  );
  return locale === 'zh-CN'
    ? `${label}，${who}到园接领，请准备离园。`
    : `${label}, ${who} has arrived for pickup. Please get ready to go home.`;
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
    (text: string) => {
      const synth = speechSynthesisOrUndefined();
      if (!synth) {
        disable('unavailable');
        return;
      }
      const speechGeneration = generation.current;
      queue.current = queue.current.then(async () => {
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

  const toggle = useCallback(() => {
    if (enabled.current) {
      disable('off');
      return;
    }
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
    speak(
      currentLocale.current === 'zh-CN'
        ? '语音播报已开启'
        : 'Voice announcements are on',
    );
  }, [disable, speak]);

  const announce = useCallback(
    (arrivals: readonly ArrivalAnnouncement[]) => {
      if (!enabled.current) return;
      // Several arrivals are read one after another.
      for (const arrival of arrivals)
        speak(arrivalAnnouncement(arrival, currentLocale.current));
    },
    [speak],
  );

  useEffect(
    () => () => {
      enabled.current = false;
      stop();
    },
    [stop],
  );

  return { status, toggle, announce, stop };
}
