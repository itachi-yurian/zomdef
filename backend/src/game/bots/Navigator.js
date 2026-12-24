import { MAP_TILES, TILE_SIZE, BUILDINGS, pondTiles } from '@zd/shared';

const N = MAP_TILES, T = TILE_SIZE;
const DIRS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
const clampT = (v) => Math.max(0, Math.min(N - 1, Math.floor(v / T)));

/**
 * Path finding for bots: A* over the map's tiles, one short search per trip. (Zombies share flow
 * fields instead: many of them have the same goal. Every bot goes somewhere else.)
 */
export class Navigator {
  constructor(room) {
    this.room = room;
    const n = N * N;
    this.g = new Float32Array(n);
    this.from = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.done = new Uint32Array(n);
    this.stamp = 0;
    this.hk = new Float32Array(n * 2); // heap: keys and tiles
    this.hv = new Int32Array(n * 2);
    this.hn = 0;
    this.grids = new Map(); // team -> {v, g}
    this.searches = 0;
    this.hot = room.lava ? pondTiles(room.map, 8) : null; // the tiles with lava, and right beside it
  }

  /** Is there lava? */
  burns(x, y) { return !!this.hot && this.hot[clampT(y) * N + clampT(x)] === 1; }

  _push(k, v) {
    let i = this.hn++;
    const { hk, hv } = this;
    while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; }
    hk[i] = k; hv[i] = v;
  }

  _pop() {
    const { hk, hv } = this, top = hv[0], n = --this.hn, k = hk[n], v = hv[n];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && hk[c + 1] < hk[c]) c++;
      if (hk[c] >= k) break;
      hk[i] = hk[c]; hv[i] = hv[c]; i = c;
    }
    hk[i] = k; hv[i] = v;
    return top;
  }

  /** What stands in the way of `team`: 0 free, 1 the map, 2 a building of their own, 3 somebody else's building, 4 lava. */
  grid(team) {
    const B = this.room.buildings;
    let e = this.grids.get(team);
    if (e && e.v === B.version) return e.g;
    if (!e) this.grids.set(team, (e = { v: -1, g: new Uint8Array(N * N) }));
    e.g.set(this.room.zsys.blocked);
    if (this.hot) for (let i = 0; i < this.hot.length; i++) if (this.hot[i] && !e.g[i]) e.g[i] = 4;
    for (const b of B.list.values()) {
      const def = BUILDINGS[b.type];
      if (!def.blocks || (def.gate && b.team === team)) continue; // your own doors open for you
      const k = b.team === team ? 2 : 3;
      for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) e.g[(b.ty + j) * N + b.tx + i] = k;
    }
    e.v = B.version;
    return e.g;
  }

  /**
   * Way from (x0, y0) to (x1, y1) as a list of points, or null if there is none.
   * `reach`: being this close to the goal is enough. `breach`: may lead through enemy buildings (they have to be shot down).
   */
  find(team, x0, y0, x1, y1, opts = {}) {
    // from or to a gap between rocks and trees that no way made of tiles leads to: the last bit in small steps
    const P = this.room.zsys.pockets, out = P.inside(x0, y0) ? P.wayOut(x0, y0)?.path : null, into = P.inside(x1, y1) ? P.wayOut(x1, y1)?.path : null;
    const a = out?.at(-1) ?? [x0, y0], b = into?.at(-1) ?? [x1, y1], way = this._find(team, a[0], a[1], b[0], b[1], opts);
    if (!way) return null;
    if (out) way.unshift(...out);
    if (into && !opts.reach) way.push(...into.slice(0, -1).reverse(), [x1, y1]);
    return way;
  }

  _find(team, x0, y0, x1, y1, { reach = 0, max = 5200, breach = false } = {}) {
    this.searches++;
    const grid = this.grid(team), { g, from, seen, done } = this, open = this.room.zsys.pockets.main;
    const s = ++this.stamp;
    const sx = clampT(x0), sy = clampT(y0);
    let gx = clampT(x1), gy = clampT(y1);
    if (grid[gy * N + gx] === 1 || grid[gy * N + gx] === 2 || !open[gy * N + gx]) { // the spot itself is taken: the free tile closest to it will do
      let bd = Infinity, bx = gx, by = gy;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const tx = gx + dx, ty = gy + dy;
        if (tx < 0 || ty < 0 || tx >= N || ty >= N || grid[ty * N + tx] || !open[ty * N + tx]) continue;
        const d = (tx * T + T / 2 - x1) ** 2 + (ty * T + T / 2 - y1) ** 2 + ((tx - sx) ** 2 + (ty - sy) ** 2) * 2;
        if (d < bd) { bd = d; bx = tx; by = ty; }
      }
      gx = bx; gy = by;
    }
    const start = sy * N + sx, goal = gy * N + gx, r2 = reach * reach;
    const near = (cx, cy) => reach > 0 && (cx * T + T / 2 - x1) ** 2 + (cy * T + T / 2 - y1) ** 2 <= r2;
    const h = (cx, cy) => { const dx = Math.abs(cx - gx), dy = Math.abs(cy - gy); return (10 * (dx + dy) - 6 * Math.min(dx, dy)) * 1.12; };
    this.hn = 0;
    g[start] = 0; from[start] = -1; seen[start] = s;
    this._push(h(sx, sy), start);
    let end = -1;
    for (let n = 0; this.hn && n < max; n++) {
      const cur = this._pop();
      if (done[cur] === s) { n--; continue; }
      done[cur] = s;
      const cx = cur % N, cy = (cur / N) | 0;
      if (cur === goal || near(cx, cy)) { end = cur; break; }
      for (let d = 0; d < 8; d++) {
        const dx = DIRS[d][0], dy = DIRS[d][1], nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const ni = ny * N + nx, k = grid[ni];
        if (done[ni] === s) continue;
        if (k && k !== 4 && !(breach && k === 3)) continue;
        if (dx && dy && (grid[cy * N + nx] || grid[ny * N + cx])) continue; // no corner cutting
        const c = g[cur] + DIRS[d][2] + (k === 4 ? 160 : k ? 90 : 0); // (through lava only if there is no other way, or to get out of it)
        if (seen[ni] === s && c >= g[ni]) continue;
        g[ni] = c; from[ni] = cur; seen[ni] = s;
        this._push(c + h(nx, ny), ni);
      }
    }
    if (end < 0) return null;
    const out = [];
    for (let c = end; c !== start && c >= 0; c = from[c]) out.push([(c % N) * T + T / 2, ((c / N) | 0) * T + T / 2]);
    out.reverse();
    if (!reach && !grid[goal]) out.push([x1, y1]);
    return out;
  }

  /** Can a player walk straight from one point to the other (and without burning their feet)? */
  walkable(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 14);
    for (let i = 1; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; if (this.room.move.circleBlocked(x, y, 11.5) || this.burns(x, y)) return false; }
    return true;
  }
}
