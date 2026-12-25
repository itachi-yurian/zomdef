import { WORLD_SIZE } from '../constants/index.js';
import { SOLID_KINDS } from './mapGenerator.js';

let stamp = 0; // of the newest search in any world (the same colliders can be in several of them)

/**
 * Static collision world backed by a uniform spatial hash.
 * Colliders: circles {id,x,y,r} and axis-aligned rects {id,x,y,w,h} (x,y = centre).
 * Used identically on the server (authority) and the client (prediction).
 */
export class CollisionWorld {
  constructor(size = WORLD_SIZE, cell = 64) {
    this.size = size;
    this.cell = cell;
    this.cells = new Map();
    this.colliders = new Map();
    this.wade = null; // (x, y) -> how fast you are there (see wadeOf)
  }

  static fromMap(map) {
    const w = new CollisionWorld(map.size);
    for (const o of map.objects) if (SOLID_KINDS.has(o.kind)) w.add(o);
    return w;
  }

  /** A second world with the same colliders in it, which goes its own way from here. */
  copy() {
    const w = new CollisionWorld(this.size, this.cell);
    w.colliders = new Map(this.colliders);
    for (const [k, b] of this.cells) w.cells.set(k, b.slice());
    return w;
  }

  _key(cx, cy) { return cx * 4096 + cy; }

  _bounds(c) {
    return c.w !== undefined
      ? [c.x - c.w / 2, c.y - c.h / 2, c.x + c.w / 2, c.y + c.h / 2]
      : [c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r];
  }

  add(c) {
    this.colliders.set(c.id, c);
    const [x0, y0, x1, y1] = this._bounds(c);
    for (let cy = Math.floor(y0 / this.cell); cy <= Math.floor(y1 / this.cell); cy++)
      for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
        const k = this._key(cx, cy);
        let b = this.cells.get(k);
        if (!b) this.cells.set(k, (b = []));
        b.push(c);
      }
  }

  remove(id) {
    const c = this.colliders.get(id);
    if (!c) return;
    this.colliders.delete(id);
    const [x0, y0, x1, y1] = this._bounds(c);
    for (let cy = Math.floor(y0 / this.cell); cy <= Math.floor(y1 / this.cell); cy++)
      for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
        const b = this.cells.get(this._key(cx, cy));
        if (b) {
          const i = b.indexOf(c);
          if (i >= 0) b.splice(i, 1);
        }
      }
  }

  /** Calls fn(collider) once for each collider touching the AABB. */
  query(x0, y0, x1, y1, fn) {
    const mine = (stamp = (stamp + 1) & 0x3fffffff);
    for (let cy = Math.floor(y0 / this.cell); cy <= Math.floor(y1 / this.cell); cy++)
      for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
        const b = this.cells.get(this._key(cx, cy));
        if (!b) continue;
        for (let i = 0; i < b.length; i++) {
          const c = b[i];
          if (c._q === mine) continue;
          c._q = mine;
          fn(c);
        }
      }
  }

  /**
   * Push a circle out of every overlapping collider (a few relaxation passes so it can
   * slide around corners). Mutates and returns `out` {x,y}.
   */
  resolveCircle(x, y, r, out) {
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      this.query(x - r, y - r, x + r, y + r, (c) => {
        if (c.w !== undefined) {
          const hx = c.w / 2, hy = c.h / 2;
          const nx = Math.max(c.x - hx, Math.min(x, c.x + hx));
          const ny = Math.max(c.y - hy, Math.min(y, c.y + hy));
          let dx = x - nx, dy = y - ny;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r * r) return;
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2);
            x = nx + (dx / d) * r;
            y = ny + (dy / d) * r;
          } else {
            // centre is inside the rect: exit through the nearest face
            const l = x - (c.x - hx), rr = c.x + hx - x, t = y - (c.y - hy), b = c.y + hy - y;
            const m = Math.min(l, rr, t, b);
            if (m === l) x = c.x - hx - r;
            else if (m === rr) x = c.x + hx + r;
            else if (m === t) y = c.y - hy - r;
            else y = c.y + hy + r;
          }
          moved = true;
        } else {
          const dx = x - c.x, dy = y - c.y;
          const min = r + c.r;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) return;
          const d = Math.sqrt(d2);
          if (d > 1e-9) {
            x = c.x + (dx / d) * min;
            y = c.y + (dy / d) * min;
          } else x = c.x + min;
          moved = true;
        }
      });
      if (!moved) break;
    }
    x = Math.max(r, Math.min(this.size - r, x));
    y = Math.max(r, Math.min(this.size - r, y));
    out.x = x;
    out.y = y;
    return out;
  }

  /** True if an axis-aligned rectangle (x0,y0,x1,y1) overlaps any collider or leaves the world. */
  rectBlocked(x0, y0, x1, y1) {
    if (x0 < 0 || y0 < 0 || x1 > this.size || y1 > this.size) return true;
    let hit = false;
    this.query(x0, y0, x1, y1, (c) => {
      if (hit) return;
      if (c.w !== undefined) {
        if (c.x - c.w / 2 < x1 && c.x + c.w / 2 > x0 && c.y - c.h / 2 < y1 && c.y + c.h / 2 > y0) hit = true;
      } else {
        const nx = Math.max(x0, Math.min(c.x, x1)), ny = Math.max(y0, Math.min(c.y, y1));
        if ((c.x - nx) ** 2 + (c.y - ny) ** 2 < c.r * c.r) hit = true;
      }
    });
    return hit;
  }

  /** True if a circle at (x,y,r) overlaps any collider (or leaves the world). */
  circleBlocked(x, y, r) {
    if (x < r || y < r || x > this.size - r || y > this.size - r) return true;
    let hit = false;
    this.query(x - r, y - r, x + r, y + r, (c) => {
      if (hit) return;
      if (c.w !== undefined) {
        const nx = Math.max(c.x - c.w / 2, Math.min(x, c.x + c.w / 2));
        const ny = Math.max(c.y - c.h / 2, Math.min(y, c.y + c.h / 2));
        if ((x - nx) ** 2 + (y - ny) ** 2 < r * r) hit = true;
      } else if ((x - c.x) ** 2 + (y - c.y) ** 2 < (r + c.r) ** 2) hit = true;
    });
    return hit;
  }
}
