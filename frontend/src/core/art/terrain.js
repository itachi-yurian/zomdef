import { TILE_SIZE, TERRAIN, hash2, pondDepth, shoreAt } from '@zd/shared';
import { pondTex, worldOf } from './worlds.js';

/**
 * THE GROUND
 * Painted once per 8×8-tile chunk into an offscreen canvas, a few milliseconds per frame, and then drawn
 * with one drawImage per chunk. Every random choice is a hash of world coordinates and everything near a
 * border is painted by both neighbours, so chunks join without seams.
 *
 *  grass   seamless texture under big soft patches of lighter, darker and drier green
 *  dirt    the map's dirt tiles become round strokes, blurred and cut out along noise, so roads have ragged,
 *          natural edges; grass hangs over them and throws a little shadow
 *  plaza   rings of old paving stones around the core
 *  details tufts along every edge, flowers, clover, stones, litter under trees, rot around zombie nests
 *  landing the concrete pad for the helicopter, and the sick ground in the belt of gas around it
 *
 * The other worlds (worlds.js) swap the textures, colours and details. All but forest and city have ponds: ice, water
 * with a wet shore, black swamp water with lily pads, or lava in scorched ground. The city has straight asphalt streets
 * with kerbs and worn road markings, and paved ground along them.
 */

const T = TILE_SIZE;
const CHUNK = 8, CW = CHUNK * T;
const ROAD_R = 18; // half-width of a dirt stroke
const PAD = 28; // extra units computed around a chunk (blur reach + ragged edge)
const M = CW + PAD * 2;
const TEX = 512; // world units one repeat of a ground texture covers
const TAU = Math.PI * 2;

/** Smooth noise that repeats every 256 units, -1..1, one value per unit. */
const NOISE = 256;
let noiseTable = null;
function noise() {
  if (noiseTable) return noiseTable;
  const out = new Float32Array(NOISE * NOISE);
  for (const [cell, amp, salt] of [[16, 0.62, 1], [8, 0.38, 2], [4, 0.22, 3]]) {
    const n = NOISE / cell, v = new Float32Array(n * n);
    for (let i = 0; i < v.length; i++) v[i] = hash2(i % n, (i / n) | 0, 900 + salt) * 2 - 1;
    for (let y = 0; y < NOISE; y++) {
      const gy = y / cell, y0 = gy | 0, fy = gy - y0, sy = fy * fy * (3 - 2 * fy), ra = (y0 % n) * n, rb = ((y0 + 1) % n) * n;
      for (let x = 0; x < NOISE; x++) {
        const gx = x / cell, x0 = gx | 0, fx = gx - x0, sx = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % n;
        const a = v[ra + x0] + (v[ra + x1] - v[ra + x0]) * sx, b = v[rb + x0] + (v[rb + x1] - v[rb + x0]) * sx;
        out[y * NOISE + x] += (a + (b - a) * sy) * amp;
      }
    }
  }
  return (noiseTable = out);
}

const make = (w, h, opts) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', opts)]; };

/** The outline of a pond, `grow` times its size. */
function shorePath(g, p, grow = 1) {
  const n = 40, at = (i) => { const t = (i / n) * TAU, r = shoreAt(p, t) * grow; return [p.x + Math.cos(t) * r, p.y + (Math.sin(t) * r) / 1.3]; };
  let [x, y] = at(0);
  g.beginPath();
  for (let i = 1; i <= n + 1; i++) {
    const [nx, ny] = at(i % n), mx = (x + nx) / 2, my = (y + ny) / 2;
    if (i === 1) g.moveTo(mx, my); else g.quadraticCurveTo(x, y, mx, my);
    x = nx; y = ny;
  }
  g.closePath();
}

/** `n` thin layers from the outside in: together a bank without a visible edge. */
const soft = (from, to, n, rgb, a) => Array.from({ length: n }, (_, i) => [from + ((to - from) * i) / (n - 1), `rgba(${rgb},${a})`]);
/** The bank of a pond by what is in it, from the outside in: [how many times its size, colour]. */
const BANKS = {
  ice: [[1.13, 'rgba(255,255,255,0.35)'], [1.07, 'rgba(255,255,255,0.55)'], [1.025, 'rgba(116,146,196,0.55)']], // snow banked up around it, and its shade on the ice
  water: [[1.34, 'rgba(150,96,44,0.16)'], [1.22, 'rgba(136,84,38,0.24)'], [1.11, 'rgba(112,66,30,0.4)'], [1.035, 'rgba(70,52,34,0.55)']],
  bog: [...soft(1.38, 1.1, 8, '48,38,24', 0.105), [1.04, 'rgba(26,24,16,0.62)']],
  lava: [...soft(1.54, 1.12, 12, '28,13,15', 0.095), [1.085, 'rgba(96,26,14,0.75)'], [1.035, 'rgba(226,88,24,0.8)']],
};
/** The shade the far bank throws on it, and the light on the near edge. */
const EDGES = { ice: ['rgba(86,120,180,0.5)', 'rgba(255,255,255,0.75)'], water: ['rgba(8,60,72,0.42)', 'rgba(224,255,240,0.6)'], bog: ['rgba(8,14,8,0.5)', 'rgba(150,170,104,0.4)'], lava: ['rgba(70,14,8,0.5)', 'rgba(255,232,140,0.7)'] };

const STREET_R = 48; // half the width of a city street
const PAVED = 46; // so far from the kerb the ground is paved

export class Ground {
  constructor(map, art) {
    this.map = map;
    this.n = Math.ceil(map.n / CHUNK); // chunks on each side (64 at the most: see their keys)
    this.art = art;
    this.world = worldOf(map.theme);
    this.plazaSheet = `w_plaza${this.world.suffix}`;
    this.decalSheet = `w_decal${this.world.suffix}`;
    this.sheets = [this.world.ground.tex, this.world.road.tex, this.world.pave?.tex, pondTex(this.world), this.decalSheet].filter(Boolean);
    this.chunks = new Map(); // key -> {c, g, ready, used, job}: painted for the picture quality of now
    this.past = new Map(); // the same, painted for the one before: shown until the new picture of the place is ready
    this.max = 42; // so many chunks are kept
    this.frame = 0;
    this.detail = true;
    this.ss = 2;
    this.sharp = 0; // how many big textures it was painted with (at 2 px per unit; below that any will do)
    this._fills = new Map(); // textures as repeating fills (see _fill)
    this._near = new Map(); // chunk key -> map objects that leave a mark on it
    for (const o of map.objects) {
      if (o.kind === 'hwall' || o.kind === 'crate' || o.kind === 'fence' || o.kind === 'lamp' || o.kind === 'sign') continue;
      const r = (o.w ? Math.max(o.w, o.h) / 2 : o.r) + (o.kind === 'nest' ? 120 : 40);
      for (let cy = Math.floor((o.y - r) / CW); cy <= Math.floor((o.y + r) / CW); cy++)
        for (let cx = Math.floor((o.x - r) / CW); cx <= Math.floor((o.x + r) / CW); cx++) {
          const k = cy * 64 + cx;
          let l = this._near.get(k);
          if (!l) this._near.set(k, (l = []));
          l.push(o);
        }
    }
    const z = map.baseZone;
    this.plaza = z?.radius ? { x: z.x, y: z.y, r: 108 } : null;
    if (this.plaza) this.sheets.push(this.plazaSheet);
    this.landing = map.heli ? map.landing : null; // where the helicopter lands
    if (this.landing) this.sheets.push('w_pad');
  }

  /** Are the textures there? (Until then the ground is one plain colour.) */
  get textures() { return this.sheets.every((n) => this.art.sheet(n).ready); }

  /** Is everything the camera sees painted? */
  settled(cam) {
    if (!this.textures) return false;
    const [x0, y0, x1, y1] = this._view(cam);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) { const k = cy * 64 + cx; if (!this.chunks.get(k)?.ready && !this.past.has(k)) return false; }
    return true;
  }

  _view(cam) {
    const hw = cam.worldViewW / 2, hh = cam.worldViewH / 2, at = (v) => Math.max(0, Math.min(this.n - 1, Math.floor(v / CW)));
    return [at(cam.x - hw), at(cam.y - hh), at(cam.x + hw), at(cam.y + hh)];
  }

  /** Is there ground everywhere in view (and not the edge of the world)? */
  covers(cam) { const w = cam.worldViewW / 2, h = cam.worldViewH / 2, m = this.n * CW; return cam.x - w >= 0 && cam.y - h >= 0 && cam.x + w <= m && cam.y + h <= m; }

  /** Draw the visible chunks and paint for up to `budget` ms on missing ones (longer while something in view has no picture). */
  draw(ctx, pen, cam, ss, detail, budget) {
    this.frame++;
    const wait = this._renew(ss, detail), view = this._view(cam), [x0, y0, x1, y1] = view, tex = this.textures;
    const visible = (x1 - x0 + 1) * (y1 - y0 + 1);
    this.max = Math.max(this.ss > 1.5 ? 42 : 64, visible + 14);
    let missing = false;
    pen.world(ctx);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const k = cy * 64 + cx, c = this.chunks.get(k), p = c?.ready ? c : this.past.get(k);
        if (c) c.used = this.frame;
        if (p) ctx.drawImage(p.c, cx * CW, cy * CW, CW + 0.5, CW + 0.5); // +0.5 hides hairline seams
        else {
          if (tex) this._sketch(ctx, pen, cx, cy);
          else { ctx.fillStyle = this.world.ground.base; ctx.fillRect(cx * CW, cy * CW, CW + 0.5, CW + 0.5); }
          missing = true;
        }
      }
    if (!tex) return;
    const t0 = performance.now(), limit = missing ? Math.max(budget, 10) : budget;
    do {
      const next = this._next(view, cam, wait);
      if (next) this._work(next[0], next[1], t0 + limit);
      else { if (!wait) for (const k of this.past.keys()) this._forget(k); return; }
    } while (performance.now() - t0 < limit);
  }

  /**
   * The picture quality has changed, or the big textures have come: everything is painted anew. What was painted before
   * stays on screen until the new picture of its place is ready, or the paths would vanish for a moment.
   * Returns true while the big textures are still on their way: until then the ground stays as it is.
   */
  _renew(ss, detail) {
    let sharp = 0, coming = false;
    if (ss > 1.5) for (const n of this.sheets) { const sh = this.art.sheet(n); if (sh.tier === 'h') sharp++; else if (sh.want) coming = true; }
    if (ss === this.ss && detail === this.detail && sharp <= this.sharp) return false;
    if (coming && this.chunks.size + this.past.size > 0) return true;
    for (const [k, c] of this.chunks) if (c.ready) { this._forget(k); this.past.set(k, c); } else c.c.width = c.c.height = 0;
    this.chunks.clear();
    for (const k of this.past.keys()) { if (this.past.size <= this.max) break; this._forget(k); } // the oldest first
    this.ss = ss; this.detail = detail; this.sharp = sharp;
    return false;
  }

  /** Let go of the old picture of a chunk. (Phones have little memory for canvases: they get it back at once.) */
  _forget(k) { const p = this.past.get(k); if (p) { p.c.width = p.c.height = 0; this.past.delete(k); } }

  /** What to paint next: what has no picture in view, then what still shows its old one (`wait`: not yet), then what lies just outside. */
  _next([x0, y0, x1, y1], cam, wait) {
    let old = null;
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const k = cy * 64 + cx;
        if (this.chunks.get(k)?.ready) continue;
        if (!this.past.has(k)) return [cx, cy];
        if (!wait) old ??= [cx, cy];
      }
    return old ?? this._around(cam, wait);
  }

  /**
   * A quick sketch of a chunk that has no picture yet, straight onto the screen: its ground and its paths, without ragged
   * edges and details. So there are paths at once when the camera jumps across the map.
   */
  _sketch(ctx, pen, cx, cy) {
    const L = this.world, x = cx * CW, y = cy * CW, size = CW + 0.5, near = this._near.get(cy * 64 + cx) ?? [];
    this._quarter(ctx, L.ground.tex, cx, cy, x, y, size);
    if (L.ground.wash) { ctx.fillStyle = L.ground.wash; ctx.fillRect(x, y, size, size); }
    ctx.save();
    ctx.beginPath(); ctx.rect(x - 1, y - 1, CW + 2, CW + 2); ctx.clip(); // (a little over its neighbours, or thin lines show between them)
    for (const p of this.map.ponds ?? []) if (this._sees(p, p.r * 1.2, x, y)) { shorePath(ctx, p); ctx.fillStyle = pondTex(L) ? this._fill(ctx, pondTex(L)) : '#2f9c9f'; ctx.fill(); }
    const road = this.map.streets ? this._streets(cx, cy) : this._roads(cx, cy, near);
    for (const [draw, way] of [[L.pave ? this._paving(cx, cy, near) : null, L.pave], [road, L.road]]) if (draw) { ctx.fillStyle = ctx.strokeStyle = this._fill(ctx, way.tex, way.wash); draw(ctx); }
    for (const [o, name, frame] of [[this.plaza, this.plazaSheet, 'plaza'], [this.landing, 'w_pad', 'pad']]) if (o && this._sees(o, 130, x, y)) { const sh = this.art.sheet(name); pen.put(ctx, sh, sh.id(frame), o.x, o.y); }
    ctx.restore();
  }

  /** A texture (with a wash over it) as a small repeating fill in world units. */
  _fill(ctx, tex, wash = null) {
    let f = this._fills.get(tex);
    if (!f) {
      const N = 256, [c, g] = make(N, N);
      g.drawImage(this.art.sheet(tex).img, 0, 0, N, N);
      if (wash) { g.fillStyle = wash; g.fillRect(0, 0, N, N); }
      f = ctx.createPattern(c, 'repeat');
      f.setTransform(new DOMMatrix().scale(TEX / N));
      this._fills.set(tex, f);
    }
    return f;
  }

  /** The nearest unpainted chunk just outside the view, so walking never shows an unfinished one. */
  _around(cam, wait) {
    const [x0, y0, x1, y1] = this._view(cam);
    if ((x1 - x0 + 3) * (y1 - y0 + 3) > this.max) return null;
    let best = null, bd = 1e9;
    for (let cy = Math.max(0, y0 - 1); cy <= Math.min(this.n - 1, y1 + 1); cy++)
      for (let cx = Math.max(0, x0 - 1); cx <= Math.min(this.n - 1, x1 + 1); cx++) {
        const k = cy * 64 + cx, c = this.chunks.get(k);
        if (c?.ready) { c.used = this.frame; continue; }
        if (wait && this.past.has(k)) continue;
        const d = Math.hypot((cx + 0.5) * CW - cam.x, (cy + 0.5) * CW - cam.y);
        if (d < bd) { bd = d; best = [cx, cy]; }
      }
    return best;
  }

  _work(cx, cy, until) {
    const k = cy * 64 + cx;
    let c = this.chunks.get(k);
    if (!c) {
      if (this.chunks.size >= this.max) { // reuse the canvas of the one not seen for the longest time
        let old = null, ok = 0;
        for (const [key, q] of this.chunks) if (!old || q.used < old.used) { old = q; ok = key; }
        this.chunks.delete(ok);
        c = { c: old.c, g: old.g };
      } else { const px = Math.round(CW * this.ss), [cv, g] = make(px, px, { alpha: false }); c = { c: cv, g }; }
      c.ready = false; c.used = this.frame; c.job = this._paint(c.g, cx, cy);
      this.chunks.set(k, c);
    }
    while (!c.ready) {
      if (c.job.next().done) { c.ready = true; c.job = null; this._forget(k); }
      if (performance.now() > until) return;
    }
  }

  /** A chunk is a quarter of a texture's repeat (or an exact fraction of it): copy that part. */
  _quarter(g, name, cx, cy, x, y, size) {
    const img = this.art.sheet(name).img, s = (img.width * CW) / TEX;
    g.drawImage(img, (cx & 1) * s, (cy & 1) * s, s, s, x, y, size, size);
  }

  isDirt(x, y) { const n = this.map.n; return x >= 0 && y >= 0 && x < n && y < n && this.map.tiles[y * n + x] === TERRAIN.DIRT; }

  /** Paint one chunk; yields now and then so the frame rate never notices. */
  * _paint(g, cx, cy) {
    const ss = this.ss, ox = cx * CW, oy = cy * CW, near = this._near.get(cy * 64 + cx) ?? [], L = this.world;
    const world = () => g.setTransform(ss, 0, 0, ss, -ox * ss, -oy * ss);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    this._quarter(g, L.ground.tex, cx, cy, 0, 0, CW * ss);
    if (L.ground.wash) { g.fillStyle = L.ground.wash; g.fillRect(0, 0, CW * ss, CW * ss); }
    world();
    const TINTS = L.ground.tints; // big soft patches that keep the ground from looking like a repeated texture
    const CELL = 170, PR = 190;
    for (let j = Math.floor((oy - PR) / CELL); j <= Math.floor((oy + CW + PR) / CELL); j++)
      for (let i = Math.floor((ox - PR) / CELL); i <= Math.floor((ox + CW + PR) / CELL); i++) {
        const [col, a] = TINTS[(hash2(i, j, 4) * TINTS.length) | 0], r = 90 + hash2(i, j, 3) * 100;
        const x = (i + hash2(i, j, 1)) * CELL, y = (j + hash2(i, j, 2)) * CELL;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.55, `rgba(${col},${a * 0.6})`); gr.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    yield;

    // what stands here leaves a mark: litter and shade under trees, bare soil around rocks, rot around nests
    for (const o of near) {
      if (o.kind === 'tree') this._stain(g, o.x + 2, o.y + 3, 38, 27, ...L.stains.tree);
      else if (o.kind === 'rock' || o.kind === 'iron' || o.kind === 'gold') this._stain(g, o.x + 1, o.y + 4, 31, 22, ...L.stains.rock);
      else if (o.kind === 'wreck' || o.kind === 'ruin') this._stain(g, o.x + 2, o.y + 4, o.w / 2 + 22, o.h / 2 + 20, ...L.stains.wreck);
      else if (o.kind === 'house') this._stain(g, o.x, o.y + 6, o.w / 2 + 46, o.h / 2 + 46, ...L.stains.house);
    }
    for (const p of this.map.ponds ?? []) if (this._sees(p, p.r * 1.8, ox, oy)) { this._pond(g, p, cx, cy); world(); yield; }

    const city = this.map.streets, pl = this.plaza;
    const paved = L.pave ? yield* this._mask(cx, cy, this._paving(cx, cy, near), 5, 2) : null; // (grass creeps over its edge)
    if (paved) { yield* this._soil(g, cx, cy, paved, L.pave); world(); }
    const field = yield* city ? this._mask(cx, cy, this._streets(cx, cy), 1, 1) : this._mask(cx, cy, this._roads(cx, cy, near), 5, 2); // (streets have a sharp edge)
    if (field) yield* this._soil(g, cx, cy, field, L.road);
    if (city) { world(); this._markings(g, ox, oy); yield; }
    if (pl && this._sees(pl, 130, ox, oy)) this._put(g, this.art.sheet(this.plazaSheet), 'plaza', pl.x - ox, pl.y - oy, false, 1);
    world();
    const l = this.landing;
    if (l && this._sees(l, l.gas + 90, ox, oy)) {
      this._gassed(g, l, ox, oy);
      if (this._sees(l, 124, ox, oy)) { this._put(g, this.art.sheet('w_pad'), 'pad', l.x - ox, l.y - oy, false, 1); world(); }
      for (const o of near) if (o.kind === 'drum') this._sludge(g, o);
    }
    for (const o of near) if (o.kind === 'nest') this._rot(g, o);
    yield;
    yield* this._details(g, cx, cy, field, paved);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  _stain(g, x, y, rx, ry, col, a) {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.5, `rgba(${col},${a * 0.75})`); gr.addColorStop(1, `rgba(${col},0)`);
    g.save(); g.translate(x, y); g.scale(rx, ry);
    g.fillStyle = gr; g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  /** Is something at o.x, o.y with this reach on the chunk at ox, oy? */
  _sees(o, r, ox, oy) { return o.x + r > ox && o.x - r < ox + CW && o.y + r > oy && o.y - r < oy + CW; }

  /** A frozen pond (snow), water with a wet shore (desert), the black water of the swamp, or a lake of lava. */
  _pond(g, p, cx, cy) {
    const kind = this.world.pond, tex = pondTex(this.world), ss = this.ss, ox = cx * CW, oy = cy * CW;
    for (const [k, col] of BANKS[kind]) { shorePath(g, p, k); g.fillStyle = col; g.fill(); }
    g.save();
    shorePath(g, p, 1);
    g.clip();
    if (tex) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      this._quarter(g, tex, cx, cy, 0, 0, CW * ss);
      g.setTransform(ss, 0, 0, ss, -ox * ss, -oy * ss);
      if (kind === 'bog') this._pads(g, p);
      else if (kind === 'lava') { // white-hot in the middle, cooling towards its shore
        this._stain(g, p.x, p.y, p.r * 0.8, p.r * 0.62, '255,226,120', 0.3);
        for (const [w, col] of [[34, 'rgba(120,20,10,0.16)'], [18, 'rgba(110,18,10,0.22)']]) { shorePath(g, p, 1); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
      } else for (let i = 0; i < 7; i++) { // snow blown over the ice
        const a = hash2(p.x, i, 72) * TAU, d = p.r * (0.35 + hash2(p.y, i, 73) * 0.6), r = p.r * (0.2 + hash2(i, p.x, 74) * 0.26);
        this._stain(g, p.x + Math.cos(a) * d, p.y + (Math.sin(a) * d) / 1.3, r, r * 0.5, '244,249,255', 0.75);
      }
    } else {
      const w = g.createRadialGradient(p.x, p.y, p.r * 0.1, p.x, p.y, p.r * 1.08);
      w.addColorStop(0, '#16707f'); w.addColorStop(0.5, '#1f8f98'); w.addColorStop(0.82, '#43b7ae'); w.addColorStop(1, '#8fdcc2');
      g.fillStyle = w; g.fillRect(p.x - p.r * 1.3, p.y - p.r * 1.3, p.r * 2.6, p.r * 2.6);
      g.lineCap = 'round';
      for (let i = 0; i < 16; i++) { // ripples
        const a = hash2(p.x, i, 75) * TAU, d = Math.sqrt(hash2(p.y, i, 76)) * p.r * 0.85, len = 8 + hash2(i, p.y, 77) * 20, x = p.x + Math.cos(a) * d, y = p.y + (Math.sin(a) * d) / 1.3;
        g.strokeStyle = i % 3 ? 'rgba(200,250,240,0.34)' : 'rgba(10,70,86,0.3)'; g.lineWidth = i % 3 ? 1.6 : 2.2;
        g.beginPath(); g.moveTo(x - len, y); g.quadraticCurveTo(x, y + (i % 2 ? 3 : -3), x + len, y); g.stroke();
      }
    }
    // the far bank throws a shade on it, the near edge catches light
    const [shade, light] = EDGES[kind];
    g.lineWidth = 11; g.strokeStyle = shade;
    g.translate(0, 4); shorePath(g, p, 1.02); g.stroke();
    g.translate(0, -7); g.lineWidth = 3.4; g.strokeStyle = light;
    shorePath(g, p, 1); g.stroke();
    g.restore();
  }

  /** Lily pads in small groups, one in four with a flower. */
  _pads(g, p) {
    for (let i = 0, n = Math.round(p.r / 9); i < n; i++) {
      const a = hash2(p.x, i >> 1, 86) * TAU, d = Math.sqrt(hash2(p.y, i >> 1, 87)) * p.r * 0.84, r = 6.5 + hash2(i, p.x, 88) * 5.5, turn = hash2(i, p.y, 89) * TAU;
      const x = p.x + Math.cos(a) * d + (i & 1 ? r * 1.7 : 0), y = p.y + (Math.sin(a) * d) / 1.3 + (i & 1 ? r * 0.7 : 0);
      if (pondDepth(p, x, y) > 0.9) continue;
      const leaf = (dx, dy, q, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x + dx + Math.cos(turn) * q * 0.2, y + dy + Math.sin(turn) * q * 0.14); g.ellipse(x + dx, y + dy, q, q * 0.72, 0, turn + 0.3, turn + TAU - 0.3); g.closePath(); g.fill(); };
      leaf(1, 2.6, r + 0.8, 'rgba(8,16,8,0.5)');
      leaf(0, 0, r + 1.1, '#1c3322');
      leaf(0, 0, r, i % 3 ? '#4f8f4a' : '#5f9a3f');
      leaf(-r * 0.1, -r * 0.1, r * 0.72, i % 3 ? '#63a656' : '#78b24c');
      g.strokeStyle = 'rgba(28,64,32,0.55)'; g.lineWidth = 0.9;
      g.beginPath();
      for (let k = 1; k < 6; k++) { const t = turn + (k / 6) * TAU; g.moveTo(x, y); g.lineTo(x + Math.cos(t) * r * 0.8, y + Math.sin(t) * r * 0.58); }
      g.stroke();
      if (i % 4 !== 1) continue;
      for (const [q, m, col] of [[4.6, 7, '#7a2f5c'], [3.9, 7, '#f29ac4'], [2.4, 5, '#ffd0e4']]) for (let k = 0; k < m; k++) { const t = (k / m) * TAU + q; g.fillStyle = col; g.beginPath(); g.ellipse(x + Math.cos(t) * q * 0.62, y - 1.5 + Math.sin(t) * q * 0.45, q * 0.6, q * 0.42, t, 0, TAU); g.fill(); }
      g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(x, y - 1.8, 1.4, 0, TAU); g.fill();
    }
  }

  /** The city: is it street or pavement here? */
  paved(x, y) {
    const S = this.map.streets, R = STREET_R + PAVED - 8;
    if (!S) return this.isDirt(Math.floor(x / T), Math.floor(y / T));
    for (const s of S) if (Math.abs((s.down ? x : y) - s.mid) < R && (s.down ? y : x) > s.from * T && (s.down ? y : x) < s.to * T) return true;
    return this.map.blocks.some((b) => b.lot && x > b.x0 * T && x < b.x1 * T && y > b.y0 * T && y < b.y1 * T);
  }

  /** The pond at a point, or null. */
  pondAt(x, y) {
    for (const p of this.map.ponds ?? []) if (Math.abs(x - p.x) < p.r * 1.2 && Math.abs(y - p.y) < p.r && pondDepth(p, x, y) < 1) return p;
    return null;
  }

  /** How much of what `draw` paints is on each unit of this chunk (plus a margin): a field of M×M, 0..1, blurred `passes` times; null without `draw`. */
  * _mask(cx, cy, draw, blur, passes) {
    if (!draw) return null;
    if (!this._maskC) [this._maskC, this._mg] = make(M, M, { willReadFrequently: true });
    const g = this._mg;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, M, M);
    g.translate(PAD - cx * CW, PAD - cy * CW);
    g.strokeStyle = g.fillStyle = '#fff';
    draw(g);
    const d = g.getImageData(0, 0, M, M).data;
    const f = new Float32Array(M * M), tmp = new Float32Array(M * M);
    for (let i = 0; i < f.length; i++) f[i] = d[i * 4 + 3] / 255;
    yield;
    for (let k = 0; k < passes; k++) { blurRows(f, tmp, M, blur); blurRows(tmp, f, M, blur); yield; } // each pass also transposes
    return f;
  }

  /** The pieces of city street on this chunk: [x, y, w, h], each `grow` units bigger all around; and its car parks. */
  _pieces(cx, cy, grow, lots) {
    const x0 = cx * CW - PAD - grow, y0 = cy * CW - PAD - grow, x1 = x0 + M + grow * 2, y1 = y0 + M + grow * 2, out = [];
    const add = (x, y, w, h) => { if (x < x1 && x + w > x0 && y < y1 && y + h > y0) out.push([x - grow, y - grow, w + grow * 2, h + grow * 2]); };
    for (const s of this.map.streets) { const a = s.from * T, l = (s.to - s.from) * T; if (s.down) add(s.mid - STREET_R, a, STREET_R * 2, l); else add(a, s.mid - STREET_R, l, STREET_R * 2); }
    if (lots) for (const b of this.map.blocks) if (b.lot) add(b.x0 * T + 34, b.y0 * T + 34, (b.x1 - b.x0) * T - 68, (b.y1 - b.y0) * T - 68);
    return out;
  }

  // The ways on a chunk: each gives a function that draws them (in world units), or null when there are none here.

  /** City streets. */
  _streets(cx, cy) {
    const l = this._pieces(cx, cy, 0, true);
    return l.length ? (g) => { for (const r of l) g.fillRect(...r); } : null;
  }

  /** Paved ground along the streets and around houses. */
  _paving(cx, cy, near) {
    const l = this.map.streets ? this._pieces(cx, cy, PAVED, true) : [];
    for (const o of near) if (o.kind === 'house') l.push([o.x - o.w / 2 - 28, o.y - o.h / 2 - 24, o.w + 56, o.h + 62]);
    return l.length ? (g) => { for (const r of l) g.fillRect(...r); } : null;
  }

  /** Kerbs, worn lines down the middle, zebra crossings and parking bays. */
  _markings(g, ox, oy) {
    const S = this.map.streets, x1 = ox + CW, y1 = oy + CW, R = STREET_R;
    const rect = (down, along, across, len, wide) => { // along the street, across it
      const [x, y, w, h] = down ? [across, along, wide, len] : [along, across, len, wide];
      if (x < x1 && x + w > ox && y < y1 && y + h > oy) g.fillRect(x, y, w, h);
    };
    S.forEach((s, n) => {
      if (s.mid + R + 8 < (s.down ? ox : oy) || s.mid - R - 8 > (s.down ? x1 : y1)) return;
      const cross = S.filter((o) => o.down !== s.down && s.mid > o.from * T - R && s.mid < o.to * T + R).map((o) => o.mid);
      const a = s.from * T, b = s.to * T, lo = Math.max(a, (s.down ? oy : ox) - 40), hi = Math.min(b, (s.down ? y1 : x1) + 40);
      const away = (q) => Math.min(1e9, ...cross.map((c) => Math.abs(c - q)));
      for (let k = Math.floor(lo / 32); k * 32 < hi; k++) { // kerb stones: here and there one is broken or gone
        const q = k * 32;
        if (q < a || away(q + 16) < R + 10) continue;
        for (const side of [-1, 1]) {
          const r = hash2(k, n * 2 + side, 80), edge = s.mid + side * (R + 2.6);
          if (r < 0.09) continue;
          g.fillStyle = 'rgba(22,20,24,0.5)'; rect(s.down, q, edge - 3.4 + 1.6, 32, 7);
          g.fillStyle = r < 0.5 ? '#a9a79c' : '#b8b5a8'; rect(s.down, q + 0.7, edge - 3, r < 0.17 ? 17 : 30.6, 5.6);
          g.fillStyle = 'rgba(255,252,236,0.5)'; rect(s.down, q + 0.7, edge - 3, r < 0.17 ? 17 : 30.6, 1.5);
        }
      }
      for (let k = Math.floor(lo / 62); k * 62 < hi; k++) { // the broken line
        const q = k * 62;
        if (q < a + 20 || q > b - 50 || away(q + 15) < R + 58) continue;
        g.fillStyle = `rgba(238,226,176,${0.18 + hash2(k, n, 81) * 0.5})`;
        rect(s.down, q, s.mid - 2, 30, 4);
      }
      for (const c of cross) for (const side of [-1, 1]) { // zebra crossings
        const q = c + side * (R + 26);
        if (q < a + 10 || q > b - 10 || hash2(c, s.mid, 82 + side) < 0.3) continue;
        for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(232,230,222,${0.16 + hash2(i, c + side, 83) * 0.5})`; rect(s.down, q - 11, s.mid - R + 6 + i * 12.6, 22, 7); }
        g.fillStyle = `rgba(232,230,222,${0.25 + hash2(c, n, 84) * 0.3})`; rect(s.down, q + side * 21 - 2, side > 0 ? s.mid - R + 5 : s.mid + 2, 4, R - 7);
      }
    });
    for (const b of this.map.blocks) { // parking bays
      if (!b.lot) continue;
      const cx = ((b.x0 + b.x1) / 2) * T, cy = ((b.y0 + b.y1) / 2) * T;
      for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) {
        g.fillStyle = `rgba(232,230,222,${0.2 + hash2(i, r + b.x0, 85) * 0.42})`;
        const x = cx - 264 + i * 88, y = cy - 170 + r * 170;
        if (x > ox - 8 && x < x1 + 8 && y > oy - 60 && y < y1 + 60) g.fillRect(x - 1.8, y - 50, 3.6, 100);
      }
    }
  }

  /** Paths: round strokes from one dirt tile to the next. */
  _roads(cx, cy, near) {
    const ox = cx * CW - PAD, oy = cy * CW - PAD;
    const tx0 = Math.floor(ox / T) - 1, ty0 = Math.floor(oy / T) - 1, tx1 = Math.floor((ox + M) / T) + 1, ty1 = Math.floor((oy + M) / T) + 1;
    const segs = [], dots = [];
    for (let y = ty0; y <= ty1; y++)
      for (let x = tx0; x <= tx1; x++) {
        if (!this.isDirt(x, y)) continue;
        const px = (x + 0.5) * T, py = (y + 0.5) * T;
        dots.push(px, py, ROAD_R + 1 + hash2(x, y, 5) * 6);
        if (this.isDirt(x + 1, y)) segs.push(px, py, px + T, py);
        if (this.isDirt(x, y + 1)) segs.push(px, py, px, py + T);
        if (this.isDirt(x + 1, y + 1)) segs.push(px, py, px + T, py + T);
        if (this.isDirt(x - 1, y + 1)) segs.push(px, py, px - T, py + T);
      }
    for (const o of near) { // a trodden spot in front of every door
      if (o.kind !== 'house') continue;
      const dx = (o.tx + Math.floor((o.tw - 2) / 2) + 1) * T, by = (o.ty + o.th) * T;
      dots.push(dx, by + 8, 27, dx + 9, by + 30, 19);
      if (o.doors?.includes('w')) dots.push(o.tx * T - 8, o.y + 2, 23);
      if (o.doors?.includes('e')) dots.push((o.tx + o.tw) * T + 8, o.y + 2, 23);
    }
    if (!dots.length) return null;
    return (g) => {
      g.lineCap = 'round'; g.lineWidth = ROAD_R * 2;
      g.beginPath();
      for (let i = 0; i < segs.length; i += 4) { g.moveTo(segs[i], segs[i + 1]); g.lineTo(segs[i + 2], segs[i + 3]); }
      g.stroke();
      g.beginPath();
      for (let i = 0; i < dots.length; i += 3) { g.moveTo(dots[i] + dots[i + 2], dots[i + 1]); g.arc(dots[i], dots[i + 1], dots[i + 2], 0, TAU); }
      g.fill();
    };
  }

  /** Cut the dirt (or asphalt, or paving: `L`, see worlds.js) out along the ragged edge of the field and shade that edge. */
  * _soil(g, cx, cy, dirt, L) {
    const ss = this.ss, P = Math.round(CW * ss), nz = noise(), rag = L.rag, [dr, dg, db] = L.dark, [lr, lg, lb] = L.light, [hr, hg, hb] = L.hug;
    if (this._sm?.width !== P) { [this._sm, this._smg] = make(P, P); [this._la, this._lag] = make(P, P); }
    const cut = this._smg.createImageData(P, P), shade = this._lag.createImageData(P, P), C = cut.data, S = shade.data;
    const step = 1 / ss, at = (f, x, y, k) => f[y * M + x] + nz[((y - PAD) & 255) * NOISE + ((x - PAD) & 255)] * k;
    for (let y = 0; y < P; y++) {
      const wy = PAD + (y + 0.5) * step - 0.5, y0 = wy | 0, fy = wy - y0;
      for (let x = 0; x < P; x++) {
        const wx = PAD + (x + 0.5) * step - 0.5, x0 = wx | 0, fx = wx - x0;
        const r = y0 * M + x0, raw = dirt[r];
        const q = (y * P + x) * 4;
        if (raw > 0.02) {
          const a = at(dirt, x0, y0, rag), b = at(dirt, x0 + 1, y0, rag), c = at(dirt, x0, y0 + 1, rag), e = at(dirt, x0 + 1, y0 + 1, rag);
          const v = a + (b - a) * fx + (c - a + (a - b - c + e) * fx) * fy;
          const k = v < 0.46 ? 0 : v > 0.54 ? 1 : (v - 0.46) / 0.08;
          if (k > 0) {
            C[q + 3] = k * 255;
            // the grass above and to the left stands over the path and shades it; the far edge catches light
            const up = at(dirt, x0 - 2, y0 - 4, rag), dn = at(dirt, x0 + 1, y0 + 4, rag);
            let dark = v < 0.72 ? (0.72 - v) * 0.7 : 0;
            if (up < 0.52) dark += Math.min(0.42, (0.52 - up) * 1.5);
            if (dark > 0.01) { S[q] = dr; S[q + 1] = dg; S[q + 2] = db; S[q + 3] = Math.min(0.62, dark) * k * 255; } else if (dn < 0.56 && v < 0.95) { S[q] = lr; S[q + 1] = lg; S[q + 2] = lb; S[q + 3] = Math.min(0.2, (0.56 - dn) * 0.8) * 255; }
          } else if (v > 0.26) { S[q] = hr; S[q + 1] = hg; S[q + 2] = hb; S[q + 3] = ((v - 0.26) / 0.2) * 0.42 * 255; } // darker grass hugging the path
        }
      }
      if ((y & 63) === 63) yield;
    }
    const m = this._smg;
    m.globalCompositeOperation = 'source-over';
    m.putImageData(cut, 0, 0);
    m.globalCompositeOperation = 'source-in';
    this._quarter(m, L.tex, cx, cy, 0, 0, P);
    if (L.wash) { m.globalCompositeOperation = 'source-atop'; m.fillStyle = L.wash; m.fillRect(0, 0, P, P); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this._sm, 0, 0);
    this._lag.putImageData(shade, 0, 0);
    g.drawImage(this._la, 0, 0);
    yield;
  }

  /** Purple-black rot with glowing veins creeping out from under a zombie nest. */
  _rot(g, o) {
    this._stain(g, o.x, o.y + 4, 112, 88, '52,30,66', 0.62);
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * TAU + hash2(o.x, i, 7) * 0.4, L = 62 + hash2(o.y, i, 8) * 56;
      g.lineCap = 'round';
      for (const [w, col] of [[7, 'rgba(38,20,48,0.55)'], [3.4, 'rgba(90,42,112,0.75)'], [1.1, 'rgba(160,240,110,0.75)']]) {
        g.strokeStyle = col;
        let x = o.x + Math.cos(a) * 22, y = o.y + 4 + Math.sin(a) * 17, d = a;
        for (let k = 0; k < 5; k++) { // tapering towards the tip
          d += (hash2(o.x + i, k, 9) - 0.5) * 1.1;
          const nx = x + Math.cos(d) * (L / 5), ny = y + Math.sin(d) * (L / 5) * 0.8;
          g.lineWidth = Math.max(0.5, w * (1 - k / 5.5));
          g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
          x = nx; y = ny;
        }
      }
    }
    for (let i = 0; i < 26; i++) {
      const a = hash2(o.x + i, o.y, 11) * TAU, d = 34 + hash2(o.x, o.y + i, 12) * 62, r = 2 + hash2(i, o.x, 13) * 5;
      g.fillStyle = 'rgba(44,24,58,0.6)';
      g.beginPath(); g.ellipse(o.x + Math.cos(a) * d, o.y + 4 + Math.sin(a) * d * 0.8, r, r * 0.72, 0, 0, TAU); g.fill();
    }
  }

  /** The gas has made the ground sick: yellow-green all through the belt, with darker and paler patches. Around the pad it is clean. */
  _gassed(g, l, ox, oy) {
    const R = l.gas + 90, gr = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, R), [r, gn, b] = [168, 184, 48];
    for (const [d, a] of [[l.clear - 40, 0], [l.clear + 170, 0.34], [l.gas - 240, 0.34], [R, 0]]) gr.addColorStop(d / R, `rgba(${r},${gn},${b},${a})`);
    g.fillStyle = gr; g.fillRect(ox, oy, CW, CW);
    const CELL = 104, PR = 84;
    for (let j = Math.floor((oy - PR) / CELL); j <= Math.floor((oy + CW + PR) / CELL); j++)
      for (let i = Math.floor((ox - PR) / CELL); i <= Math.floor((ox + CW + PR) / CELL); i++) {
        const kind = hash2(i, j, 90), x = (i + hash2(i, j, 91)) * CELL, y = (j + hash2(i, j, 92)) * CELL, q = 34 + hash2(i, j, 93) * 48, d = Math.hypot(x - l.x, y - l.y);
        if (kind > 0.62 || d < l.clear + 60 + q || d > l.gas - q * 0.5) continue;
        this._stain(g, x, y, q, q * 0.72, kind < 0.36 ? '92,108,22' : '206,222,92', kind < 0.36 ? 0.34 : 0.26);
      }
  }

  /** What runs out of a leaking barrel: a thick puddle that shines. */
  _sludge(g, o) {
    this._stain(g, o.x + 3, o.y + 6, 46, 32, '116,140,20', 0.5);
    const blob = (k, dx, dy, col) => {
      g.fillStyle = col;
      g.beginPath();
      for (let i = 0; i <= 14; i++) { const a = ((i % 14) / 14) * TAU, r = (17 + hash2(o.x + (i % 14), o.y, 94) * 11) * k; g.lineTo(o.x + 5 + dx + Math.cos(a) * r, o.y + 8 + dy + Math.sin(a) * r * 0.66); }
      g.fill();
    };
    blob(1.12, 0, 1, 'rgba(42,58,12,0.75)');
    blob(1, 0, 0, '#93bd2c');
    blob(0.72, -1.5, -1.2, '#b7dc46');
    g.fillStyle = 'rgba(244,255,196,0.75)';
    for (let i = 0; i < 4; i++) { const a = hash2(o.y, i, 95) * TAU, d = 9 + hash2(o.x, i, 96) * 9, r = 1.4 + hash2(i, o.x, 97) * 2.2; g.beginPath(); g.ellipse(o.x + 5 + Math.cos(a) * d, o.y + 8 + Math.sin(a) * d * 0.6, r, r * 0.7, 0, 0, TAU); g.fill(); }
  }

  /** A frame of a sheet painted into a chunk, at (x, y) from its corner. */
  _put(g, sh, name, x, y, flip, sc) {
    const i = sh.id(name) * 6, f = sh.f, w = f[i + 2], h = f[i + 3], q = (this.ss / sh.s) * sc;
    if (i < 0) return;
    g.setTransform(flip ? -q : q, 0, 0, q, x * this.ss, y * this.ss);
    g.drawImage(sh.img, f[i], f[i + 1], w, h, -f[i + 4] / 8, -f[i + 5] / 8, w, h);
  }

  /** Grass tufts, flowers, stones: one candidate per 8×8 units, thick along the edge of a path. */
  * _details(g, cx, cy, field, paved) {
    const sh = this.art.sheet(this.decalSheet), pl = this.plaza, D = this.world.decals, rag = this.world.road.rag;
    const l = this.landing && this._sees(this.landing, this.landing.gas, cx * CW, cy * CW) ? this.landing : null;
    const ponds = (this.map.ponds ?? []).filter((p) => this._sees(p, p.r * 1.5, cx * CW, cy * CW));
    const put = (name, x, y, flip, sc) => this._put(g, sh, name, x - cx * CW, y - cy * CW, flip, sc);
    const C = 8, R = 2, n = CW / C, nz = noise();
    for (let j = -R; j < n + R + 1; j++) {
      for (let i = -R; i < n + R; i++) {
        const X = cx * n + i, Y = cy * n + j;
        const x = (X + hash2(X, Y, 40)) * C, y = (Y + hash2(X, Y, 41)) * C;
        if (x < 0 || y < 0 || x > this.map.size || y > this.map.size) continue;
        const lx = Math.round(x - cx * CW) + PAD, ly = Math.round(y - cy * CW) + PAD;
        let v = 0;
        if (field && lx >= 0 && ly >= 0 && lx < M && ly < M) v = field[ly * M + lx] + nz[((ly - PAD) & 255) * NOISE + ((lx - PAD) & 255)] * rag;
        const h = hash2(X, Y, 42), h2 = hash2(X, Y, 43), flip = h2 > 0.5, sc = 0.85 + hash2(X, Y, 44) * 0.4;
        if (pl) { // grass grows where the paving breaks up
          const d = Math.hypot(x - pl.x, y - pl.y);
          if (d < pl.r + 12) { if (d > 84 && h < (d > 98 ? 0.26 : 0.05)) put(D.plaza(h, h2), x, y, flip, sc * 0.85); continue; }
        }
        if (l) { // nothing grows on the pad, and little in the gas
          const d = Math.hypot(x - l.x, y - l.y);
          if (d < 117 || (d > l.clear + 60 && d < l.gas - 60 && hash2(X, Y, 98) < 0.6)) continue;
        }
        if (ponds.length) {
          let q = 9;
          for (const p of ponds) q = Math.min(q, pondDepth(p, x, y));
          if (q < 1.28) { const name = q > 1.03 && D.shore ? D.shore(h, h2) : null; if (name) put(name, x, y, flip, sc); continue; }
        }
        let name = null;
        if (v > 0.55) { if (this.detail && v >= 0.8) name = D.road(h, h2); } // on the road: a few stones, bones and sticks
        else if (v > 0.24) name = paved ? null : D.edge(h, h2); // its fringe
        else if (this.detail || paved) {
          const u = paved && lx >= 0 && ly >= 0 && lx < M && ly < M ? paved[ly * M + lx] : 0;
          if (u > 0.62) name = D.pave(h, h2);
          else if (u > 0.3) name = D.edge(h, h2);
          else if (this.detail) {
            const tall = Math.min(1, Math.max(0, (nz[((y * 0.2) & 255) * NOISE + ((x * 0.2) & 255)] - 0.12) * 2.6));
            const bloom = Math.max(0, nz[((x * 0.16 + 90) & 255) * NOISE + ((y * 0.16) & 255)] - 0.2);
            name = D.open(h, h2, tall, bloom, hash2(X >> 4, Y >> 4, 46));
            if (name?.startsWith('tuft')) { put(name, x, y, flip, sc * (0.9 + tall * 0.18)); continue; }
          }
        }
        if (name) put(name, x, y, flip, name.startsWith('stone') && v > 0.55 ? sc * 0.8 : sc);
      }
      if ((j & 7) === 7) yield;
    }
  }
}

/** Box blur of radius r along the rows; writes the result transposed, so two calls blur both ways. */
function blurRows(src, dst, n, r) {
  const k = 1 / (r * 2 + 1);
  for (let y = 0; y < n; y++) {
    const o = y * n;
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[o + Math.max(0, Math.min(n - 1, x))];
    for (let x = 0; x < n; x++) {
      dst[x * n + y] = s * k;
      s += src[o + Math.min(n - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
}
