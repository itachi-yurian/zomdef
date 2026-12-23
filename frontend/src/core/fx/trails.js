import { trailInfo } from '@zd/shared';
import { SEEN_DEPTH } from '../art/looks.js';

const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * TRAILS: what somebody leaves behind when they run (see TRAILS in shared/gameConfig/cosmetics.js). Most are little pictures of the
 * sheet fx_trail, one every few steps; how they move is said by their `way`, and here for those that are different.
 */
const WAYS = {
  fly: () => ({ z: rnd(3, 9), vx: rnd(-8, 8), vz: rnd(15, 27), sway: 9, life: rnd(0.9, 1.3), fade: 0.55, pop: 0.14, s: rnd(0.74, 1) }),
  fall: () => ({ z: rnd(12, 20), vx: rnd(-26, 26), vz: rnd(25, 60), g: 190, bounce: 0.3, life: rnd(0.9, 1.35), fade: 0.7, pop: 0.12, s: rnd(0.7, 0.95) }),
  step: () => ({ low: true, life: 2.8, fade: 0.55, pop: 0.16, s: rnd(0.8, 0.95) }),
};
const OWN = {
  puff: () => ({ vz: rnd(8, 14), sway: 4, life: rnd(0.6, 0.85), fade: 0.4, s: rnd(0.75, 1) }),
  flame: () => ({ z: rnd(0, 4), vz: rnd(12, 24), sway: 5, life: rnd(0.42, 0.68), fade: 0.5, s: rnd(0.75, 1.05), s1: 0.35 }),
  ghost: () => ({ sway: 24, life: rnd(1.1, 1.5), a: 0.86 }),
  bat: () => ({ vz: rnd(26, 40), vx: rnd(-34, 34), sway: 26, life: rnd(1, 1.4) }),
  plane: () => ({ vz: rnd(18, 30), vx: rnd(-40, 40), sway: 16, life: rnd(1.1, 1.5) }),
  bubble: () => ({ sway: 14, life: rnd(1, 1.5), fade: 0.85 }),
  petal: () => ({ g: 34, vz: rnd(8, 26), sway: 26, bounce: 0, life: rnd(1.1, 1.6) }),
  leaf: () => ({ g: 40, vz: rnd(8, 26), sway: 28, bounce: 0, life: rnd(1.1, 1.6) }),
  flake: () => ({ g: 34, vz: rnd(6, 22), sway: 18, bounce: 0, life: rnd(1.1, 1.6) }),
  drop: () => ({ g: 320, vz: rnd(50, 95), bounce: 0, life: 0.8 }),
  spark: () => ({ g: 120, vz: rnd(30, 70), life: rnd(0.5, 0.85), fade: 0.5 }),
};
const SIZE = 1.35; // big enough to be recognised on a phone
const FLAT = new Set(['paw']); // seen from above: they point where you run
const FRESH = 0.85; // seconds until a coloured band is gone
const WIDE = 19; // of all its colours together, at the feet

/** Everybody's trails. `parts` (fx/Particles.js) keeps the little things moving; the coloured bands are kept here. */
export class Trails {
  constructor(parts) {
    this.parts = parts;
    this.on = true;
    this.thin = 1; // how far apart things are, compared to normal: more on weak devices
    this.now = 0;
    this.bands = []; // {pts: [{x, y, nx, ny, t}], colors, of}, oldest point first
  }

  /** `p` (x, y, trail) has got here. `runs`: on their own feet, and there is somebody to see it. */
  follow(p, runs) {
    if (!p._tl && (!runs || p.trail === 'none')) return;
    const t = (p._tl ??= { x: p.x, y: p.y, run: 0, foot: 1, band: null }), dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy);
    t.x = p.x; t.y = p.y;
    if (d > 60) { t.band = null; return; } // (that far in one moment: they were carried off)
    const info = runs && this.on ? trailInfo(p.trail) : null;
    if (!info || info.id === 'none' || d < 0.05) return;
    const ux = dx / d, uy = dy / d;
    if (info.way === 'stream') { this._band(p, t, info, ux, uy); return; }
    const every = info.every * this.thin;
    t.run += d;
    if (t.run < every) return;
    t.run %= every;
    if (Math.random() > this.parts.room) return;
    const an = info.bits[(Math.random() * info.bits.length) | 0], x = p.x - ux * 6, y = p.y - uy * 5 + 1;
    const o = { ...WAYS[info.way](), ...OWN[an]?.(), an, row: (Math.random() * 12) | 0, flip: Math.random() < 0.5 };
    o.s *= SIZE; if (o.s1) o.s1 *= SIZE;
    if (info.way === 'step') {
      t.foot = -t.foot;
      if (FLAT.has(an)) { o.rot = Math.atan2(uy, ux) + Math.PI / 2; o.flip = false; }
      this.parts.add('bit', x - uy * 4.6 * t.foot, y + ux * 4.6 * t.foot * SEEN_DEPTH, o);
      return;
    }
    o.vx -= ux * 14; o.vy = -uy * 10;
    this.parts.add('bit', x + rnd(-3, 3), y + rnd(-1, 2), o);
  }

  _band(p, t, info, ux, uy) {
    if (!t.band) this.bands.push(t.band = { pts: [], colors: info.bands, of: p });
    const q = t.band.pts, last = q[q.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < 6) return;
    q.push({ x: p.x, y: p.y + 1, nx: -uy, ny: ux * SEEN_DEPTH, t: this.now });
  }

  update(dt) {
    this.now += dt;
    const l = this.bands;
    let n = 0;
    for (const b of l) {
      while (b.pts.length && this.now - b.pts[0].t > FRESH) b.pts.shift();
      if (b.pts.length) l[n++] = b; else if (b.of._tl?.band === b) b.of._tl.band = null;
    }
    l.length = n;
  }

  /** The bands, on the ground behind whoever runs: broad at the feet, thinner the older they are. Call pen.world first. */
  draw(ctx, cam) {
    for (const { pts, colors, of } of this.bands) {
      const end = pts[pts.length - 1];
      if (!cam.sees(end.x, end.y, 260)) continue;
      const own = of._tl && Math.hypot(of.x - end.x, of.y - end.y) < 60 && (of.x !== end.x || of.y !== end.y), n = pts.length + (own ? 1 : 0);
      if (n < 2) continue;
      const w = WIDE / colors.length;
      const edge = (i, o) => { // `o` units to the side of the middle, at the point `i`
        const q = pts[i] ?? end, k = Math.sqrt(Math.max(0, 1 - (this.now - (i < pts.length ? q.t : this.now)) / FRESH)), x = i < pts.length ? q.x : of.x, y = i < pts.length ? q.y : of.y + 1;
        return [x + q.nx * o * k, y + q.ny * o * k];
      };
      ctx.globalAlpha = 0.92;
      for (let j = 0; j < colors.length; j++) {
        const a = (j - colors.length / 2) * w - 0.12, b = a + w + 0.24;
        ctx.fillStyle = colors[j];
        ctx.beginPath();
        ctx.moveTo(...edge(0, a));
        for (let i = 1; i < n; i++) ctx.lineTo(...edge(i, a));
        for (let i = n - 1; i >= 0; i--) ctx.lineTo(...edge(i, b));
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
}
