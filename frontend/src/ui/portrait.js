import { COLORS, PLAYER_COLORS, printedShirt, sanitizeLook } from '@zd/shared';
import { el } from './dom.js';
import { getAssets } from '../core/AssetManager.js';
import { drawHero } from '../core/art/people.js';
import { Pen } from '../core/art/sheets.js';
import { faceFor } from '../entities/Player.js';

/**
 * Round pictures of survivors (menu, lobby, HUD), drawn from the close-up sprites. A picture is painted
 * as soon as its sprites are loaded and again whenever `set` changes something.
 */
const pen = new Pen();

// Each is painted pixel for pixel in the size it has on the screen: shrunk by the browser, a small face gets rough.
const owner = new WeakMap();
const sizes = globalThis.ResizeObserver ? new ResizeObserver((list) => {
  for (const e of list) owner.get(e.target)?._fit(Math.min(320, Math.round(e.contentRect.width * (globalThis.devicePixelRatio || 1))));
}) : null;

export class Portrait {
  /** `who`: {color, shirt, hat, skin, hair, style, woman, zombie, mood}; see `faceOf` for making one from a look. */
  constructor(who = {}, cls = '') {
    this.who = { hat: 'none', color: PLAYER_COLORS[1], ...faceFor(0), ...who };
    this.node = el('canvas', { class: `portrait${cls ? ` ${cls}` : ''}`, width: 160, height: 160, 'aria-hidden': 'true' });
    owner.set(this.node, this);
    sizes?.observe(this.node);
    this._paint(60);
  }

  _fit(n) {
    if (n < 16 || n === this.node.width) return; // (not on the screen)
    this.node.width = this.node.height = n;
    this._paint(60);
  }

  set(who) {
    const next = { ...this.who, ...who };
    if (Object.keys(next).every((k) => next[k] === this.who[k])) return;
    this.who = next;
    this._paint(60);
  }

  _paint(tries) {
    clearTimeout(this._t);
    const art = getAssets(), w = this.who;
    if (!art.sheet('p_hero', 1).ready) { if (tries > 0) this._t = setTimeout(() => this._paint(tries - 1), tries > 30 ? 300 : 2500); return; }
    const g = this.node.getContext('2d'), n = this.node.width, k = n / 33;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, n, n);
    const bg = g.createRadialGradient(n * 0.5, n * 0.34, 0, n * 0.5, n * 0.5, n * 0.62);
    bg.addColorStop(0, w.zombie ? '#8d6fd0' : '#a8e07c'); bg.addColorStop(1, w.zombie ? '#3d2c6b' : '#3f8a4b');
    g.save();
    g.beginPath(); g.arc(n / 2, n / 2, n / 2 - 1, 0, Math.PI * 2); g.clip();
    g.fillStyle = bg; g.fillRect(0, 0, n, n);
    pen.view(k, n * 0.48, n * 1.17);
    drawHero(pen, g, art, w, 0, 0);
    g.restore();
  }
}

/** What a portrait needs to know about someone: their chosen look (their seat in the room stands in for what is not known). */
export function faceOf(look, seat = 0) {
  const l = sanitizeLook(look ?? {}, 999, 999, true);
  return { color: COLORS.find((c) => c.id === l.color)?.value ?? PLAYER_COLORS[seat % PLAYER_COLORS.length], shirt: printedShirt(l.color)?.id ?? null, hat: l.hat, ...faceFor(seat, l) };
}
