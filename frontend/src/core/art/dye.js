import { WSKINS } from './looks.js';

/**
 * RECOLOURING
 * Survivors (and goo) are baked in neutral grey with a map of which pixel is cloth, skin, hair, metal,
 * wood or blade. The first time a frame is needed in some set of colours it is painted into a shared
 * page and reused from then on, so a match full of players costs no more to draw than any other sprite.
 */
const PAGE = 1024, MAX_PAGES = 7, PAD = 2;
const PURE = 0.8; // this brightness of the neutral sprite is the pure colour; brighter is a highlight

export class Dye {
  constructor() {
    this.pages = []; // {c, g, x, y, h, cells: [[list, index]...]}, oldest first
    this.tmp = document.createElement('canvas');
    this.tmp.width = this.tmp.height = 16;
    this.tg = this.tmp.getContext('2d', { willReadFrequently: true });
  }

  /**
   * Frame `i` of a sheet in the colours of `ink` (see `inks`). Returns { page, x, y, w, h, ax, ay, s },
   * ready for Pen.cell, or null while the sheet is loading.
   */
  cell(sh, i, ink) {
    if (sh.img === null || i < 0) return null;
    if (sh.dyedEpoch !== sh.epoch) { sh.dyed = new Map(); sh.dyedEpoch = sh.epoch; }
    let list = sh.dyed.get(ink.key);
    if (!list) sh.dyed.set(ink.key, (list = []));
    return list[i] ?? (list[i] = this._paint(sh, i, ink, list));
  }

  /**
   * Frame `i` with a frame of `over` (damage) painted on it, clipped to its shape and centred on it.
   * Null while one of the sheets is loading.
   */
  marked(sh, i, over, oi) {
    if (sh.img === null || over.img === null || i < 0) return null;
    if (sh.dyedEpoch !== sh.epoch) { sh.dyed = new Map(); sh.dyedEpoch = sh.epoch; }
    const key = `${over.name}${oi}`;
    let list = sh.dyed.get(key);
    if (!list) sh.dyed.set(key, (list = []));
    if (list[i]) return list[i];
    const f = sh.f, o = i * 6, w = f[o + 2], h = f[o + 3], cell = { page: null, x: 0, y: 0, w, h, ax: f[o + 4] / 8, ay: f[o + 5] / 8, s: sh.s };
    const g = this._bench(w, h), q = oi * 6, k = sh.s / over.s, v = over.f;
    g.drawImage(sh.img, f[o], f[o + 1], w, h, 0, 0, w, h);
    g.globalCompositeOperation = 'source-atop';
    g.drawImage(over.img, v[q], v[q + 1], v[q + 2], v[q + 3], w / 2 - (v[q + 4] / 8) * k, h / 2 - (v[q + 5] / 8) * k, v[q + 2] * k, v[q + 3] * k);
    g.globalCompositeOperation = 'source-over';
    return (list[i] = this._keep(cell, list, i));
  }

  /** The workbench, cleared and at least w × h. */
  _bench(w, h) {
    if (this.tmp.width < w || this.tmp.height < h) { this.tmp.width = Math.max(this.tmp.width, w); this.tmp.height = Math.max(this.tmp.height, h); }
    this.tg.clearRect(0, 0, w, h);
    return this.tg;
  }

  /** Move the finished frame from the workbench to a page. */
  _keep(cell, list, i) {
    const { w, h } = cell, p = this._room(w + PAD, h + PAD);
    cell.page = p.c; cell.x = p.x; cell.y = p.y;
    p.g.drawImage(this.tmp, 0, 0, w, h, p.x, p.y, w, h);
    p.x += w + PAD;
    p.cells.push(list, i);
    return cell;
  }

  _paint(sh, i, ink, list) {
    const f = sh.f, o = i * 6, w = f[o + 2], h = f[o + 3];
    const cell = { page: null, x: 0, y: 0, w, h, ax: f[o + 4] / 8, ay: f[o + 5] / 8, s: sh.s };
    if (w < 2) return cell;
    const g = this._bench(w, h);
    g.drawImage(sh.img, f[o], f[o + 1], w, h, 0, 0, w, h);
    const im = g.getImageData(0, 0, w, h);
    recolour(im.data, w, h, sh, f[o], f[o + 1], ink);
    g.putImageData(im, 0, 0);
    return this._keep(cell, list, i);
  }

  /** A page with room for w × h at its cursor (rows of similar height); the oldest page is wiped when all are full. */
  _room(w, h) {
    let p = this.pages[this.pages.length - 1];
    if (p && p.x + w > PAGE) { p.x = 0; p.y += p.h; p.h = 0; }
    if (!p || p.y + Math.max(h, p.h) > PAGE) {
      if (this.pages.length >= MAX_PAGES) {
        p = this.pages.shift();
        for (let k = 0; k < p.cells.length; k += 2) p.cells[k][p.cells[k + 1]] = undefined;
        p.g.clearRect(0, 0, PAGE, PAGE);
      } else {
        const c = document.createElement('canvas');
        c.width = c.height = PAGE;
        p = { c, g: c.getContext('2d'), x: 0, y: 0, h: 0, cells: [] };
      }
      p.x = p.y = p.h = 0; p.cells = [];
      this.pages.push(p);
    }
    p.h = Math.max(p.h, h);
    return p;
  }
}

export function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

const inkCache = new Map();
/** Colour sets are made once: `cloth`, `skin`, `hair` are hex colours, `gun` the id of a weapon skin. */
export function inks({ cloth, skin, hair, gun } = {}) {
  const key = `${cloth ?? ''}${skin ?? ''}${hair ?? ''}${gun ?? ''}`;
  let k = inkCache.get(key);
  if (!k) {
    const W = WSKINS[gun], of = (c) => (c ? rgb(c) : null);
    k = { key, all: null, map: [null, of(cloth), of(skin), of(hair), of(W?.metal), of(W?.wood), of(W?.blade)], dot: of(W?.dot), print: W?.print ?? 'none' };
    inkCache.set(key, k);
  }
  return k;
}
/** One colour for everything (goo, neutral effect sprites). */
export function flatInk(hex) {
  let k = inkCache.get(hex);
  if (!k) { k = { key: hex, all: rgb(hex), map: null, dot: null, print: 'none' }; inkCache.set(hex, k); }
  return k;
}

function recolour(d, w, h, sh, X, Y, ink) {
  const { all, map, dot, print } = ink, ids = all ? null : sh.ids, W = sh.img.width;
  if (!all && !ids) return;
  for (let y = 0, q = 0; y < h; y++) {
    let r = (Y + y) * W + X;
    for (let x = 0; x < w; x++, q += 4, r++) {
      if (d[q + 3] === 0) continue;
      const id = all ? 0 : ids[r];
      let c = all ?? map[id];
      if (!c) continue;
      const lum = (0.3 * d[q] + 0.55 * d[q + 1] + 0.15 * d[q + 2]) / 255;
      let v;
      if (id > 3) { // weapon parts were baked in their own colours: keep their light and shade, compressed
        v = 0.4 + lum * 0.95;
        if (dot && printed(print, x / sh.s, y / sh.s)) c = dot;
      } else v = lum / PURE;
      if (v <= 1) { const m = v ** 1.05; d[q] = c[0] * m; d[q + 1] = c[1] * m; d[q + 2] = c[2] * m; } else {
        const t = Math.min(1, (v - 1) * 1.6);
        d[q] = c[0] + (255 - c[0]) * t; d[q + 1] = c[1] + (255 - c[1]) * t; d[q + 2] = c[2] + (255 - c[2]) * t;
      }
    }
  }
}

/** Is there a bit of the skin's pattern at this spot (world units)? */
function printed(kind, x, y) {
  switch (kind) {
    case 'camo': return Math.sin(x * 0.95 + Math.sin(y * 0.8) * 1.4) * Math.sin(y * 1.1 + Math.sin(x * 0.55) * 1.7) > 0.32;
    case 'stripes': return Math.sin(x * 1.5 - y * 0.8 + Math.sin(y * 1.1) * 0.7) > 0.55;
    case 'flames': return Math.sin(x * 1.1 + Math.sin(y * 1.9) * 1.2) + Math.sin(y * 0.8) * 0.4 > 0.85;
    case 'lines': return Math.sin(x * 0.9 + y * 1.6) > 0.9;
    case 'cracks': return Math.abs(Math.sin(x * 0.7 + Math.sin(y * 1.3) * 1.6)) < 0.07;
    default: return false;
  }
}
