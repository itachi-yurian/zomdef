/** Rebuilt-per-tick point hash for fast "who is near (x,y)?" queries (zombies). */
export class SpatialHash {
  constructor(cell = 64) {
    this.cell = cell;
    this.map = new Map();
    this.pool = []; // recycled bucket arrays => no per-tick allocation churn
  }

  clear() {
    for (const b of this.map.values()) { b.length = 0; this.pool.push(b); }
    this.map.clear();
  }

  _k(cx, cy) { return cx * 4096 + cy; }

  insert(e) {
    const k = this._k(Math.floor(e.x / this.cell), Math.floor(e.y / this.cell));
    let b = this.map.get(k);
    if (!b) this.map.set(k, (b = this.pool.pop() ?? []));
    b.push(e);
  }

  /** Calls fn(entity) for every entity whose bucket overlaps the circle (caller does exact test). */
  forEachNear(x, y, r, fn) {
    const c = this.cell;
    for (let cy = Math.floor((y - r) / c); cy <= Math.floor((y + r) / c); cy++)
      for (let cx = Math.floor((x - r) / c); cx <= Math.floor((x + r) / c); cx++) {
        const b = this.map.get(this._k(cx, cy));
        if (b) for (let i = 0; i < b.length; i++) fn(b[i]);
      }
  }
}
