import { TILE_SIZE, MAP_TILES, WORLD_SIZE, TERRAIN } from '@zd/shared';

/**
 * THE GROUND
 * Painted once per 8×8-tile chunk into an offscreen canvas, a few milliseconds per frame, and then drawn
 * with one drawImage per chunk. Every random choice is a hash of world coordinates and everything near a
 * border is painted by both neighbours, so chunks join without seams.
 *
 *  grass   seamless texture under big soft patches of lighter, darker and drier green
 *  dirt    the map's dirt tiles become round strokes, blurred and cut out along noise, so roads have ragged,
 *          natural edges; grass hangs over them and throws a little shadow
 *  plaza   weathered paving around the core
 *  details tufts along every edge, flowers, clover, stones, litter under trees, rot around zombie nests
 */

const T = TILE_SIZE;
const CHUNK = 8, CW = CHUNK * T, N = Math.ceil(MAP_TILES / CHUNK);
const ROAD_R = 18; // half-width of a dirt stroke
const PAD = 28; // extra units computed around a chunk (blur reach + ragged edge)
const M = CW + PAD * 2;
const TEX = 512; // world units one repeat of a ground texture covers
const TAU = Math.PI * 2;

/** Deterministic hash of integer coordinates -> [0, 1). */
export function hash2(x, y, salt = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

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

// big soft patches that keep the grass from looking like a repeated texture
const TINTS = [['214,226,92', 0.2], ['24,104,70', 0.2], ['240,214,104', 0.14], ['16,92,54', 0.17], ['150,222,96', 0.2], ['60,140,120', 0.13]];

export class Ground {
  constructor(map, art) {
    this.map = map;
    this.art = art;
    this.chunks = new Map(); // key -> {c, ready, ss, used, job}
    this.frame = 0;
    this.detail = true;
    this.ss = 2;
    this._near = new Map(); // chunk key -> map objects that leave a mark on it
    for (const o of map.objects) {
      if (o.kind === 'hwall' || o.kind === 'crate' || o.kind === 'fence') continue;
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
    this.plaza = z?.radius ? { x: z.x, y: z.y, r: 104 } : null;
  }

  /** Are the textures there? (Until then the ground is a plain green.) */
  get textures() {
    const s = (n) => this.art.sheet(n);
    return s('t_grass').ready && s('t_dirt').ready && s('t_cobble').ready && s('w_decal').ready;
  }

  /** Is everything the camera sees painted? */
  settled(cam) {
    if (!this.textures) return false;
    const [x0, y0, x1, y1] = this._view(cam);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (!this.chunks.get(cy * 64 + cx)?.ready) return false;
    return true;
  }

  _view(cam) {
    const hw = cam.worldViewW / 2, hh = cam.worldViewH / 2, at = (v) => Math.max(0, Math.min(N - 1, Math.floor(v / CW)));
    return [at(cam.x - hw), at(cam.y - hh), at(cam.x + hw), at(cam.y + hh)];
  }

  /** Draw the visible chunks and paint for up to `budget` ms on missing ones (visible first, then around the view). */
  draw(ctx, pen, cam, ss, detail, budget) {
    this.frame++;
    if (ss !== this.ss || detail !== this.detail) { this.chunks.clear(); this.ss = ss; this.detail = detail; }
    const [x0, y0, x1, y1] = this._view(cam), tex = this.textures;
    const visible = (x1 - x0 + 1) * (y1 - y0 + 1);
    this.max = Math.max(ss > 1.5 ? 42 : 64, visible + 14);
    let todo = null;
    pen.world(ctx);
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const k = cy * 64 + cx, c = this.chunks.get(k);
        if (c) c.used = this.frame;
        if (c?.ready) ctx.drawImage(c.c, cx * CW, cy * CW, CW + 0.5, CW + 0.5); // +0.5 hides hairline seams
        else {
          if (tex) this._quarter(ctx, 't_grass', cx, cy, cx * CW, cy * CW, CW + 0.5);
          else { ctx.fillStyle = '#66a83c'; ctx.fillRect(cx * CW, cy * CW, CW + 0.5, CW + 0.5); }
          todo ??= [cx, cy];
        }
      }
    if (!tex) return;
    const t0 = performance.now(), limit = todo ? Math.max(budget, 10) : budget;
    do {
      const next = todo ?? this._around(cam);
      todo = null;
      if (!next) return;
      this._work(next[0], next[1], t0 + limit);
      if (performance.now() - t0 < limit) for (let cy = y0; cy <= y1 && !todo; cy++) for (let cx = x0; cx <= x1 && !todo; cx++) if (!this.chunks.get(cy * 64 + cx)?.ready) todo = [cx, cy];
    } while (performance.now() - t0 < limit);
  }

  /** The nearest unpainted chunk just outside the view, so walking never shows an unfinished one. */
  _around(cam) {
    const [x0, y0, x1, y1] = this._view(cam);
    if ((x1 - x0 + 3) * (y1 - y0 + 3) > this.max) return null;
    let best = null, bd = 1e9;
    for (let cy = Math.max(0, y0 - 1); cy <= Math.min(N - 1, y1 + 1); cy++)
      for (let cx = Math.max(0, x0 - 1); cx <= Math.min(N - 1, x1 + 1); cx++) {
        const c = this.chunks.get(cy * 64 + cx);
        if (c?.ready) { c.used = this.frame; continue; }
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
      if (c.job.next().done) { c.ready = true; c.job = null; }
      if (performance.now() > until) return;
    }
  }

  /** A chunk is a quarter of a texture's repeat (or an exact fraction of it): copy that part. */
  _quarter(g, name, cx, cy, x, y, size) {
    const img = this.art.sheet(name).img, s = (img.width * CW) / TEX;
    g.drawImage(img, (cx & 1) * s, (cy & 1) * s, s, s, x, y, size, size);
  }

  isDirt(x, y) { return x >= 0 && y >= 0 && x < MAP_TILES && y < MAP_TILES && this.map.tiles[y * MAP_TILES + x] === TERRAIN.DIRT; }

  /** Paint one chunk; yields now and then so the frame rate never notices. */
  * _paint(g, cx, cy) {
    const ss = this.ss, ox = cx * CW, oy = cy * CW, near = this._near.get(cy * 64 + cx) ?? [];
    const world = () => g.setTransform(ss, 0, 0, ss, -ox * ss, -oy * ss);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    this._quarter(g, 't_grass', cx, cy, 0, 0, CW * ss);
    world();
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
      if (o.kind === 'tree') this._stain(g, o.x + 2, o.y + 3, 38, 27, '58,64,22', 0.34);
      else if (o.kind === 'rock' || o.kind === 'iron' || o.kind === 'gold') this._stain(g, o.x + 1, o.y + 4, 31, 22, '92,72,40', 0.4);
      else if (o.kind === 'wreck' || o.kind === 'ruin') this._stain(g, o.x + 2, o.y + 4, o.w / 2 + 22, o.h / 2 + 20, '74,58,36', 0.42);
      else if (o.kind === 'house') this._stain(g, o.x, o.y + 6, o.w / 2 + 46, o.h / 2 + 46, '104,82,44', 0.36);
    }

    const field = yield* this._field(cx, cy, near);
    if (field) yield* this._soil(g, cx, cy, field);
    world();
    for (const o of near) if (o.kind === 'nest') this._rot(g, o);
    yield;
    yield* this._details(g, cx, cy, field);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  _stain(g, x, y, rx, ry, col, a) {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.5, `rgba(${col},${a * 0.75})`); gr.addColorStop(1, `rgba(${col},0)`);
    g.save(); g.translate(x, y); g.scale(rx, ry);
    g.fillStyle = gr; g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  /**
   * How much of a road each unit of the chunk (plus a margin) is: { dirt, plaza } as 0..1 fields of M×M,
   * or null when there is no road here.
   */
  * _field(cx, cy, near) {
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
    const pl = this.plaza, onPlaza = pl && Math.abs(pl.x - (ox + M / 2)) < pl.r + M / 2 + 20 && Math.abs(pl.y - (oy + M / 2)) < pl.r + M / 2 + 20;
    if (!dots.length && !onPlaza) return null;
    if (!this._mask) [this._mask, this._mg] = make(M, M, { willReadFrequently: true });
    const g = this._mg;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, M, M);
    g.translate(-ox, -oy);
    g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = ROAD_R * 2;
    g.beginPath();
    for (let i = 0; i < segs.length; i += 4) { g.moveTo(segs[i], segs[i + 1]); g.lineTo(segs[i + 2], segs[i + 3]); }
    g.stroke();
    g.beginPath();
    for (let i = 0; i < dots.length; i += 3) { g.moveTo(dots[i] + dots[i + 2], dots[i + 1]); g.arc(dots[i], dots[i + 1], dots[i + 2], 0, TAU); }
    g.fill();
    const d = g.getImageData(0, 0, M, M).data;
    let f = new Float32Array(M * M), tmp = new Float32Array(M * M);
    for (let i = 0; i < f.length; i++) f[i] = d[i * 4 + 3] / 255;
    yield;
    for (let k = 0; k < 2; k++) { blurRows(f, tmp, M, 5); blurRows(tmp, f, M, 5); yield; } // each pass also transposes
    let plaza = null;
    if (onPlaza) {
      plaza = new Float32Array(M * M);
      for (let y = 0, i = 0; y < M; y++) for (let x = 0; x < M; x++, i++) plaza[i] = 0.5 + (pl.r - Math.hypot(ox + x - pl.x, (oy + y - pl.y) * 1.08)) / 34;
    }
    return { dirt: f, plaza };
  }

  /** Cut the dirt (and paving) out along the ragged edge of the field and shade that edge. */
  * _soil(g, cx, cy, { dirt, plaza }) {
    const ss = this.ss, P = Math.round(CW * ss), nz = noise();
    if (this._sm?.width !== P) { [this._sm, this._smg] = make(P, P); [this._la, this._lag] = make(P, P); }
    const cut = this._smg.createImageData(P, P), shade = this._lag.createImageData(P, P), C = cut.data, S = shade.data;
    const paving = plaza ? this._smg.createImageData(P, P) : null, pv = paving?.data;
    const step = 1 / ss, at = (f, x, y, k) => f[y * M + x] + nz[((y - PAD) & 255) * NOISE + ((x - PAD) & 255)] * k;
    for (let y = 0; y < P; y++) {
      const wy = PAD + (y + 0.5) * step - 0.5, y0 = wy | 0, fy = wy - y0;
      for (let x = 0; x < P; x++) {
        const wx = PAD + (x + 0.5) * step - 0.5, x0 = wx | 0, fx = wx - x0;
        const r = y0 * M + x0, raw = dirt[r];
        const q = (y * P + x) * 4;
        if (raw > 0.02) {
          const a = at(dirt, x0, y0, 0.24), b = at(dirt, x0 + 1, y0, 0.24), c = at(dirt, x0, y0 + 1, 0.24), e = at(dirt, x0 + 1, y0 + 1, 0.24);
          const v = a + (b - a) * fx + (c - a + (a - b - c + e) * fx) * fy;
          const k = v < 0.46 ? 0 : v > 0.54 ? 1 : (v - 0.46) / 0.08;
          if (k > 0) {
            C[q + 3] = k * 255;
            // the grass above and to the left stands over the path and shades it; the far edge catches light
            const up = at(dirt, x0 - 2, y0 - 4, 0.24), dn = at(dirt, x0 + 1, y0 + 4, 0.24);
            let dark = v < 0.72 ? (0.72 - v) * 0.7 : 0;
            if (up < 0.52) dark += Math.min(0.42, (0.52 - up) * 1.5);
            if (dark > 0.01) { S[q] = 74; S[q + 1] = 44; S[q + 2] = 22; S[q + 3] = Math.min(0.62, dark) * k * 255; } else if (dn < 0.56 && v < 0.95) { S[q] = 255; S[q + 1] = 236; S[q + 2] = 190; S[q + 3] = Math.min(0.2, (0.56 - dn) * 0.8) * 255; }
          } else if (v > 0.26) { S[q] = 26; S[q + 1] = 62; S[q + 2] = 22; S[q + 3] = ((v - 0.26) / 0.2) * 0.42 * 255; } // darker grass hugging the path
        }
        if (pv) {
          const p = plaza[r] + nz[((y0 - PAD) & 255) * NOISE + ((x0 - PAD) & 255)] * 0.5;
          if (p > 0.4) {
            const k = p > 0.6 ? 1 : (p - 0.4) / 0.2;
            pv[q + 3] = k * 255;
            if (k < 1) { S[q] = 60; S[q + 1] = 44; S[q + 2] = 30; S[q + 3] = (1 - k) * 110; } else S[q + 3] *= 0.25;
          }
        }
      }
      if ((y & 63) === 63) yield;
    }
    const lay = (mask, tex) => {
      const m = this._smg;
      m.globalCompositeOperation = 'source-over';
      m.putImageData(mask, 0, 0);
      m.globalCompositeOperation = 'source-in';
      this._quarter(m, tex, cx, cy, 0, 0, P);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(this._sm, 0, 0);
    };
    lay(cut, 't_dirt');
    if (paving) lay(paving, 't_cobble');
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

  /** Grass tufts, flowers, stones: one candidate per 8×8 units, thick along the edge of a path. */
  * _details(g, cx, cy, field) {
    const sh = this.art.sheet('w_decal'), ss = this.ss, f = sh.f, img = sh.img, k = ss / sh.s;
    const put = (name, x, y, flip, sc) => {
      const i = sh.id(name) * 6, w = f[i + 2], h = f[i + 3], q = k * sc;
      if (i < 0) return;
      g.setTransform(flip ? -q : q, 0, 0, q, (x - cx * CW) * ss, (y - cy * CW) * ss);
      g.drawImage(img, f[i], f[i + 1], w, h, -f[i + 4] / 8, -f[i + 5] / 8, w, h);
    };
    const C = 8, R = 2, n = CW / C, nz = noise();
    for (let j = -R; j < n + R + 1; j++) {
      for (let i = -R; i < n + R; i++) {
        const X = cx * n + i, Y = cy * n + j;
        const x = (X + hash2(X, Y, 40)) * C, y = (Y + hash2(X, Y, 41)) * C;
        if (x < 0 || y < 0 || x > WORLD_SIZE || y > WORLD_SIZE) continue;
        const lx = Math.round(x - cx * CW) + PAD, ly = Math.round(y - cy * CW) + PAD;
        let v = 0, p = 0;
        if (field && lx >= 0 && ly >= 0 && lx < M && ly < M) {
          const e = nz[((ly - PAD) & 255) * NOISE + ((lx - PAD) & 255)];
          v = field.dirt[ly * M + lx] + e * 0.24;
          if (field.plaza) p = field.plaza[ly * M + lx] + e * 0.5;
        }
        const h = hash2(X, Y, 42), h2 = hash2(X, Y, 43), flip = h2 > 0.5, sc = 0.85 + hash2(X, Y, 44) * 0.4;
        if (p > 0.3) { if (p < 0.55 && h < 0.34) put(`tuft${(h2 * 4) | 0}`, x, y, flip, sc * 0.85); continue; }
        if (v > 0.55) { // on the path: a few stones, bones and sticks
          if (!this.detail || v < 0.8) continue;
          if (h < 0.02) put(`pebble${(h2 * 2) | 0}`, x, y, flip, sc);
          else if (h < 0.028) put(`stone${(h2 * 3) | 0}`, x, y, flip, sc * 0.8);
          else if (h < 0.031) put(h2 < 0.4 ? 'bone0' : 'stick0', x, y, flip, sc);
          continue;
        }
        if (v > 0.24) { if (h < 0.62) put(`tuft${(h2 * 4) | 0}`, x, y + 1, flip, sc); continue; } // the fringe
        if (!this.detail) continue;
        const meadow = hash2(X >> 5, Y >> 5, 45); // some spots are full of flowers, others bare
        if (h < 0.05 + meadow * 0.05) put(`tuft${(h2 * 4) | 0}`, x, y, flip, sc);
        else if (h > 0.997 - meadow * 0.018) put(`flower${(hash2(X >> 4, Y >> 4, 46) * 4) | 0}`, x, y, flip, sc);
        else if (h > 0.972 && h < 0.9745) put(`stone${(h2 * 3) | 0}`, x, y, flip, sc);
        else if (h > 0.968 && h < 0.971) put('clover0', x, y, flip, sc);
        else if (h > 0.9655 && h < 0.967) put(h2 < 0.5 ? 'leaf0' : 'leaf1', x, y, flip, sc);
        else if (h > 0.9648 && h < 0.9655) put(`mush${(h2 * 2) | 0}`, x, y, flip, sc);
        else if (h > 0.9641 && h < 0.9648) put('stick0', x, y, flip, sc);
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
