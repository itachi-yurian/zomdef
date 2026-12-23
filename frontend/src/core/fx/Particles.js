import { INK } from '../art/looks.js';

const TAU = Math.PI * 2;
const PURE = { // what each kind does when nothing else is said: gravity, slowing down, size, seconds, from when on it fades
  spark: { g: 300, drag: 2.4, s: 1, life: 0.45, fade: 0.5, add: true },
  drop: { g: 560, drag: 0.6, s: 2.6, life: 1.2, fade: 0.9 },
  chip: { g: 620, drag: 0.8, s: 1, life: 1.1, fade: 0.75, bounce: 0.42 },
  shell: { g: 560, drag: 0.6, s: 1, life: 1.5, fade: 0.8, bounce: 0.45 },
  puff: { g: 0, drag: 2.2, s: 1, life: 0.7, fade: 1 },
  smoke: { g: 0, drag: 1.6, s: 1, life: 1.3, fade: 0.75 },
  glow: { g: 0, drag: 1.5, s: 6, life: 0.6, fade: 0.3, add: true },
  ember: { g: -26, drag: 1.4, s: 1.5, life: 1.3, fade: 0.55, add: true },
  star: { g: 0, drag: 2.6, s: 7, life: 0.7, fade: 0.55, add: true },
  fire: { g: 0, drag: 2, s: 0.6, life: 1.1, fade: 0.8 },
  ice: { g: 0, drag: 0, s: 1, life: 1.1, fade: 0.78 },
  shard: { g: 560, drag: 0.6, s: 1, life: 0.9, fade: 0.75, bounce: 0.35 },
  bone: { g: 600, drag: 0.7, s: 1, life: 1.6, fade: 0.8, bounce: 0.4 },
  soul: { g: 0, drag: 0.9, s: 1, life: 1.1, fade: 0.45 },
  leaf: { g: 30, drag: 1.2, s: 1, life: 2.2, fade: 0.8 },
  paper: { g: 150, drag: 1.5, s: 3, life: 2, fade: 0.8 },
  icon: { g: 420, drag: 0.8, s: 15, life: 1, fade: 0.8 },
  plus: { g: 0, drag: 1.4, s: 4.6, life: 0.9, fade: 0.7 },
  bubble: { g: 0, drag: 0.8, s: 3, life: 0.9, fade: 0.8 },
  bit: { g: 0, drag: 1.2, s: 1, life: 1.1, fade: 0.6 },
};
/** The little pictures of trails and dances that move, in frames a second (0: their frames are their life). Of the others one is picked. */
const TURNS = { puff: 0, coin: 9, spark: 10, ghost: 5, flame: 11, flake: 4, heart: 4, clover: 5, petal: 5, skull: 5, bat: 11, leaf: 5, star: 6, sun: 4 };

/**
 * Small things that fly: sparks, drops, chips, smoke, stars … Each has a place on the ground (x, y), a height
 * above it (z) and moves on its own; what falls can bounce or splash. They are pooled, and there are never
 * more than `max`: the oldest make room.
 */
export class Particles {
  constructor(max = 380) {
    this.list = [];
    this.pool = [];
    this.max = max;
    this.now = 0;
  }

  /**
   * One particle. `o` may set: z, vx, vy, vz, g(ravity), drag, life, wait (seconds before it shows), s (size), s1 (size at the
   * end), c(olour), a(lpha), fade (share of its life after which it fades), add (glowing), rot, vr, flip, row, an(imation),
   * bounce, land(x, y) when it hits the ground, to (someone it flies to), got() when it arrives, low (drawn under everyone's feet).
   */
  add(kind, x, y, o) {
    const d = PURE[kind], p = this.pool.pop() ?? {};
    p.kind = kind; p.x = x; p.y = y; p.z = o.z ?? 0;
    p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.vz = o.vz ?? 0;
    p.g = o.g ?? d.g; p.drag = o.drag ?? d.drag; p.life = o.life ?? d.life; p.age = -(o.wait ?? 0);
    p.s0 = o.s ?? d.s; p.s1 = o.s1 ?? p.s0; p.c = o.c ?? '#ffffff'; p.a = o.a ?? 1; p.fade = o.fade ?? d.fade;
    p.add = o.add ?? d.add ?? false; p.rot = o.rot ?? 0; p.vr = o.vr ?? 0; p.flip = o.flip ?? false; p.row = o.row ?? 0; p.an = o.an ?? '';
    p.bounce = o.bounce ?? d.bounce ?? 0; p.land = o.land ?? null; p.to = o.to ?? null; p.got = o.got ?? null; p.low = o.low ?? false; p.pop = o.pop ?? 0;
    p.sway = o.sway ?? 0; p.seed = Math.random() * 100;
    this.list.push(p);
    if (this.list.length > this.max) this.pool.push(this.list.shift());
    return p;
  }

  /** 1 while little is going on, down to 0.3 when the air is full: a crowded fight needs less of everything. */
  get room() { const f = this.list.length / this.max; return f < 0.25 ? 1 : Math.max(0.3, 1.25 - f); }

  clear() { for (const p of this.list) this.pool.push(p); this.list.length = 0; }

  update(dt) {
    const l = this.list;
    this.now += dt;
    let n = 0;
    for (let i = 0; i < l.length; i++) {
      const p = l[i];
      p.age += dt;
      if (p.age < 0) { l[n++] = p; continue; }
      if (p.age >= p.life || !this._move(p, dt)) { p.to = p.got = p.land = null; this.pool.push(p); continue; }
      l[n++] = p;
    }
    l.length = n;
  }

  /** Returns false when it is done. */
  _move(p, dt) {
    if (p.to) { // flies to someone, faster and faster
      const dx = p.to.x - p.x, dy = p.to.y - p.y, d = Math.hypot(dx, dy), t = p.age / p.life;
      if (t > 0.3) {
        const v = 160 + 900 * (t - 0.3), k = Math.min(1, dt * 9);
        if (d < Math.max(10, v * dt * 1.2)) { p.got?.(p); return false; }
        p.vx += ((dx / d) * v - p.vx) * k; p.vy += ((dy / d) * v - p.vy) * k;
        p.z += (14 - p.z) * k; p.vz = 0;
        p.x += p.vx * dt; p.y += p.vy * dt;
        return true;
      }
    }
    const k = p.drag ? Math.exp(-p.drag * dt) : 1;
    p.vx *= k; p.vy *= k;
    if (p.g) p.vz -= p.g * dt; else p.vz *= k;
    p.x += (p.vx + (p.sway ? Math.sin(this.now * 3 + p.seed) * p.sway : 0)) * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
    if (p.z < 0 && p.g > 0) {
      p.z = 0;
      if (p.land) { p.land(p.x, p.y, p); p.land = null; if (!p.bounce) return false; }
      if (p.bounce && p.vz < -40) { p.vz *= -p.bounce; p.vx *= 0.6; p.vy *= 0.6; p.vr *= 0.7; } else { p.vz = p.vx = p.vy = p.vr = 0; p.g = 0; }
    }
    return true;
  }

  /** Draw those under everyone's feet (`low`) or those above, glowing ones last. */
  draw(ctx, pen, art, cam, low) {
    const l = this.list;
    let glowing = false;
    for (let i = 0; i < l.length; i++) {
      const p = l[i];
      if (p.low !== low || p.age < 0) continue;
      if (p.add) { glowing = true; continue; }
      if (cam.sees(p.x, p.y - p.z, 60)) this._one(ctx, pen, art, p);
    }
    if (glowing) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < l.length; i++) { const p = l[i]; if (p.low === low && p.add && p.age >= 0 && cam.sees(p.x, p.y - p.z, 60)) this._one(ctx, pen, art, p); }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }

  _one(ctx, pen, art, p) {
    const t = p.age / p.life, x = p.x, y = p.y - p.z, k = pen.k;
    let s = p.s0 + (p.s1 - p.s0) * t, a = t < p.fade ? p.a : (p.a * (1 - t)) / (1 - p.fade);
    if (p.pop && p.age < p.pop) { const u = p.age / p.pop; s *= u < 0.7 ? (u / 0.7) * 1.18 : 1.18 - ((u - 0.7) / 0.3) * 0.18; }
    if (a < 0.02 || s <= 0) return;
    ctx.globalAlpha = a;
    switch (p.kind) {
      case 'spark': { // a hot streak along the way it flies
        const vy = p.vy - p.vz, v = Math.hypot(p.vx, vy) || 1, c = p.vx / v, n = vy / v, sx = (k * Math.min(30, 5 + v * 0.055) * s) / 64, sy = (k * 3.4 * s * (1 - t * 0.5)) / 12;
        ctx.setTransform(c * sx, n * sx, -n * sy, c * sy, pen.ox + k * x, pen.oy + k * y);
        ctx.drawImage(art.streak(p.c), -62, -6);
        break;
      }
      case 'drop': { // stretched along its flight
        const vy = p.vy - p.vz, v = Math.hypot(p.vx, vy), q = Math.min(0.75, v / 420), c = v ? p.vx / v : 1, n = v ? vy / v : 0, sx = (k * s * (1 + q)) / 10, sy = (k * s * (1 - q * 0.45)) / 10;
        ctx.setTransform(c * sx, n * sx, -n * sy, c * sy, pen.ox + k * x, pen.oy + k * y);
        ctx.drawImage(art.blob(p.c), -12, -12);
        break;
      }
      case 'glow': {
        const q = (k * s) / 64;
        ctx.setTransform(q, 0, 0, q, pen.ox + k * x, pen.oy + k * y);
        ctx.drawImage(art.tint('glow', p.c), -64, -64);
        break;
      }
      case 'ember': { // flickers
        const q = (k * s * 2.6 * (0.75 + 0.25 * Math.sin(p.seed + p.age * 23))) / 16;
        ctx.setTransform(q, 0, 0, q, pen.ox + k * x, pen.oy + k * y);
        ctx.drawImage(art.ember(p.c), -16, -16);
        break;
      }
      case 'star': { // twinkles
        const q = (k * s * (0.7 + 0.3 * Math.sin(p.seed + p.age * 16))) / 32, c = Math.cos(p.rot) * q, n = Math.sin(p.rot) * q;
        ctx.setTransform(c, n, -n, c, pen.ox + k * x, pen.oy + k * y);
        ctx.drawImage(art.tint('sparkle', p.c), -32, -32);
        break;
      }
      case 'puff': { const sh = art.sheet('fx_small'); pen.put(ctx, sh, sh.at(p.an || 'dust', p.row, Math.min(8, Math.floor(t * 9))), x, y, p.flip, s); break; }
      case 'smoke': { const sh = art.sheet('fx_smoke'); pen.put(ctx, sh, sh.at(p.an || 'smoke', p.row, Math.min(11, Math.floor(t * 12))), x, y, p.flip, s); break; }
      case 'chip': { const sh = art.sheet('fx_obj'); pen.put(ctx, sh, sh.at(p.an, 0, Math.floor(Math.abs(p.rot))), x, y, p.flip, s); break; }
      case 'shell': { const sh = art.sheet('fx_obj'); pen.spin(ctx, sh, sh.at(p.an, 0, Math.floor(Math.abs(p.rot))), x, y, false, p.seed, 0, 0, s); break; }
      case 'fire': { const sh = art.sheet('fx_small'), q = s * Math.min(1, t * 8) * (t > p.fade ? (1 - t) / (1 - p.fade) : 1); ctx.globalAlpha = p.a; pen.put(ctx, sh, sh.at('fire', 0, Math.floor(this.now * 13 + p.seed) & 7), x, y, p.flip, q); break; }
      case 'ice': { const sh = art.sheet('fx_ice'), q = t < p.fade ? 1 : (1 - t) / (1 - p.fade); ctx.globalAlpha = p.a * Math.min(1, q * 1.6); pen.put(ctx, sh, sh.at('crystal', p.row, 0), x, y, p.flip, s, s * (0.35 + 0.65 * q)); break; }
      case 'shard': case 'bone': case 'leaf': case 'soul': {
        const sh = art.sheet('fx_bits');
        if (p.kind === 'shard') pen.cell(ctx, art.dye.cell(sh, sh.at('shard', p.row, Math.floor(Math.abs(p.rot))), art.flat(p.c)), x, y, p.flip, 0, 0, 0, s);
        else if (p.kind === 'leaf') pen.cell(ctx, art.dye.cell(sh, sh.at('leaf', p.row, Math.floor(Math.abs(p.rot + this.now * 5))), art.flat(p.c)), x, y, p.flip, Math.sin(this.now * 2.2 + p.seed) * 0.6, 0, 0, s);
        else if (p.kind === 'soul') pen.cell(ctx, art.dye.cell(sh, sh.at('soul', 0, Math.floor(this.now * 9 + p.seed)), art.flat(p.c)), x, y, p.flip, 0, 0, 0, s);
        else pen.put(ctx, sh, sh.at('bone', p.row, Math.floor(Math.abs(p.rot))), x, y, p.flip, s);
        break;
      }
      case 'bit': { // a coin, a heart, a paw print … (sheet fx_trail)
        const sh = art.sheet('fx_trail'), v = TURNS[p.an], i = sh.at(p.an, 0, v === undefined ? p.row : v ? Math.floor(p.age * v + p.row) : Math.min(3, Math.floor(t * 4)));
        if (p.rot) pen.spin(ctx, sh, i, x, y, p.flip, p.rot, 0, 0, s); else pen.put(ctx, sh, i, x, y, p.flip, s);
        break;
      }
      case 'paper': { // confetti: flutters
        const w = k * s, c = Math.cos(p.rot + p.seed), h = Math.sin(this.now * 7 + p.seed);
        ctx.setTransform(w * c, w * Math.sin(p.rot + p.seed), -w * 0.62 * h * Math.sin(p.rot + p.seed), w * 0.62 * h * c, pen.ox + k * x, pen.oy + k * y);
        ctx.fillStyle = p.c; ctx.fillRect(-1, -1, 2, 2);
        break;
      }
      case 'icon': pen.world(ctx); art.icon(ctx, p.an, x, y, s); break;
      case 'plus': { // healed or repaired
        pen.world(ctx);
        for (const [o, c] of [[1.3, INK], [0, p.c]]) { ctx.fillStyle = c; ctx.fillRect(x - s - o, y - s * 0.36 - o, s * 2 + o * 2, s * 0.72 + o * 2); ctx.fillRect(x - s * 0.36 - o, y - s - o, s * 0.72 + o * 2, s * 2 + o * 2); }
        break;
      }
      default: { // bubble
        pen.world(ctx);
        ctx.strokeStyle = p.c; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.stroke();
        ctx.globalAlpha = a * 0.35; ctx.fillStyle = p.c; ctx.fill();
        ctx.globalAlpha = a; ctx.fillStyle = '#ffffff'; ctx.fillRect(x - s * 0.5, y - s * 0.5, s * 0.36, s * 0.36);
      }
    }
  }
}
