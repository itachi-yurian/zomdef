import { MAP_TILES, TILE_SIZE } from '@zd/shared';

const N = MAP_TILES;
const DIRS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];

/** Tiny binary min-heap keyed by float priority (ints as payload). */
class Heap {
  constructor(cap) { this.k = new Float32Array(cap); this.v = new Int32Array(cap); this.n = 0; }
  push(key, val) {
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= key) break;
      this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p;
    }
    this.k[i] = key; this.v[i] = val;
  }
  pop() {
    const top = this.v[0];
    const key = this.k[--this.n], val = this.v[this.n];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && this.k[c + 1] < this.k[c]) c++;
      if (this.k[c] >= key) break;
      this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
    }
    this.k[i] = key; this.v[i] = val;
    return top;
  }
}

/**
 * Navigation by flow fields instead of per-zombie A*: one Dijkstra per *goal* (a player or a
 * base) gives every tile a distance-to-goal, and each zombie just reads its neighbours.
 * Cost is O(tiles) per goal and goals are recomputed at a low rate, independent of the number
 * of zombies. Static obstacles are impassable; buildings are passable at a high cost, which
 * makes zombies route around walls when they can and bash through when they cannot.
 */
export class FlowField {
  constructor() {
    this.heap = new Heap(N * N * 4);
  }

  /**
   * @param {Uint8Array} blocked  1 = impassable tile
   * @param {Uint16Array} extra   additional traversal cost per tile (buildings)
   * @param {number[]} goalTiles  tile indices that are cost 0
   * @returns {Float32Array} distance field
   */
  compute(blocked, extra, goalTiles, out = new Float32Array(N * N)) {
    out.fill(Infinity);
    const h = this.heap;
    h.n = 0;
    for (const g of goalTiles) { out[g] = 0; h.push(0, g); }
    while (h.n) {
      const cur = h.pop();
      const cd = out[cur];
      const cx = cur % N, cy = (cur / N) | 0;
      for (let d = 0; d < 8; d++) {
        const dx = DIRS[d][0], dy = DIRS[d][1];
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const ni = ny * N + nx;
        if (blocked[ni]) continue;
        if (dx && dy && (blocked[cy * N + nx] || blocked[ny * N + cx])) continue; // no corner cutting
        const nd = cd + DIRS[d][2] + extra[ni] * (DIRS[d][2] / 10);
        if (nd < out[ni]) { out[ni] = nd; h.push(nd, ni); }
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
