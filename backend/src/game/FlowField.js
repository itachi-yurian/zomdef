import { MAP_TILES, TILE_SIZE } from '@zd/shared';

/** A field covers this many tiles on each side: all of a small map, or as large a piece of a big one. */
export const WINDOW = MAP_TILES;
const W = WINDOW;
const DIRS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
const FAR = 0x3fffffff;
const BUCKETS = 2048; // more than the most one step can cost (a diagonal step through the strongest wall), and a power of two

// Working memory. One field is computed at a time, so all matches on this server share it.
const head = new Int32Array(BUCKETS).fill(-1); // newest entry per bucket
const next = new Int32Array(W * W * 8); // entry -> the one below it
const tile = new Int32Array(W * W * 8);
const pieceBlocked = new Uint8Array(W * W), pieceExtra = new Uint16Array(W * W); // the piece of a big map a field is for

/**
 * Navigation by flow fields instead of per-zombie A*: one Dijkstra per *goal* (a player or a
 * base) gives every tile a distance-to-goal, and each zombie just reads its neighbours.
 * Cost is O(tiles) per goal and goals are recomputed at a low rate, independent of the number
 * of zombies. Static obstacles are impassable; buildings are passable at a high cost, which
 * makes zombies route around walls when they can and bash through when they cannot.
 *
 * All costs are whole numbers, so the open tiles wait in buckets by distance (Dial's algorithm)
 * rather than in a heap: this is the most expensive thing the server does. That is also why a field
 * on a big map covers only the middle, where the waves play, or the same amount of land around
 * somebody who is out there.
 */
export class FlowField {
  /** `n`: tiles on each side of the map. */
  constructor(n = W) {
    this.n = n;
    this.home = (n - W) / 2; // the corner of the middle
  }

  /**
   * @param {Uint8Array} blocked  1 = impassable tile (of the whole map, like `extra`)
   * @param {Uint16Array} extra   additional traversal cost per tile (buildings)
   * @param {number[]} goalTiles  tile indices that are cost 0
   * @param {number} margin       this many tiles around the goals belong to it, too: it moves out of the middle for that
   * @param {object} old          a field that is not needed any more (its memory is used again)
   * @returns {{dist: Int32Array, ox: number, oy: number}} the distances, and the corner of the piece they are for
   */
  field(blocked, extra, goalTiles, margin = 0, old = null) {
    const { n, home } = this;
    if (n === W) return { dist: this.compute(blocked, extra, goalTiles, old?.dist), ox: 0, oy: 0 };
    let x0 = n, y0 = n, x1 = 0, y1 = 0;
    for (const g of goalTiles) { const x = g % n, y = (g - x) / n; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const corner = (a, b) => Math.max(0, Math.min(n - W, Math.max(Math.min(home, a - margin), b + margin + 1 - W)));
    const ox = corner(x0, x1), oy = corner(y0, y1), goals = [];
    for (let y = 0; y < W; y++) {
      const r = (y + oy) * n + ox;
      pieceBlocked.set(blocked.subarray(r, r + W), y * W);
      pieceExtra.set(extra.subarray(r, r + W), y * W);
    }
    for (const g of goalTiles) { const x = (g % n) - ox, y = Math.floor(g / n) - oy; if (x >= 0 && y >= 0 && x < W && y < W) goals.push(y * W + x); }
    return { dist: this.compute(pieceBlocked, pieceExtra, goals, old?.dist), ox, oy };
  }

  /** The distances on a square of W tiles (FAR where there is no way). */
  compute(blocked, extra, goalTiles, out = new Int32Array(W * W)) {
    const mask = BUCKETS - 1;
    out.fill(FAR);
    let used = 0, open = 0;
    const put = (d, t) => { out[t] = d; next[used] = head[d & mask]; tile[used] = t; head[d & mask] = used++; open++; };
    for (const g of goalTiles) put(0, g);
    for (let d = 0; open > 0; d++) {
      const b = d & mask;
      while (head[b] >= 0) {
        const e = head[b];
        head[b] = next[e];
        open--;
        const cur = tile[e];
        if (out[cur] !== d) continue; // reached on a shorter way meanwhile
        const cx = cur % W, cy = (cur - cx) / W;
        const w = cx > 0 && !blocked[cur - 1], o = cx < W - 1 && !blocked[cur + 1], u = cy > 0 && !blocked[cur - W], s = cy < W - 1 && !blocked[cur + W];
        let t, nd;
        if (o) { t = cur + 1; nd = d + 10 + extra[t]; if (nd < out[t]) put(nd, t); }
        if (w) { t = cur - 1; nd = d + 10 + extra[t]; if (nd < out[t]) put(nd, t); }
        if (s) { t = cur + W; nd = d + 10 + extra[t]; if (nd < out[t]) put(nd, t); }
        if (u) { t = cur - W; nd = d + 10 + extra[t]; if (nd < out[t]) put(nd, t); }
        // diagonally only when both sides are open: no corner cutting
        if (s && o) { t = cur + W + 1; if (!blocked[t]) { nd = d + 14 + ((extra[t] * 7 / 5) | 0); if (nd < out[t]) put(nd, t); } }
        if (u && o) { t = cur - W + 1; if (!blocked[t]) { nd = d + 14 + ((extra[t] * 7 / 5) | 0); if (nd < out[t]) put(nd, t); } }
        if (s && w) { t = cur + W - 1; if (!blocked[t]) { nd = d + 14 + ((extra[t] * 7 / 5) | 0); if (nd < out[t]) put(nd, t); } }
        if (u && w) { t = cur - W - 1; if (!blocked[t]) { nd = d + 14 + ((extra[t] * 7 / 5) | 0); if (nd < out[t]) put(nd, t); } }
      }
    }
    return out;
  }

  /** Writes the centre of the best neighbouring tile into `out`; returns false if there is no way, or the field does not reach that far. */
  step({ dist, ox, oy }, blocked, x, y, out) {
    const { n } = this;
    const cx = Math.max(0, Math.min(n - 1, Math.floor(x / TILE_SIZE)));
    const cy = Math.max(0, Math.min(n - 1, Math.floor(y / TILE_SIZE)));
    if (cx < ox || cy < oy || cx >= ox + W || cy >= oy + W) return false;
    let best = dist[(cy - oy) * W + cx - ox], bx = -1, by = -1;
    for (let d = 0; d < 8; d++) {
      const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      if (nx < ox || ny < oy || nx >= ox + W || ny >= oy + W) continue;
      if (blocked[ny * n + nx]) continue;
      if (DIRS[d][0] && DIRS[d][1] && (blocked[cy * n + nx] || blocked[ny * n + cx])) continue;
      const v = dist[(ny - oy) * W + nx - ox];
      if (v < best) { best = v; bx = nx; by = ny; }
    }
    if (bx < 0) return false;
    out.x = bx * TILE_SIZE + TILE_SIZE / 2;
    out.y = by * TILE_SIZE + TILE_SIZE / 2;
    return true;
  }
}

/** Static impassable tiles (solid map objects). Tiles whose centre is within r of an obstacle are blocked. */
export function buildBlockedTiles(map, SOLID) {
  const N = map.n, blocked = new Uint8Array(N * N);
  for (const o of map.objects) {
    if (!SOLID.has(o.kind)) continue;
    const hw = o.w ? o.w / 2 : o.r, hh = o.h ? o.h / 2 : o.r;
    const x0 = Math.max(0, Math.floor((o.x - hw - 6) / TILE_SIZE)), x1 = Math.min(N - 1, Math.floor((o.x + hw + 6) / TILE_SIZE));
    const y0 = Math.max(0, Math.floor((o.y - hh - 6) / TILE_SIZE)), y1 = Math.min(N - 1, Math.floor((o.y + hh + 6) / TILE_SIZE));
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) {
        const cx = tx * TILE_SIZE + TILE_SIZE / 2, cy = ty * TILE_SIZE + TILE_SIZE / 2;
        const nx = Math.max(o.x - hw, Math.min(cx, o.x + hw)), ny = Math.max(o.y - hh, Math.min(cy, o.y + hh));
        const dx = cx - nx, dy = cy - ny;
        // a tile is blocked when its centre lies inside (or very near) the obstacle: keeps 1-tile gaps open
        if (dx * dx + dy * dy < (o.w ? 14 : 12) ** 2) blocked[ty * N + tx] = 1;
      }
  }
  return blocked;
}
