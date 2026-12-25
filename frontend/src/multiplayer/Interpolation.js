import { TICK_MS, NET } from '@zd/shared';

const BUFFER = 24;
const SEAT = 30; // nobody sits further than this from the driver

/**
 * You see yourself where you are now but everyone else a moment ago, so at speed your passengers would
 * trail behind the car you drive. Moves `ent`, a passenger, from the car as it `was` to the car as it is `now`.
 */
export function rideAlong(ent, was, now) {
  const dx = ent.x - was.x, dy = ent.y - was.y;
  if (dx * dx + dy * dy > SEAT * SEAT) return false; // sits in somebody else's
  const turn = now.aim - was.aim, c = Math.cos(turn), s = Math.sin(turn);
  ent.x = now.x + dx * c - dy * s;
  ent.y = now.y + dx * s + dy * c;
  return true;
}

/**
 * Snapshot interpolation for remote entities. We render the world slightly in the past
 * (`delayMs`) so there are normally two snapshots to blend between, which hides network
 * jitter. Server time is estimated from the tick counter in each snapshot.
 */
export class Interpolation {
  constructor(delayMs = NET.interpDelayMs) {
    this.delay = delayMs;
    this.buf = []; // {st, rows: Map(id -> row)}
    this.offset = null; // serverTime - localTime
    this.ready = false;
  }

  reset() { this.buf.length = 0; this.offset = null; this.ready = false; }

  push(snap, localNow) {
    const st = snap.t * TICK_MS;
    const target = st - localNow;
    if (this.offset === null || Math.abs(target - this.offset) > 1000) this.offset = target;
    else this.offset += (target - this.offset) * 0.05;
    // Late snapshots are never older than the newest entry, but guard against reordering.
    const last = this.buf[this.buf.length - 1];
    if (last && last.st >= st) return;
    const rows = new Map();
    for (const r of snap.p) rows.set(r[0], r);
    const z = new Map(), pr = new Map(), h = new Map();
    if (snap.z) for (const r of snap.z) z.set(r[0], r);
    if (snap.pr) for (const r of snap.pr) pr.set(r[0], r);
    if (snap.h) for (const r of snap.h) h.set(r[0], r);
    this.buf.push({ st, rows, z, pr, h });
    if (this.buf.length > BUFFER) this.buf.shift();
    this.ready = true;
  }

  get latest() { return this.buf[this.buf.length - 1]?.rows ?? null; }

  /**
   * Generic channel sampling for zombies ('z') and projectiles ('pr').
   * Rows are arrays; xi/yi/ai are the column indexes of x, y and the angle. `out` maps
   * id -> {x,y,aim,row,vx,vy} (v: how fast it goes, per second); entries are reused across frames.
   */
  sampleChannel(localNow, key, out, xi, yi, ai) {
    if (!this.ready) return out;
    const rt = localNow + this.offset - this.delay;
    const buf = this.buf;
    let i = buf.length - 1;
    while (i > 0 && buf[i - 1].st > rt) i--;
    const b = buf[i], a = i > 0 ? buf[i - 1] : b;
    const t = b.st > a.st ? Math.max(0, Math.min(1, (rt - a.st) / (b.st - a.st))) : 0, per = b.st > a.st ? 1000 / (b.st - a.st) : 0;
    for (const [id, rb] of b[key]) {
      const ra = a[key].get(id) ?? rb;
      let e = out.get(id);
      if (!e) out.set(id, (e = { x: 0, y: 0, aim: 0, row: rb, vx: 0, vy: 0 }));
      e.row = rb;
      e.x = ra[xi] + (rb[xi] - ra[xi]) * t;
      e.y = ra[yi] + (rb[yi] - ra[yi]) * t;
      e.vx = (rb[xi] - ra[xi]) * per;
      e.vy = (rb[yi] - ra[yi]) * per;
      let da = rb[ai] - ra[ai];
      if (da > Math.PI) da -= Math.PI * 2; else if (da < -Math.PI) da += Math.PI * 2;
      e.aim = ra[ai] + da * t;
    }
    for (const id of out.keys()) if (!b[key].has(id)) out.delete(id);
    return out;
  }

  /**
   * Fill `out` (Map id -> {x,y,aim,hp,flags}) with the interpolated state at `localNow`.
   * Entities in `out` are reused to avoid per-frame allocations.
   */
  sample(localNow, out) {
    if (!this.ready) return out;
    const rt = localNow + this.offset - this.delay;
    const buf = this.buf;
    let i = buf.length - 1;
    while (i > 0 && buf[i - 1].st > rt) i--;
    // buf[i-1].st <= rt < buf[i].st  (or rt beyond the ends)
    const b = buf[i];
    const a = i > 0 ? buf[i - 1] : b;
    let t = 0;
    if (b.st > a.st) t = Math.max(0, Math.min(1, (rt - a.st) / (b.st - a.st)));
    for (const [id, rb] of b.rows) {
      const ra = a.rows.get(id) ?? rb;
      let e = out.get(id);
      if (!e) out.set(id, (e = { x: 0, y: 0, aim: 0, hp: 0, flags: 0 }));
      e.x = ra[1] + (rb[1] - ra[1]) * t;
      e.y = ra[2] + (rb[2] - ra[2]) * t;
      let da = rb[3] - ra[3];
      if (da > Math.PI) da -= Math.PI * 2;
      else if (da < -Math.PI) da += Math.PI * 2;
      e.aim = ra[3] + da * t;
      e.hp = rb[4];
      e.flags = rb[5];
    }
    for (const id of out.keys()) if (!b.rows.has(id)) out.delete(id);
    return out;
  }
}
