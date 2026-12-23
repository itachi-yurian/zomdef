import { WSKINS } from './looks.js';

/**
 * RECOLOURING
 * Survivors (and goo) are baked in neutral grey with a map of which pixel is cloth, skin, hair, metal,
 * wood or blade. The first time a frame is needed in some set of colours it is painted into a shared
 * page and reused from then on, so a match full of players costs no more to draw than any other sprite.
 */
const PAGE = 1024, MAX_PAGES = 7, PAD = 2;
const PURE = 0.8; // this brightness of the neutral sprite is the pure colour; brighter is a highlight
/** The same for people's skin and hair: they were baked lighter, and a dark tone has to stay one. */
export const PURE_BODY = 0.9;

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
/** Colour sets are made once: `cloth`, `skin`, `hair` are hex colours (`pure`: see PURE_BODY), `gun` the id of a weapon skin. */
export function inks({ cloth, skin, hair, gun, pure = PURE } = {}) {
  const key = `${cloth ?? ''}${skin ?? ''}${hair ?? ''}${gun ?? ''}${pure}`;
  let k = inkCache.get(key);
  if (!k) {
    const W = WSKINS[gun], of = (c) => (c ? rgb(c) : null);
    k = { key, pure, all: null, map: [null, of(cloth), of(skin), of(hair), of(W?.metal), of(W?.wood), of(W?.blade)], dot: of(W?.dot), dot2: of(W?.dot2 ?? W?.dot), print: W?.print ?? 'none' };
    inkCache.set(key, k);
  }
  return k;
}
/** One colour for everything (goo, neutral effect sprites). */
export function flatInk(hex) {
  let k = inkCache.get(hex);
  if (!k) { k = { key: hex, all: rgb(hex), map: null, dot: null, dot2: null, print: 'none' }; inkCache.set(hex, k); }
  return k;
}

function recolour(d, w, h, sh, X, Y, ink) {
  const { all, map, dot, dot2, print } = ink, ids = all ? null : sh.ids, W = sh.img.width;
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
        const ps = dot ? printed(print, x / sh.s, y / sh.s) : 0;
        if (ps) c = ps === 2 ? dot2 : dot;
      } else v = lum / (id > 1 ? ink.pure : PURE);
      if (v <= 1) { const m = v ** 1.05; d[q] = c[0] * m; d[q + 1] = c[1] * m; d[q + 2] = c[2] * m; } else {
        const t = Math.min(1, (v - 1) * 1.6);
        d[q] = c[0] + (255 - c[0]) * t; d[q + 1] = c[1] + (255 - c[1]) * t; d[q + 2] = c[2] + (255 - c[2]) * t;
      }
    }
  }
}

const frac = (v) => v - Math.floor(v);
const dice = (a, b) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);

/** Is there a bit of the skin's pattern at this spot (world units)? 1 or true: in its first colour, 2: in the second. */
function printed(kind, x, y) {
  const q = MOTIFS[kind];
  if (q) { // little pictures on a grid, every other row moved over by half
    const row = Math.floor(y / q), u = x / q + (row & 1) * 0.5, col = Math.floor(u);
    return motif(kind, (u - col - 0.5) * q, (y / q - row - 0.5) * q, col, row);
  }
  switch (kind) {
    case 'bands': { const t = frac((x + y * 0.9) / 5.6); return t < 0.4 ? 1 : t > 0.6 && t < 0.74 ? 2 : 0; }
    case 'grid': return frac((x - 2) / 13) < 0.05 ? 2 : frac(y / 2.7) < 0.17 || frac(x / 2.7) < 0.13 ? 1 : 0;
    case 'ice': { const c = Math.floor(x / 2.5), l = 2.4 + dice(c, 3) * 4.6, d = frac(y / 8.5 + dice(c, 7) * 0.12) * 8.5; return d < l && Math.abs(frac(x / 2.5) - 0.5) * 2.5 < 1.2 * (1 - d / l); }
    case 'camo': return Math.sin(x * 0.95 + Math.sin(y * 0.8) * 1.4) * Math.sin(y * 1.1 + Math.sin(x * 0.55) * 1.7) > 0.32;
    case 'stripes': return Math.sin(x * 1.5 - y * 0.8 + Math.sin(y * 1.1) * 0.7) > 0.55;
    case 'flames': return Math.sin(x * 1.1 + Math.sin(y * 1.9) * 1.2) + Math.sin(y * 0.8) * 0.4 > 0.85;
    case 'lines': return Math.sin(x * 0.9 + y * 1.6) > 0.9;
    case 'facets': { const v = y / 3.4, u = x / 4 - v / 2, up = frac(u) + frac(v) > 1 ? 1 : 0, t = dice(Math.floor(u) * 2 + up, Math.floor(v)); return t > 0.68 ? 1 : t < 0.34 ? 2 : 0; }
    case 'cracks': return Math.abs(Math.sin(x * 0.7 + Math.sin(y * 1.3) * 1.6)) < 0.07;
    default: return false;
  }
}

/** Patterns made of small pictures, and how far apart those are (world units). */
const MOTIFS = { hearts: 4.9, clovers: 5.4, dots: 3.9, flowers: 5.4, gills: 9, web: 11, leaves: 4.8, bubbles: 4.3, circuit: 4.6, stars: 4.4, scales: 3.5 };
function motif(kind, x, y, col, row) {
  switch (kind) {
    case 'hearts': { const X = x / 1.5, Y = 0.15 - y / 1.5, k = X * X + Y * Y - 1; return k * k * k < X * X * Y * Y * Y ? 1 : 0; }
    case 'clovers': return (Math.abs(x) - 0.95) ** 2 + (Math.abs(y) - 0.95) ** 2 < 0.95 ? 1 : 0;
    case 'dots': return x * x + y * y < 1.35 ? 1 + ((col + row) & 1) : 0;
    case 'flowers': { const r = Math.hypot(x, y); return r < 0.72 ? 2 : r < 1.45 + 0.7 * Math.cos(5 * Math.atan2(y, x)) ? 1 : 0; }
    case 'gills': return Math.abs(y) < 2 && Math.abs(x) < 2.4 && Math.abs(frac((x + y * 0.4) / 1.6) - 0.5) < 0.21 ? 1 : 0;
    case 'web': { const r = Math.hypot(x, y); return Math.abs(Math.sin(4 * Math.atan2(y, x))) * r < 0.85 || frac(r / 2.3) < 0.2 ? 1 : 0; }
    case 'leaves': { const a = dice(col, row) * 6.3, c = Math.cos(a), s = Math.sin(a), l = (x * c + y * s) / 2.2, w = y * c - x * s; return Math.abs(l) < 1 && Math.abs(w) < 1.15 * (1 - l * l) ? ((col + row * 2) % 3 ? 1 : 2) : 0; }
    case 'bubbles': { const s = 0.7 + dice(col, row) * 1.3, X = x - (dice(row, col) - 0.5) * 1.6, Y = y - (dice(col + 9, row) - 0.5) * 1.6; return X * X + Y * Y > s * s ? 0 : s > 1.1 && (X + s * 0.35) ** 2 + (Y + s * 0.35) ** 2 < s * s * 0.14 ? 2 : 1; }
    case 'circuit': return x * x + y * y < 1.1 && dice(col, row) > 0.35 ? 2 : (Math.abs(y) < 0.42 && dice(col, row) > 0.3) || (Math.abs(x) < 0.42 && dice(row, col) > 0.4) ? 1 : 0;
    case 'stars': { const s = 0.55 + dice(col, row) * 1.5, X = x - (dice(row, col) - 0.5) * 1.8, Y = y - (dice(col + 9, row) - 0.5) * 1.8; return Math.sqrt(Math.abs(X)) + Math.sqrt(Math.abs(Y)) < Math.sqrt(s * 1.35) ? (dice(col, row + 5) > 0.72 ? 2 : 1) : 0; }
    case 'scales': { const r = Math.hypot(x, y + 1.75); return r > 1.75 && r < 2.6 ? 1 : r < 0.8 ? 2 : 0; }
    default: return 0;
  }
}
