/**
 * SPRITESHEETS
 * All game art is modelled and baked offline (see /art) into WebP atlases, in two resolutions:
 * `h` = 2 px per world unit (people 2.5), `l` = 1.25 for phones. A sheet is fetched the first time something asks
 * for it; until then drawing it is a no-op, so nothing ever waits for the network mid-game.
 *
 * Creatures have 16 facing directions of which 9 are baked (towards the viewer, turning right, up to
 * away); the other 7 are the same frames mirrored. Guns and turret heads have 32 of which 17 are baked.
 */
const URLS = import.meta.glob('../../assets/art/{h,l}/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const LISTS = import.meta.glob('../../assets/art/{h,l}.json', { eager: true, query: '?url&no-inline', import: 'default' }); // where every frame is (not a module: browsers never ask twice for one that did not come)
const PARALLEL = 5; // downloads at once
const TAU = Math.PI * 2;
const TEXTURE = { s: 1, n: [], f: [] };

const url = (tier, file) => URLS[`../../assets/art/${tier}/${file}.webp`];

/** A file of this version. Gone although the game has only just been opened: an update went live meanwhile, so start anew with that (see index.html). */
async function file(src) {
  const res = await fetch(src);
  if (res.status === 404) globalThis.__opening?.again(1);
  if (!res.ok) throw new Error(`${res.status} ${src}`);
  return res;
}

/** Decode an image file off the main thread where possible. */
async function decode(src) {
  const blob = await (await file(src)).blob();
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob); } catch { /* fall through: some browsers refuse some blobs */ }
  }
  const img = new Image(), u = URL.createObjectURL(blob);
  try { img.src = u; await img.decode(); } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
  return img;
}

export class Sheet {
  constructor(name) {
    this.name = name;
    this.person = /^[pe]_/.test(name); // a survivor or one of their dances: they have a resolution of their own
    this.img = null; // what to draw now (null while loading)
    this.s = 2; // pixels per world unit of `img`
    this.f = []; // x, y, w, h, anchor x ·8, anchor y ·8 for every frame
    this.tier = ''; // resolution of `img`
    this.want = ''; // resolution being fetched
    this.used = 0; // when it was last asked for
    this.bytes = 0;
    this.ids = null; // recolourable regions: one byte per pixel (1 cloth, 2 skin, 3 hair, 4 metal, 5 wood, 6 blade)
    this.regions = 0; // bit set of the regions that occur
    this.pose = null; // dances: five numbers for every frame of the body (see drawMove in people.js)
    this._names = null;
    this._anims = null;
    this._wait();
  }

  /** `loaded` resolves when the sheet is there, or with false when it can't be had for now. Whoever asks again waits again. */
  _wait() { this.over = false; this.loaded = new Promise((ok) => { this._ok = ok; }); }
  _end(there) { this.over = true; this._ok(there); }

  get ready() { return this.img !== null; }

  /** Frame number of a named frame, e.g. 'rock/1' (-1 if there is none). */
  id(name) { return this._names?.get(name) ?? -1; }

  /** Frame number in an animation: baked direction row and frame. */
  at(anim, row, frame) {
    const a = this._anims?.get(anim);
    return a ? a.o + Math.min(row, a.d - 1) * a.n + (frame % a.n) : -1;
  }

  has(anim) { return this._anims?.has(anim) ?? false; }

  /** How far a named frame or an animation reaches above its anchor, in world units (0 while the sheet is loading). */
  top(name) {
    const a = this.ready ? this._anims?.get(name) : null, i = this.ready ? this.id(name) : -1;
    if (i >= 0) return this.f[i * 6 + 5] / 8 / this.s;
    if (!a) return 0;
    if (a.top === undefined) { a.top = 0; for (let i = a.o; i < a.o + a.d * a.n; i++) a.top = Math.max(a.top, this.f[i * 6 + 5] / 8 / this.s); }
    return a.top;
  }

  /** Where in `pose` the numbers of a dance's frame begin (its body and what is in front of the head share them), or -1. */
  poseAt(frame) { return this.pose ? (this._names ? frame >> 1 : frame % (this.pose.length / 5)) * 5 : -1; }

  /** Both resolutions list their frames in the same order, so names only need reading once. */
  _index(m) {
    if (this._names || this._anims) return;
    this.pose = m.p ?? null;
    if (m.a) {
      this._anims = new Map();
      let o = 0;
      for (const [name, d, n] of m.a) { this._anims.set(name, { o, d, n }); o += d * n; }
    } else this._names = new Map(m.n.map((n, i) => [n, i]));
  }
}

/** Without a connection only what the service worker has kept can be loaded. */
const stored = async (u) => { try { return !!(await caches.match(u)); } catch { return false; } };

export class SheetBank {
  constructor() {
    this.tier = 'h'; // resolution of the world
    this.people = 'h'; // ... and of the people in it
    this.sheets = new Map();
    this.queue = []; // [priority, sheet], lowest first
    this.busy = 0;
    this.man = { h: null, l: null };
    this.bytes = 0;
    this.now = 0; // seconds, set by the renderer every frame
    this.budget = 420e6; // decoded pixels to keep before sheets nobody draws are let go
    this.missing = new Set(); // could not be loaded so far
    globalThis.addEventListener?.('online', () => this._again());
    globalThis.document?.addEventListener?.('visibilitychange', () => { if (!document.hidden) this._again(); }); // (phones cut off the downloads of an app you leave)
  }

  /** The connection works (again): ask at once for everything that is missing. */
  _again() { for (const sh of [...this.missing]) { sh.waited = false; if (!sh.img && !sh.want) this._ask(sh, 1); } }

  /** Switch resolution (`people`: that of the people): sheets keep drawing what they have until the other one is there. */
  setTier(tier, people = tier) {
    if (tier === this.tier && people === this.people) return;
    this.tier = tier; this.people = people;
    this.budget = tier === 'h' ? 420e6 : people === 'h' ? 210e6 : 150e6;
    for (const sh of this.sheets.values()) if (sh.img || sh.want) this._ask(sh, 1);
  }

  /** The sheet called `name`; asking for it starts the download. */
  get(name, priority = 0) {
    let sh = this.sheets.get(name);
    if (!sh) { sh = new Sheet(name); this.sheets.set(name, sh); }
    sh.used = this.now;
    if (!sh.img && !sh.want && !(sh.retryAt > performance.now())) this._ask(sh, priority);
    return sh;
  }

  /** Load a list of sheets; resolves when all are ready (or have failed). `onStep(done, total)`. */
  async load(names, priority = 1, onStep = null) {
    let n = 0;
    await Promise.all(names.map((name) => {
      const sh = this.get(name, priority);
      if (!sh.img && !sh.want) this._ask(sh, priority); // it failed a moment ago: needed now, so worth another try
      return sh.loaded.then(() => { n++; onStep?.(n, names.length); });
    }));
  }

  exists(name) { return !!url('l', name) || !!url('h', name); }

  _ask(sh, priority) {
    const tier = sh.person ? this.people : this.tier;
    if (sh.want === tier) return;
    if (sh.tier === tier) { sh.want = ''; return; } // changed back: the other one, still on its way, must not replace it
    if (!url(tier, sh.name)) { sh._end(false); sh.retryAt = Infinity; return; }
    if (sh.over && !sh.img) sh._wait();
    sh.want = tier;
    let i = this.queue.length;
    while (i > 0 && this.queue[i - 1][0] > priority) i--;
    this.queue.splice(i, 0, [priority, sh]);
    this._pump();
  }

  _pump() {
    while (this.busy < PARALLEL && this.queue.length) {
      const [, sh] = this.queue.shift();
      this.busy++;
      this._fetch(sh).finally(() => { this.busy--; this._pump(); });
    }
  }

  async _manifest(tier) {
    this.man[tier] ??= file(LISTS[`../../assets/art/${tier}.json`]).then((r) => r.json());
    try { return await this.man[tier]; } catch (e) { this.man[tier] = null; throw e; }
  }

  async _fetch(sh) {
    const tier = sh.want;
    if (!tier) return; // changed back before it was its turn
    try {
      const m = sh.name.startsWith('t_') ? TEXTURE : (await this._manifest(tier))[sh.name]; // ground textures have no frames
      if (!m) throw new Error(`no manifest entry: ${sh.name}`);
      if (navigator.onLine === false && !sh.waited && !(await stored(url(tier, sh.name)))) { // wait for the connection (or, as browsers can be wrong about it, 10 s)
        sh.want = ''; sh.waited = true; sh.retryAt = performance.now() + 10000; this.missing.add(sh); sh._end(false);
        return;
      }
      const [img, mask] = await Promise.all([decode(url(tier, sh.name)), m.m ? decode(url(tier, `${sh.name}.m`)) : null]);
      if (sh.want !== tier) { img.close?.(); mask?.close?.(); return; } // the resolution changed meanwhile
      const old = sh.img;
      sh._index(m);
      if (mask) { sh.ids = regionIds(mask); sh.regions = 0; for (let i = 0; i < sh.ids.length; i += 7) sh.regions |= 1 << sh.ids[i]; mask.close?.(); }
      sh.img = img; sh.s = m.s; sh.f = m.f; sh.tier = tier; sh.want = '';
      sh.epoch = (sh.epoch ?? 0) + 1; // recoloured copies of the old frames are stale
      this.bytes += img.width * img.height * 4 - sh.bytes;
      sh.bytes = img.width * img.height * 4;
      old?.close?.();
      sh.waited = false; sh.tries = 0; this.missing.delete(sh);
      sh._end(true);
      if (this.missing.size && navigator.onLine !== false) this._again();
      if (this.bytes > this.budget) this._trim();
    } catch (e) {
      if (sh.want !== tier) return;
      sh.want = '';
      sh.tries = (sh.tries ?? 0) + 1;
      sh.retryAt = performance.now() + Math.min(30000, 1500 * 2 ** sh.tries); // offline? asked for again later
      this.missing.add(sh);
      if (sh.tries >= 3) sh._end(false);
      else setTimeout(() => { if (!sh.img && !sh.want) { sh.retryAt = 0; this._ask(sh, 1); } }, 800 * sh.tries);
      if (sh.tries === 1) console.warn('[art]', sh.name, e.message);
    }
  }

  /** Over budget: let go of sheets that have not been drawn for a while (they come back from the cache). */
  _trim() {
    const idle = [...this.sheets.values()].filter((s) => s.img && this.now - s.used > 45).sort((a, b) => a.used - b.used);
    for (const s of idle) {
      if (this.bytes < this.budget * 0.8) break;
      s.img.close?.();
      this.bytes -= s.bytes;
      s.img = null; s.bytes = 0; s.tier = ''; s.ids = null;
    }
  }
}

/** Region ids are stored as red = id · 40 in a lossless image: unpack to one byte per pixel. */
function regionIds(img) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, out = new Uint8Array(c.width * c.height);
  for (let i = 0; i < out.length; i++) out[i] = (d[i * 4] + 20) / 40 | 0;
  c.width = c.height = 0;
  return out;
}

// ---- facing directions ------------------------------------------------------------------------------
const ROW16 = [4, 3, 2, 1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5];

/** 0..15 clockwise from facing right. `prev` sticks for a few degrees, so a creature never flickers between two. */
export function dir16(a, prev = -1) {
  const v = (((a / TAU) % 1) + 1) % 1 * 16;
  if (prev >= 0) { const d = Math.abs(((v - prev + 24) % 16) - 8); if (d < 0.62) return prev; }
  return Math.round(v) & 15;
}
export const row16 = (d) => ROW16[d];
export const flip16 = (d) => d > 4 && d < 12;

/** 0..31 for guns and turret heads (17 baked rows). */
export function dir32(a) { return Math.round((((a / TAU) % 1) + 1) % 1 * 32) & 31; }
export const row32 = (d) => (d <= 8 ? 8 - d : d < 24 ? d - 8 : 40 - d);
export const flip32 = (d) => d > 8 && d < 24;
export const angle32 = (d) => (d * TAU) / 32;

/** 8 directions for bodies on the ground (5 baked rows). */
const ROW8 = [2, 1, 0, 1, 2, 3, 4, 3];
export function dir8(a) { return Math.round((((a / TAU) % 1) + 1) % 1 * 8) & 7; }
export const row8 = (d) => ROW8[d];
export const flip8 = (d) => d > 2 && d < 6;

/**
 * Puts frames on a canvas in world units. Holds the world -> device transform; every sprite sets its own
 * transform (no save/restore: those are slow on phones), so call `world()` before drawing plain shapes.
 */
export class Pen {
  constructor() { this.k = 1; this.ox = 0; this.oy = 0; }

  view(k, ox, oy) { this.k = k; this.ox = ox; this.oy = oy; }

  world(ctx) { ctx.setTransform(this.k, 0, 0, this.k, this.ox, this.oy); }

  /** Frame `i` with its anchor at world (x, y). Returns false while the sheet is not there yet. */
  put(ctx, sh, i, x, y, flip = false, sx = 1, sy = sx) {
    const img = sh.img;
    if (img === null || i < 0) return false;
    const f = sh.f, o = i * 6, w = f[o + 2], h = f[o + 3];
    if (w < 2) return true; // an empty frame
    const k = this.k / sh.s;
    ctx.setTransform(flip ? -k * sx : k * sx, 0, 0, k * sy, this.ox + this.k * x, this.oy + this.k * y);
    ctx.drawImage(img, f[o], f[o + 1], w, h, f[o + 4] / -8, f[o + 5] / -8, w, h);
    return true;
  }

  /** The same, turned by `rot` around the point (px, py) relative to the anchor. */
  spin(ctx, sh, i, x, y, flip, rot, px = 0, py = 0, sx = 1, sy = sx) {
    const img = sh.img;
    if (img === null || i < 0) return false;
    const f = sh.f, o = i * 6, w = f[o + 2], h = f[o + 3];
    if (w < 2) return true;
    this._turn(ctx, sh.s, x, y, flip, rot, px, py, sx, sy);
    ctx.drawImage(img, f[o], f[o + 1], w, h, f[o + 4] / -8, f[o + 5] / -8, w, h);
    return true;
  }

  _turn(ctx, s, x, y, flip, rot, px, py, sx, sy) {
    const k = this.k / s, c = Math.cos(rot), n = Math.sin(rot), mx = flip ? -sx : sx;
    // screen = view · T(x + px, y + py) · R(rot) · T(-px, -py) · S(mx, sy) / s
    const tx = x + px - c * px + n * py, ty = y + py - n * px - c * py;
    ctx.setTransform(c * k * mx, n * k * mx, -n * k * sy, c * k * sy, this.ox + this.k * tx, this.oy + this.k * ty);
  }

  /** A frame that was painted onto a page: recoloured (dye.js) or tinted (ghosts.js). */
  cell(ctx, c, x, y, flip = false, rot = 0, px = 0, py = 0, sx = 1, sy = sx) {
    if (!c || c.w < 2) return;
    if (rot) this._turn(ctx, c.s, x, y, flip, rot, px, py, sx, sy);
    else { const k = this.k / c.s; ctx.setTransform(flip ? -k * sx : k * sx, 0, 0, k * sy, this.ox + this.k * x, this.oy + this.k * y); }
    ctx.drawImage(c.page, c.x, c.y, c.w, c.h, -c.ax, -c.ay, c.w, c.h);
  }

  /** Only the part of a frame above `y1` (world units below the anchor), moved down by `sink`: something half in the ground, or the wall you stand behind. */
  upper(ctx, sh, i, x, y, flip, y1, sink = 0) {
    const img = sh.img;
    if (img === null || i < 0) return false;
    const f = sh.f, o = i * 6, w = f[o + 2], h = Math.min(f[o + 3], Math.round(f[o + 5] / 8 + (y1 - sink) * sh.s));
    if (h < 1) return true;
    const k = this.k / sh.s;
    ctx.setTransform(flip ? -k : k, 0, 0, k, this.ox + this.k * x, this.oy + this.k * (y + sink));
    ctx.drawImage(img, f[o], f[o + 1], w, h, f[o + 4] / -8, f[o + 5] / -8, w, h);
    return true;
  }
}
