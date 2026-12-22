import { HATS, COLORS, SKINS, DEFAULT_LOOK, sanitizeLook, lookUnlocked, levelForXp, xpForLevel, PLAYER_COLORS } from '@zd/shared';
import { el, modal, toast, errorText } from './dom.js';
import { icon } from './icons.js';
import { getAssets } from '../core/AssetManager.js';
import { drawPerson, drawHero } from '../core/art/people.js';
import { inks } from '../core/art/dye.js';
import { Pen } from '../core/art/sheets.js';
import { faceFor } from '../entities/Player.js';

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

const FACE = faceFor(1);
const dress = (p, look) => { p.color = COLORS.find((c) => c.id === look.color)?.value ?? PLAYER_COLORS[1]; p.hat = look.hat; p.wskin = look.skin; };

/**
 * The character preview: you from close by, and next to that the way you run around in a match, drawn with the
 * game's own sprites. Runs until its canvas leaves the page.
 */
function runPreview(canvas, getLook) {
  const g = canvas.getContext('2d'), art = getAssets(), pen = new Pen(), calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const hero = { ...FACE, zombie: false }, small = { ...FACE, weapon: 'axe', moving: true, gait: 0, legA: 0, aim: 0, kick: 0, swing: 0, zombie: false, armor: false };
  let last = performance.now(), t = 0;
  const stage = (rx, ry) => { // the round patch of sand you stand on
    pen.world(g);
    for (const [k, y, c] of [[1.06, 1.3, '#8c6d40'], [1, 0, '#dcc593']]) { g.fillStyle = c; g.beginPath(); g.ellipse(0, 1 + y, rx * k, ry * k, 0, 0, Math.PI * 2); g.fill(); }
  };
  const shadow = (x, w, a) => { pen.world(g); g.globalAlpha = a; g.drawImage(art.soft.shadow, x - w / 2, -w * 0.36, w, w * 0.72); g.globalAlpha = 1; };
  const frame = (now) => {
    if (!canvas.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now; t += dt;
    const dpr = Math.min(3, window.devicePixelRatio || 1), W = canvas.clientWidth || 200, H = canvas.clientHeight || 240;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    art.bank.now = now / 1000;
    // the tallest hat ends 46 units above the ground, the muzzle 12 below it; 14 px of frame all around
    const look = getLook(), k = ((H - 28) * dpr) / 61, ground = 14 * dpr + 46.5 * k;
    dress(hero, look); dress(small, look);
    pen.view(k, W > H * 1.25 ? W * dpr * 0.43 : 14 * dpr + 20 * k, ground);
    stage(18.5, 6.5); shadow(0, 34, 0.45);
    drawHero(pen, g, art, hero, 0, 0, { body: 'assault_rifle', legs: true, bob: calm ? 0 : 0.35 + 0.35 * Math.sin(t * 2.2) });
    const sk = Math.min(k * 0.42, 2.4 * dpr);
    pen.view(sk, (W - 16) * dpr - 15 * sk, ground + 4 * k);
    stage(12, 4.6);
    small.aim = small.legA = Math.PI / 2 - 0.6 + (calm ? 0 : Math.sin(t * 0.7) * 1.3); // mostly towards you
    small.gait = calm ? 0 : (small.gait + dt * 1.5) % 1; small.moving = !calm;
    shadow(0, 30, 0.4);
    drawPerson(pen, g, art, small, 0, 0, { time: t });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** A small picture of a hat or a weapon skin, cut from the close-up sprites (empty until they are loaded). */
function lookPicture(kind, id, look) {
  const c = el('canvas', { class: 'look-pic', width: 132, height: 96, 'aria-hidden': 'true' }), art = getAssets(), p = { ...FACE };
  dress(p, look);
  const paint = (tries) => {
    const sh = art.sheet('p_hero', 1);
    if (!sh.ready) { if (tries > 0) setTimeout(() => paint(tries - 1), 300); return; }
    const cell = art.dye.cell(sh, sh.id(kind === 'hat' ? `hat/${id}` : 'gun'), inks(kind === 'hat' ? { cloth: p.color } : { gun: id }));
    if (!cell) return;
    const g = c.getContext('2d'), k = Math.min((c.width - 6) / cell.w, (c.height - 6) / cell.h, 1.1);
    g.imageSmoothingQuality = 'high';
    g.drawImage(cell.page, cell.x, cell.y, cell.w, cell.h, (c.width - cell.w * k) / 2, (c.height - cell.h * k) / 2, cell.w * k, cell.h * k);
  };
  paint(40);
  return c;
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
      el('small', { class: 'muted', text: `${(next - xp).toLocaleString()} XP to level ${level + 1}. Play matches to unlock more looks; the ones with a trophy are rewards for clearing waves.` })),
    el('div', { class: 'coin-badge', id: 'coin-balance', title: 'Coins: earned in every match' }, icon('coin'), el('b', { text: '0' })));
  const buyBar = el('div', { class: 'buy-bar', id: 'buy-bar' });
  const buy = async () => {
    if (!trying || buying) return;
    buying = true;
    const r = await onBuy?.(trying.it.id).catch(() => ({ ok: false, error: 'offline' })) ?? { ok: false, error: 'offline' };
    buying = false;
    if (!r.ok) { toast(errorText(r.error), 'bad'); render(); return; }
    toast(`${trying.it.name} is yours!`, 'good', 3200, null, 'buy');
    look = { ...look, [trying.kind]: trying.it.id }; saveLook(look); onChange?.(look);
    trying = null;
    render();
  };
  const section = (title, kind, list) => el('div', { class: 'look-section' },
    el('span', { class: 'label', text: title }),
    el('div', { class: 'look-tiles', role: 'radiogroup', 'aria-label': title }, list.map((it) => {
      const locked = !lookUnlocked(it, level, best, progress.owned);
      const forSale = locked && !!it.price; // a shop item you can try on and buy
      const need = it.gift ?? (it.wave ? `Clear wave ${it.wave}` : `Unlocks at level ${it.level}`);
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
      kind === 'color' ? el('i', { class: 'swatch-dot', style: `background:${it.value ?? 'conic-gradient(#ff5a5f,#ffc233,#7bd957,#3ea6ff,#c77dff,#ff5a5f)'}` })
        : kind === 'hat' && it.id === 'none' ? el('i', { class: 'look-pic none' }) : lookPicture(kind, it.id, look),
      el('b', { text: it.name }),
      forSale ? el('small', { class: 'price' }, icon('coin'), String(it.price))
        : locked ? el('small', {}, icon('lock'), it.gift ? it.short : it.wave ? `Wave ${it.wave}` : `Lv ${it.level}`)
          : it.wave ? el('small', { class: 'wave-reward' }, icon('trophy'), `W${it.wave}`) : it.gift ? el('small', { class: 'wave-reward' }, icon('star'), it.short) : it.price ? el('small', { class: 'owned', text: 'Owned' }) : null);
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
