import { HATS, COLORS, SKINS, DEFAULT_LOOK, sanitizeLook, lookUnlocked, levelForXp, xpForLevel, PLAYER_COLORS } from '@zd/shared';
import { el, modal, toast, errorText } from './dom.js';
import { icon } from './icons.js';
import { getAssets } from '../core/AssetManager.js';
import { drawPerson } from '../core/art/people.js';
import { Pen } from '../core/art/sheets.js';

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
  /** Coins and bought shop looks, as the server last said (accounts: from the database; guests: their signed token). */
  get coins() { return Math.max(0, Number(localStorage.getItem('zd.coins')) || 0); },
  get owned() { try { const o = JSON.parse(localStorage.getItem('zd.owned')); return Array.isArray(o) ? o : []; } catch { return []; } },
  setShop(coins, owned) {
    if (Number.isFinite(coins)) localStorage.setItem('zd.coins', String(coins));
    if (Array.isArray(owned)) localStorage.setItem('zd.owned', JSON.stringify(owned));
  },
  /** Best wave cleared (kept by the menu from what the server says): unlocks the milestone looks. */
  get best() { return Math.max(0, Number(localStorage.getItem('zd.best')) || 0); },
};

export function loadLook() {
  try { return { ...DEFAULT_LOOK, ...JSON.parse(localStorage.getItem(LOOK_KEY)) }; } catch { return { ...DEFAULT_LOOK }; }
}
function saveLook(look) { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); }

/**
 * The character preview: two of you running on the spot and looking around, drawn with the game's own sprites.
 * Runs until its canvas leaves the page.
 */
function runPreview(canvas, getLook) {
  const g = canvas.getContext('2d'), art = getAssets(), pen = new Pen(), calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const who = [['assault_rifle', -0.29, 0], ['axe', 0.29, 1]].map(([weapon, fx, n]) => ({ weapon, fx, n, skin: '#ffd7a8', hair: '#7a5232', style: 1, moving: true, gait: n * 0.5, legA: 0, aim: 0, kick: 0, swing: 0, zombie: false, armor: false }));
  let last = performance.now(), t = 0;
  const frame = (now) => {
    if (!canvas.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now; t += dt;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1), W = canvas.clientWidth || 180, H = canvas.clientHeight || 180;
    if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    const S = Math.min(W * 0.9, H), k = (S / 180) * 2.15 * dpr, look = getLook();
    art.bank.now = now / 1000;
    pen.view(k, (W / 2) * dpr, H * 0.72 * dpr);
    for (const p of who) {
      const turn = calm ? 0 : Math.sin(t * 0.7 + p.n * 1.9) * 1.1, x = p.fx * (S / 180) * 180 * dpr / k;
      p.aim = p.legA = Math.PI / 2 - (p.n ? -0.5 : 0.5) + turn; // mostly towards you
      p.gait = calm ? 0 : (p.gait + dt * 1.5) % 1; p.moving = !calm;
      p.color = COLORS.find((c) => c.id === look.color)?.value ?? PLAYER_COLORS[1]; p.hat = look.hat; p.wskin = look.skin;
      pen.world(g);
      g.globalAlpha = 0.4; g.drawImage(art.soft.shadow, x - 15, -10.5, 30, 23); g.globalAlpha = 1;
      drawPerson(pen, g, art, p, x, 0, { time: t });
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/**
 * Opens the Customize dialog. `onChange(look)` is called with every (server-safe) change;
 * `onBuy(id)` asks the server to buy a shop look ({ok, coins, owned} back).
 */
export function openCustomize({ onChange, onBuy }) {
  const level = progress.shownLevel(), xp = progress.accountXp ?? progress.xp;
  const best = progress.best;
  let look = sanitizeLook(loadLook(), level, best, progress.owned);
  let trying = null; // a shop item being tried on: {kind, it}
  let buying = false;
  let now = look; // what the preview shows
  const preview = el('canvas', { class: 'look-preview', 'aria-label': 'Character preview' });
  const next = xpForLevel(level + 1), cur = xpForLevel(level);
  const head = el('div', { class: 'look-level' },
    el('div', { class: 'lvl-badge' }, el('small', { text: 'LEVEL' }), el('b', { text: String(level) })),
    el('div', { class: 'grow' },
      el('div', { class: 'bar xp' }, el('i', { style: `width:${Math.min(100, ((xp - cur) / Math.max(1, next - cur)) * 100)}%` })),
      el('small', { class: 'muted', text: `${xp} XP · ${next - xp} XP to level ${level + 1}. Play matches to earn XP and unlock more looks. 🏆 looks are rewards for clearing waves.` })),
    el('div', { class: 'coin-badge', id: 'coin-balance', title: 'Coins: earned in every match' }, icon('coin'), el('b', { text: '0' })));
  const buyBar = el('div', { class: 'buy-bar', id: 'buy-bar' });
  const buy = async () => {
    if (!trying || buying) return;
    buying = true;
    const r = await onBuy?.(trying.it.id).catch(() => ({ ok: false, error: 'offline' })) ?? { ok: false, error: 'offline' };
    buying = false;
    if (!r.ok) { toast(errorText(r.error), 'bad'); render(); return; }
    toast(`${trying.it.name} is yours!`, 'good');
    look = { ...look, [trying.kind]: trying.it.id }; saveLook(look); onChange?.(look);
    trying = null;
    render();
  };
  const section = (title, kind, list) => el('div', { class: 'look-section' },
    el('span', { class: 'label', text: title }),
    el('div', { class: 'look-tiles', role: 'radiogroup', 'aria-label': title }, list.map((it) => {
      const locked = !lookUnlocked(it, level, best, progress.owned);
      const forSale = locked && !!it.price; // a shop item you can try on and buy
      const need = it.wave ? `Clear wave ${it.wave}` : `Unlocks at level ${it.level}`;
      const on = trying ? trying.it === it : look[kind] === it.id;
      const tile = el('button', {
        class: `look-tile${on ? ' on' : ''}${locked ? ' locked' : ''}${it.price ? ' shop' : ''}`, role: 'radio', 'aria-checked': String(on),
        'data-look': `${kind}:${it.id}`, disabled: locked && !forSale, title: forSale ? `${it.name}: ${it.price} coins` : locked ? need : it.wave ? `${it.name} (wave ${it.wave} reward)` : it.name,
        onClick: () => {
          if (forSale) { trying = { kind, it }; render(); return; }
          trying = null;
          look = { ...look, [kind]: it.id }; saveLook(look); render(); onChange?.(look);
        },
      },
      kind === 'color' ? el('i', { class: 'swatch-dot', style: `background:${it.value ?? 'conic-gradient(#ff5a5f,#ffc233,#7bd957,#3ea6ff,#c77dff,#ff5a5f)'}` }) : null,
      el('b', { text: it.name }),
      forSale ? el('small', { class: 'price' }, icon('coin'), String(it.price))
        : locked ? el('small', {}, icon('lock'), it.wave ? `Wave ${it.wave}` : `Lv ${it.level}`)
          : it.wave ? el('small', { class: 'wave-reward', text: `🏆 W${it.wave}` }) : it.price ? el('small', { class: 'owned', text: 'Owned' }) : null);
      return tile;
    })));
  const body = el('div', { class: 'customize' });
  const render = () => {
    head.querySelector('#coin-balance b').textContent = progress.coins.toLocaleString();
    if (trying) {
      const short = trying.it.price - progress.coins;
      buyBar.replaceChildren(el('span', { text: `Trying on: ${trying.it.name}` }),
        short > 0 ? el('small', { class: 'muted', text: `${short} more coins needed — play matches to earn them` })
          : el('button', { class: 'btn primary', id: 'btn-buy', disabled: buying, onClick: buy }, icon('coin'), `Buy for ${trying.it.price}`),
        el('button', { class: 'btn small ghost', onClick: () => { trying = null; render(); }, text: 'Cancel' }));
    } else buyBar.replaceChildren();
    const shown = trying ? { ...look, [trying.kind]: trying.it.id } : look;
    body.replaceChildren(head, buyBar, el('div', { class: 'look-wrap' }, preview,
      el('div', { class: 'look-lists' }, section('Hat', 'hat', HATS), section('Colour', 'color', COLORS), section('Weapon skin', 'skin', SKINS))));
    now = shown;
  };
  render();
  const dialog = modal('Customize', body, { wide: true });
  requestAnimationFrame(() => runPreview(preview, () => now));
  return dialog;
}
