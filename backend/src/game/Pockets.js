import { TILE_SIZE } from '@zd/shared';

const T = TILE_SIZE;
const CELL = 4, HALF = 64, W = HALF * 2 + 1; // the close search: steps of 4, up to 256 to every side
const NEW = -1, SHUT = -2;
const AROUND = 12; // steps the search goes on outside: who arrives at a pocket finds the way in from there
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Marks the biggest connected area of open tiles: a way leads from everywhere in it to everywhere else in it. (In steps, see steps.js.) */
export function* openSteps(blocked) {
  const N = Math.sqrt(blocked.length), id = new Int32Array(N * N), todo = new Int32Array(N * N);
  let best = 0, most = 0, k = 0, open = 0; // (open: how many tiles still wait in `todo`)
  const go = (max) => { // looks around on so many of them at most; returns on how many
    let top = open, n = 0;
    while (top && n < max) {
      const c = todo[--top], x = c % N;
      n++;
      if (x > 0 && !blocked[c - 1] && !id[c - 1]) { id[c - 1] = k; todo[top++] = c - 1; }
      if (x < N - 1 && !blocked[c + 1] && !id[c + 1]) { id[c + 1] = k; todo[top++] = c + 1; }
      if (c >= N && !blocked[c - N] && !id[c - N]) { id[c - N] = k; todo[top++] = c - N; }
      if (c < N * (N - 1) && !blocked[c + N] && !id[c + N]) { id[c + N] = k; todo[top++] = c + N; }
    }
    open = top;
    return n;
  };
  for (let s = 0; s < N * N; s++) {
    if (blocked[s] || id[s]) continue;
    let n = 0;
    todo[open++] = s; id[s] = ++k;
    while (open) { n += go(20000); if (open) yield; }
    if (n > most) { most = n; best = k; }
  }
  yield;
  const main = new Uint8Array(N * N);
  for (let i = 0; i < main.length; i++) if (id[i] === best && best) main[i] = 1;
  return main;
}

/**
 * Between rocks and trees there are gaps a person fits into although the tiles there count as blocked: no way made
 * of tiles leads in or out. For someone standing in such a pocket this looks for the way out in small steps, so
 * zombies still find them (they go to where the pocket opens, and in from there) and bots find back out.
 */
export class Pockets {
  /** `main`: the open area (openSteps). */
  constructor(world, main) {
    this.world = world;
    this.n = Math.sqrt(main.length); // tiles on each side of the map
    this.main = main;
    this.from = new Int16Array(W * W); // cell -> the next one on the way to the middle
    this.out = new Uint8Array(W * W); // how many steps out on open ground a cell is
    this.todo = new Int32Array(W * W);
  }

  tileAt(x, y) { const m = this.n - 1; return Math.max(0, Math.min(m, Math.floor(y / T))) * this.n + Math.max(0, Math.min(m, Math.floor(x / T))); }
  inside(x, y) { return !this.main[this.tileAt(x, y)]; }

  /**
   * The way from (x, y) to the open area: `path`, the walk to the closest open tile, and `doors`, every open tile the
   * pocket leads to. Null if there is none (then only cutting a tree or a rock helps).
   */
  wayOut(x, y) { return this._search(x, y, 11.5) ?? this._search(x, y, 10); }

  _search(x, y, r) {
    const { from, out, todo, world, main } = this, doors = [];
    from.fill(NEW);
    const mid = HALF * W + HALF;
    let head = 0, tail = 0, end = -1;
    todo[tail++] = mid; from[mid] = mid; out[mid] = 0;
    while (head < tail) {
      const c = todo[head++], cx = c % W, cy = (c - cx) / W, px = x + (cx - HALF) * CELL, py = y + (cy - HALF) * CELL, t = this.tileAt(px, py);
      if (main[t]) {
        if (end < 0) end = c;
        if (!out[c] && !doors.includes(t)) doors.push(t);
        if (++out[c] > AROUND) continue;
      }
      for (const [dx, dy] of STEPS) {
        const nx = cx + dx, ny = cy + dy, n = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= W || from[n] !== NEW) continue;
        if (world.circleBlocked(px + dx * CELL, py + dy * CELL, r)) { from[n] = SHUT; continue; }
        from[n] = c; out[n] = out[c]; todo[tail++] = n;
      }
    }
    if (end < 0) return null;
    const path = [];
    for (let c = end; c !== mid; c = from[c]) path.push([x + ((c % W) - HALF) * CELL, y + (Math.floor(c / W) - HALF) * CELL]);
    path.reverse();
    return { path, doors };
  }

  /**
   * Where to go to get at somebody at (x, y). `tiles`: theirs, or where the pocket they stand in opens; `near`: the
   * way in from there (see `step`), if it takes one.
   */
  goals(x, y) {
    const N = this.n, t = this.tileAt(x, y);
    if (this.main[t]) return { tiles: [t], near: null };
    const way = this.wayOut(x, y);
    if (way) return { tiles: way.doors, near: { x, y, from: this.from.slice() } };
    const tx = t % N, ty = (t - tx) / N; // closed on all sides: as near as it gets
    for (let k = 1; k < 9; k++) {
      const out = [];
      for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== k || tx + dx < 0 || ty + dy < 0 || tx + dx >= N || ty + dy >= N) continue;
        if (this.main[(ty + dy) * N + tx + dx]) out.push((ty + dy) * N + tx + dx);
      }
      if (out.length) return { tiles: out, near: null };
    }
    return { tiles: [t], near: null };
  }

  /** The next bit of the way in for somebody at (x, y): writes the point to walk to into `to`; false if they are not there yet. */
  step(near, x, y, to) {
    const cx = Math.round((x - near.x) / CELL) + HALF, cy = Math.round((y - near.y) / CELL) + HALF;
    let c = -1, bd = Infinity;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { // (who slides along a rock is between the cells)
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= W || near.from[ny * W + nx] < 0) continue;
      const d = (near.x + (nx - HALF) * CELL - x) ** 2 + (near.y + (ny - HALF) * CELL - y) ** 2;
      if (d < bd) { bd = d; c = ny * W + nx; }
    }
    if (c < 0) return false;
    for (let i = 0; i < 3; i++) c = near.from[c];
    to.x = near.x + ((c % W) - HALF) * CELL; to.y = near.y + (Math.floor(c / W) - HALF) * CELL;
    return true;
  }
}
