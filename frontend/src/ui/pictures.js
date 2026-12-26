import { COLORS, PLAYER_COLORS, emoteInfo, isDance, nameStyle, petInfo, printedShirt, trailInfo } from '@zd/shared';
import { el } from './dom.js';
import { getAssets } from '../core/AssetManager.js';
import { BIG } from '../core/art/looks.js';
import { drawHero, drawKey, headTop } from '../core/art/people.js';
import { PURE_BODY, inks } from '../core/art/dye.js';
import { Pen } from '../core/art/sheets.js';
import { faceFor } from '../entities/Player.js';

/** PICTURES of everything there is to collect: hats, shirts, weapon skins, pets, trails, names and emotes. */
const pen = new Pen();
const KIND = { hat: 'Hat', skin: 'Weapon skin', pet: 'Pet', trail: 'Trail', name: 'Name' };
const CALM = new Set(['sit', 'popcorn', 'pushups']); // (there is music to it, but nobody would call it a dance)
/** What kind of thing it is, in a word. */
export const kindWord = (kind, id) => KIND[kind] ?? (kind === 'color' ? (printedShirt(id) ? 'Shirt' : 'Colour') : isDance(emoteInfo(id)) && !CALM.has(id) ? 'Dance' : 'Emote');

/** Puts a look on somebody (`p`: whatever the drawing functions want to know about a person). */
export const dress = (p, look) => Object.assign(p, faceFor(1, look), { color: COLORS.find((c) => c.id === look.color)?.value ?? PLAYER_COLORS[1], shirt: printedShirt(look.color)?.id ?? null, hat: look.hat, wskin: look.skin, trail: look.trail });

// Pictures are painted when they come into view: a page with a hundred of them opens at once. Those painted before are quick
// to paint again (their colours are mixed), and are there at once: a list that is built anew must not blink.
const painted = new Set();
const waiting = new WeakMap();
let watch = null;
function seen(node, paint) {
  if (!globalThis.IntersectionObserver) { paint(); return; }
  watch ??= new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) { watch.unobserve(e.target); waiting.get(e.target)?.(); waiting.delete(e.target); }
  }, { rootMargin: '120px' });
  waiting.set(node, paint);
  watch.observe(node);
}

/** A picture that `paint(g, art)` fills once it is looked at and the `sheets` it needs are there. `key`: what is on it. */
function picture(key, sheets, paint, cls = '', w = 132, h = 96) {
  const c = el('canvas', { class: `look-pic${cls}`, width: w, height: h, 'aria-hidden': 'true' }), art = getAssets();
  const now = () => {
    if (!sheets.every((n) => art.sheet(n, 1).ready)) return false;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    paint(g, art);
    painted.add(key);
    return true;
  };
  const go = async (tries) => {
    await art.bank.load(sheets);
    if (!now() && tries > 0) setTimeout(() => c.isConnected && go(tries - 1), 2000); // (no connection right now)
  };
  if (!painted.has(key) || !now()) seen(c, () => go(20));
  return c;
}
/** What makes one person look different from another. */
const face = (p) => [p.color, p.shirt, p.skin, p.hair, p.style, p.woman, p.hat, p.zombie].join();

/** One cell, as big as the picture allows. */
function fill(g, cell, most = 1.1) {
  if (!cell) return;
  const c = g.canvas, k = Math.min((c.width - 6) / cell.w, (c.height - 6) / cell.h, most);
  g.drawImage(cell.page, cell.x, cell.y, cell.w, cell.h, (c.width - cell.w * k) / 2, (c.height - cell.h * k) / 2, cell.w * k, cell.h * k);
}

const hero = (name, ink, cls) => picture(`${name}|${Object.values(ink)}`, ['p_hero'], (g, art) => { const sh = art.sheet('p_hero', 1); fill(g, art.dye.cell(sh, sh.id(name), inks(ink))); }, cls);

/** Somebody's shirt from the front, with what is printed on it. */
const shirtPicture = (p) => picture(`shirt|${p.shirt}|${p.skin}`, ['p_hero'], (g, art) => {
  const sh = art.sheet('p_hero', 1);
  fill(g, art.dye.cell(sh, sh.id('body/empty'), inks({ cloth: p.color, skin: p.skin, shirt: p.shirt, pure: PURE_BODY })), 1.6);
});

/** Three of the little things a trail is made of, or its coloured band. */
function trailPicture(id) {
  const info = trailInfo(id);
  if (info.bands) {
    return picture(id, [], (g) => {
      const n = info.bands.length, w = 48 / n;
      info.bands.forEach((c, i) => { g.strokeStyle = c; g.lineWidth = w + 0.6; g.beginPath(); g.moveTo(6, 74 - 48 + w * (i + 0.5)); g.bezierCurveTo(46, 74 - 48 + w * (i + 0.5), 78, 22 - 24 + w * (i + 0.5) + 14, 128, 14 + w * (i + 0.5)); g.stroke(); });
    });
  }
  return picture(id, ['fx_trail'], (g, art) => {
    const sh = art.sheet('fx_trail', 1), flat = info.way === 'step';
    if (flat) { g.fillStyle = '#dcc593'; g.beginPath(); g.ellipse(66, 56, 62, 30, 0, 0, 7); g.fill(); } // these lie on the ground
    (flat ? [[-14, 4, 1.1, 0], [0.5, -5, 1.35, 1], [14.5, 3.5, 1.15, 2]] : [[-14, 5, 1.35, 1], [14.5, 4.5, 1.4, 1], [0, -2.5, 1.8, 0]]).forEach(([x, y, s, f], i) => {
      const an = info.bits[(i + 1) % info.bits.length];
      pen.view(2.75, 66, 48);
      pen.put(g, sh, sh.at(an, 0, an === 'puff' ? 3 - i : f), x, y, false, s); // (turned towards you: coins and stars spin)
    });
  });
}

/** Somebody in the middle of an emote. */
export const emotePicture = (who, id, cls = ' emote-pic') => picture(`${id}|${face(who)}`, ['e_key', 'p_head', 'p_mood', 'p_hats'], (g, art) => {
  const { width: w, height: h } = g.canvas;
  pen.view((h * 0.915) / Math.max(51, headTop(art, who) / BIG + 1.5), w / 2, h * 0.915); // (a very tall hat makes room for itself)
  drawKey(pen, g, art, who, 0, 0, id);
}, cls, 120, 120);

/** A head without a hat. */
export function headPicture(look) {
  const p = dress({}, { ...look, hat: 'none' });
  return picture(`head|${face(p)}`, ['p_hero'], (g, art) => {
    pen.view(2.95, 64, 128); // from the top of a bun to the end of long hair
    drawHero(pen, g, art, p, 0, 0, { body: '' });
  }, ' head', 132, 112);
}

/** A name in its colours (`id` of NAMES). */
export function nameTag(text, id, cls = '') {
  const s = nameStyle(id);
  if (!s) return el('span', { class: cls, text });
  const c = s.flow ? [...s.colors, s.colors[0]] : s.colors;
  return el('span', { class: `nm${s.shine ? ' shine' : ''}${s.flow ? ' flow' : ''}${cls ? ` ${cls}` : ''}`, style: `--nm:linear-gradient(${s.flow ? 90 : 180}deg,${c.join(',')})`, text });
}

/** A small picture of a look (its `kind` and `id`), worn by somebody who looks like `look`. */
export function lookPicture(kind, id, look) {
  if (id === 'none' && kind !== 'skin') return el('i', { class: 'look-pic none' });
  switch (kind) {
    case 'color': {
      if (printedShirt(id)) return shirtPicture(dress({}, { ...look, color: id }));
      return el('i', { class: 'swatch-dot', style: `background:${COLORS.find((c) => c.id === id)?.value ?? 'conic-gradient(#ff5a5f,#ffc233,#7bd957,#3ea6ff,#c77dff,#ff5a5f)'}` });
    }
    case 'pet': { const it = petInfo(id); return hero(`pet/${it.body}`, it.coat); }
    case 'hat': return hero(`hat/${id}`, { cloth: dress({}, look).color });
    case 'skin': return hero('gun', { gun: id });
    case 'trail': return trailPicture(id);
    case 'name': return nameTag('Abc', id, 'name-pic');
    default: return emotePicture(dress({ zombie: false }, look), id, ' emote-pic');
  }
}
