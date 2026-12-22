import { MAP_TILES, TILE_SIZE } from '@zd/shared';

const N = MAP_TILES;
const DIRS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
const FAR = 0x3fffffff;
const BUCKETS = 2048; // more than the most one step can cost (a diagonal step through the strongest wall), and a power of two

/**
 * Navigation by flow fields instead of per-zombie A*: one Dijkstra per *goal* (a player or a
 * base) gives every tile a distance-to-goal, and each zombie just reads its neighbours.
 * Cost is O(tiles) per goal and goals are recomputed at a low rate, independent of the number
 * of zombies. Static obstacles are impassable; buildings are passable at a high cost, which
 * makes zombies route around walls when they can and bash through when they cannot.
 *
 * All costs are whole numbers, so the open tiles wait in buckets by distance (Dial's algorithm)
 * rather than in a heap: this is the most expensive thing the server does.
 */
export class FlowField {
  constructor() {
    this.head = new Int32Array(BUCKETS).fill(-1); // newest entry per bucket
    this.next = new Int32Array(N * N * 8); // entry -> the one below it
    this.tile = new Int32Array(N * N * 8);
  }

  /**
   * @param {Uint8Array} blocked  1 = impassable tile
   * @param {Uint16Array} extra   additional traversal cost per tile (buildings)
   * @param {number[]} goalTiles  tile indices that are cost 0
   * @returns {Int32Array} distance field (FAR where there is no way)
   */
  compute(blocked, extra, goalTiles, out = new Int32Array(N * N)) {
    const { head, next, tile } = this, mask = BUCKETS - 1;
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
        const cx = cur % N, cy = (cur - cx) / N;
        const w = cx > 0 && !blocked[cur - 1], o = cx < N - 1 && !blocked[cur + 1], u = cy > 0 && !blocked[cur - N], s = cy < N - 1 && !blocked[cur + N];
        let t, nd;
        if (o) { t = cur + 1; nd = d + 10 + extra[t]; if (nd < out[t]) put(nd, t); }
        if (w) { t = cur - 1; nd = d + 10 + extra[t]; if (nd < out[t]) put(nd, t); }
        if (s) { t = cur + N; nd = d + 10 + extra[t]; if (nd < out[t]) put(nd, t); }
        if (u) { t = cur - N; nd = d + 10 + extra[t]; if (nd < out[t]) put(nd, t); }
        // diagonally only when both sides are open: no corner cutting
        if (s && o) { t = cur + N + 1; if (!blocked[t]) { nd = d + 14 + ((extra[t] * 7 / 5) | 0); if (nd < out[t]) put(nd, t); } }
        if (u && o) { t = cur - N + 1; if (!blocked[t]) { nd = d + 14 + ((extra[t] * 7 / 5) | 0); if (nd < out[t]) put(nd, t); } }
        if (s && w) { t = cur + N - 1; if (!blocked[t]) { nd = d + 14 + ((extra[t] * 7 / 5) | 0); if (nd < out[t]) put(nd, t); } }
        if (u && w) { t = cur - N - 1; if (!blocked[t]) { nd = d + 14 + ((extra[t] * 7 / 5) | 0); if (nd < out[t]) put(nd, t); } }
      }
    }
    return out;
  }

  /** Writes the centre of the best neighbouring tile into `out`; returns false if unreachable. */
  static step(field, blocked, x, y, out) {
    const cx = Math.max(0, Math.min(N - 1, Math.floor(x / TILE_SIZE)));
    const cy = Math.max(0, Math.min(N - 1, Math.floor(y / TILE_SIZE)));
    let best = field[cy * N + cx], bx = -1, by = -1;
    for (let d = 0; d < 8; d++) {
      const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const ni = ny * N + nx;
      if (blocked[ni]) continue;
      if (DIRS[d][0] && DIRS[d][1] && (blocked[cy * N + nx] || blocked[ny * N + cx])) continue;
      if (field[ni] < best) { best = field[ni]; bx = nx; by = ny; }
    }
    if (bx < 0) return false;
    out.x = bx * TILE_SIZE + TILE_SIZE / 2;
    out.y = by * TILE_SIZE + TILE_SIZE / 2;
    return true;
  }
}

/** Static impassable tiles (solid map objects). Tiles whose centre is within r of an obstacle are blocked. */
export function buildBlockedTiles(map, SOLID) {
  const blocked = new Uint8Array(N * N);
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
