/** Things that stay where they are, sorted by place: finds the ones in a part of the map without going through all of a big one. */
export class ByPlace {
  constructor(cell = 320) {
    this.cell = cell;
    this.cells = new Map();
  }

  /** `v` stands at `at` ({x, y}; it can be `v` itself). */
  add(v, at = v) {
    const k = Math.floor(at.y / this.cell) * 4096 + Math.floor(at.x / this.cell), l = this.cells.get(k);
    if (l) l.push(v); else this.cells.set(k, [v]);
  }

  /** Everything that stands in this rectangle, and some things a little outside of it, added to `out`. */
  within(x0, y0, x1, y1, out = []) {
    const c = this.cell, a = Math.floor(x0 / c), b = Math.floor(x1 / c), d = Math.floor(y1 / c);
    for (let cy = Math.floor(y0 / c); cy <= d; cy++)
      for (let cx = a; cx <= b; cx++) {
        const l = this.cells.get(cy * 4096 + cx);
        if (l) for (let i = 0; i < l.length; i++) out.push(l[i]);
      }
    return out;
  }

  /** Everything within r of (x, y), and some things a little further away. */
  near(x, y, r) { return this.within(x - r, y - r, x + r, y + r); }
}
