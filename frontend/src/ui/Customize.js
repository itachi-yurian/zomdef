import { HATS, COLORS, SKINS, DEFAULT_LOOK, sanitizeLook, lookUnlocked, levelForXp, xpForLevel, PLAYER_COLORS } from '@zd/shared';
import { el, modal } from './dom.js';
import { icon } from './icons.js';
import { drawPlayer } from '../core/art/characters.js';

const LOOK_KEY = 'zd.look';
const XP_KEY = 'zd.xp';
const PROGRESS_KEY = 'zd.progress';

/**
 * Unlockable looks. Your level comes from the server: guests carry it in a server-signed token
 * (stored here), signed-in players from their account. The server re-checks every choice, so a
 * locked item picked by editing the page is simply ignored in the match.
 */
export const progress = {
  get xp() { return Math.max(0, Number(localStorage.getItem(XP_KEY)) || 0); },
  get level() { return levelForXp(this.xp); },
  get token() { return localStorage.getItem(PROGRESS_KEY) || undefined; },
  /** Keep the best progress we have been given (a server with a different key would hand out a fresh 0-xp token). */
  save(token, xp) {
    if (!(xp >= this.xp)) return false;
    if (token) localStorage.setItem(PROGRESS_KEY, token);
    localStorage.setItem(XP_KEY, String(xp));
    return true;
  },
  setAccountXp(xp) { this.accountXp = xp; },
  shownLevel() { return levelForXp(this.accountXp ?? this.xp); },
  /** Best wave cleared (kept by the menu from what the server says): unlocks the milestone looks. */
  get best() { return Math.max(0, Number(localStorage.getItem('zd.best')) || 0); },
};

export function loadLook() {
  try { return { ...DEFAULT_LOOK, ...JSON.parse(localStorage.getItem(LOOK_KEY)) }; } catch { return { ...DEFAULT_LOOK }; }
}
function saveLook(look) { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); }

/** Draws the character preview (the same painter the game uses). */
function paintPreview(canvas, look) {
  const g = canvas.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = canvas.clientWidth || 180, H = canvas.clientHeight || 180, S = Math.min(W, H * 1.2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  g.clearRect(0, 0, canvas.width, canvas.height);
  const color = COLORS.find((c) => c.id === look.color)?.value ?? PLAYER_COLORS[1];
  const p = { color, skin: '#ffd7a8', hair: '#7a5232', style: 1, hat: look.hat, wskin: look.skin, moving: false, phase: 0, kick: 0, swing: 0 };
  const k = (S / 180) * 2.6;
  for (const [fx, weapon, aim] of [[-0.2, 'assault_rifle', -0.5], [0.2, 'axe', -0.9]]) {
    g.setTransform(dpr * k, 0, 0, dpr * k, (W / 2 + fx * S) * dpr, H * 0.55 * dpr);
    g.rotate(aim);
    drawPlayer(g, p, weapon, false, false, 0);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}

/** Opens the Customize dialog. `onChange(look)` is called with every (server-safe) change. */
export function openCustomize({ onChange }) {
  const level = progress.shownLevel(), xp = progress.accountXp ?? progress.xp;
  const best = progress.best;
  let look = sanitizeLook(loadLook(), level, best);
  const preview = el('canvas', { class: 'look-preview', 'aria-label': 'Character preview' });
  const next = xpForLevel(level + 1), cur = xpForLevel(level);
  const head = el('div', { class: 'look-level' },
    el('div', { class: 'lvl-badge' }, el('small', { text: 'LEVEL' }), el('b', { text: String(level) })),
    el('div', { class: 'grow' },
      el('div', { class: 'bar xp' }, el('i', { style: `width:${Math.min(100, ((xp - cur) / Math.max(1, next - cur)) * 100)}%` })),
      el('small', { class: 'muted', text: `${xp} XP · ${next - xp} XP to level ${level + 1}. Play matches to earn XP and unlock more looks. 🏆 looks are rewards for clearing waves.` })));
  const section = (title, kind, list) => el('div', { class: 'look-section' },
    el('span', { class: 'label', text: title }),
    el('div', { class: 'look-tiles', role: 'radiogroup', 'aria-label': title }, list.map((it) => {
      const locked = !lookUnlocked(it, level, best);
      const need = it.wave ? `Clear wave ${it.wave}` : `Unlocks at level ${it.level}`;
      const tile = el('button', {
        class: `look-tile${look[kind] === it.id ? ' on' : ''}${locked ? ' locked' : ''}`, role: 'radio', 'aria-checked': String(look[kind] === it.id),
        'data-look': `${kind}:${it.id}`, disabled: locked, title: locked ? need : it.wave ? `${it.name} (wave ${it.wave} reward)` : it.name,
        onClick: () => { look = { ...look, [kind]: it.id }; saveLook(look); render(); onChange?.(look); },
      },
      kind === 'color' ? el('i', { class: 'swatch-dot', style: `background:${it.value ?? 'conic-gradient(#ff5a5f,#ffc233,#7bd957,#3ea6ff,#c77dff,#ff5a5f)'}` }) : null,
      el('b', { text: it.name }),
      locked ? el('small', {}, icon('lock'), it.wave ? `Wave ${it.wave}` : `Lv ${it.level}`) : it.wave ? el('small', { class: 'wave-reward', text: `🏆 W${it.wave}` }) : null);
      return tile;
    })));
  const body = el('div', { class: 'customize' });
  const render = () => {
    body.replaceChildren(head, el('div', { class: 'look-wrap' }, preview,
      el('div', { class: 'look-lists' }, section('Hat', 'hat', HATS), section('Colour', 'color', COLORS), section('Weapon skin', 'skin', SKINS))));
    requestAnimationFrame(() => paintPreview(preview, look));
  };
  render();
  return modal('Customize', body, { wide: true });
}
