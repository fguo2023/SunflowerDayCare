/**
 * Focus rings only for keyboard and remote users (owner, 2026-12-28): a tap
 * or click never leaves a highlighted border on a button or field. Tab or an
 * arrow key turns the rings on; the next pointer press turns them off.
 */
const navigationKeys = new Set([
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

function typingIn(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement &&
        !['checkbox', 'radio', 'button', 'submit'].includes(target.type)))
  );
}

export function installKeyboardFocus(root = document.documentElement) {
  const keydown = (event: KeyboardEvent) => {
    if (!navigationKeys.has(event.key)) return;
    // Arrow keys move the caret while typing; Tab still moves focus.
    if (event.key !== 'Tab' && typingIn(event.target)) return;
    root.dataset.keyboard = 'true';
  };
  const pointerdown = () => {
    delete root.dataset.keyboard;
  };
  document.addEventListener('keydown', keydown, true);
  document.addEventListener('pointerdown', pointerdown, true);
  return () => {
    document.removeEventListener('keydown', keydown, true);
    document.removeEventListener('pointerdown', pointerdown, true);
  };
}
