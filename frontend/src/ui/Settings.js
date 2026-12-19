import { el, modal } from './dom.js';

const KEY = 'zd.settings';
const DEFAULTS = { showFps: false, showNames: true, showMinimap: true, sound: true };

export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}

/** Settings dialog. Every toggle here is live and persisted. */
export function openSettings(settings) {
  const row = (key, label, hint) => {
    const input = el('input', { type: 'checkbox', id: `set-${key}`, ...(settings[key] ? { checked: true } : {}) });
    input.addEventListener('change', () => {
      settings[key] = input.checked;
      localStorage.setItem(KEY, JSON.stringify(settings));
    });
    return el('label', { class: 'setting', for: `set-${key}` },
      el('span', {}, el('b', { text: label }), el('small', { text: hint })), input, el('i', { class: 'switch' }));
  };
  return modal('Settings', el('div', { class: 'settings' },
    row('showNames', 'Player names', 'Show names above characters'),
    row('showMinimap', 'Minimap', 'Show the minimap in matches'),
    row('sound', 'Sound effects', 'Synthesized game sounds'),
    row('showFps', 'FPS counter', 'Show frames per second in the HUD')));
}
