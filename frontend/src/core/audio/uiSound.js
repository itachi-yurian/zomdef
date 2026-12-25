import { sound } from './bus.js';

/** These have a sound of their own: what they do in the world, what they buy, or the dialog they close. */
const SILENT = '.abtn:not([data-clicks]), .hotbar:not(.build-bar) *, .joystick, #btn-learn, #inventory .card, [aria-label="Close"], [data-quiet]';
const PRESS = '.btn.primary, .btn.accent, .btn.big, .brand, .mode-card, .menu-card, #btn-play';
const BACK = '#btn-leave, .btn.danger';

/**
 * Every button of the interface clicks, without each of them having to say so: a full press for the big
 * ones, a tap for the rest, a lower one for closing and going back, up or down for switches.
 */
export function initUiSound(root = document) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest?.('button, a[href], summary, [role="button"], [role="tab"]');
    if (!b || b.disabled || b.closest(SILENT)) return;
    sound.play(b.matches(BACK) ? 'back' : b.matches(PRESS) ? 'press' : 'tap');
  }, { capture: true, passive: true });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches?.('input[type="checkbox"]')) sound.play(t.checked ? 'toggle_on' : 'toggle_off');
    else if (t.matches?.('input[type="range"], select')) sound.play('tap');
  }, { capture: true, passive: true });
}
