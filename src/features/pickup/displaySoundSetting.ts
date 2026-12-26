/**
 * The display remembers whether sound and voice were on (owner, 2026-12-25).
 * Browsers only let a page start audio or speech after someone touches it,
 * so a saved "on" is restored at the first tap or key press anywhere on the
 * page. Only this on/off choice is stored on the device: no names or other
 * private data.
 */
export const displaySoundKeys = {
  chime: 'sunflower-connect-display-chime',
  voice: 'sunflower-connect-display-voice',
} as const;

export type DisplaySound = keyof typeof displaySoundKeys;

export function savedDisplaySoundOn(sound: DisplaySound) {
  try {
    return window.localStorage.getItem(displaySoundKeys[sound]) === 'on';
  } catch {
    return false;
  }
}

export function saveDisplaySound(sound: DisplaySound, on: boolean) {
  try {
    window.localStorage.setItem(displaySoundKeys[sound], on ? 'on' : 'off');
  } catch {
    // The choice still applies until the page reloads.
  }
}

// Events that count as a user gesture for audio and speech, including on
// iPad Safari.
const gestureEvents = ['click', 'touchend', 'keydown'] as const;

/**
 * Calls restore once, at the first gesture on the page. A tap on this
 * sound's own button is left to that button, which turns the sound on.
 * Returns a function that stops waiting.
 */
export function restoreAtFirstGesture(
  sound: DisplaySound,
  restore: () => void,
) {
  const stop = () => {
    for (const name of gestureEvents)
      document.removeEventListener(name, handle, true);
  };
  function handle(event: Event) {
    stop();
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(`[data-display-sound="${sound}"]`)
    )
      return;
    restore();
  }
  for (const name of gestureEvents)
    document.addEventListener(name, handle, true);
  return stop;
}
