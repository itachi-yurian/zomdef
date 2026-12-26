import { flatInk } from './art/dye.js';
import { FLASH, INK, LIFT, SEEN_DEPTH, TURRET_BARREL, TURRET_PIVOT, bodyPoint, muzzleAt } from './art/looks.js';
import { RIDER } from './art/people.js';
import { Particles } from './fx/Particles.js';
import { Trails } from './fx/trails.js';

const TAU = Math.PI * 2;
const NUM_FONT = '"Lilita One", "Trebuchet MS", system-ui, sans-serif';
const rnd = (a, b) => a + Math.random() * (b - a);
const out = (t, p = 2) => 1 - (1 - t) ** p; // fast at first, slow at the end
/** Random numbers that stay the same for a moment: for shapes that crackle. */
const NOISE = Float32Array.from({ length: 512 }, () => Math.random() * 2 - 1);
const jitter = (i) => NOISE[i & 511];

const FIRE = ['#ffe27a', '#ffb02e', '#ff7a1a'];
const CONFETTI = ['#ff5a5f', '#ffd34d', '#7bd957', '#4fc3ff', '#c77dff', '#ff9a3c'];
/** What flies off a thing that is hit: sprite of the chips, colour of its dust. */
const STUFF = { wood: ['wood', 'dust'], stone: ['stone', 'dust'], metal: ['metal', 'smoke'], dirt: ['dirt', 'dust'] };

/**
 * Short-lived visual effects. Two things make them up: `list`, drawn shapes that live for a moment (a ring, a
 * fireball, lightning, a number …) and `parts`, the many small things that fly (see fx/Particles.js).
 * The methods below `add` put them together into what you see: an explosion, a splash of goo, a pillar of light.
 * `q` says how much decoration the device can take; on Low (or with effects switched off) only signals remain.
 */
export class Effects {
  constructor() {
    this.list = [];
    this.pool = [];
    this.parts = new Particles();
    this.trails = new Trails(this.parts); // what people leave behind when they run
    this.tracks = []; // tyre marks: {x0, y0, x1, y1, t0}
    this.low = false;
    this.q = 1;
    this.now = 0;
    this.onSplat = null; // (x, y, colour, size, angle): a drop of goo has landed
    this.soil = 'dust'; // what is thrown up from the ground: dust, or snow
    this.nature = 'w_nature'; // the sheet with this world's rocks
  }

  /** How much decoration: 'low' none, 'medium' (phones) about half, 'high' all of it. */
  setQuality(level, on = true) {
    this.low = level === 'low' || !on;
    this.q = this.low ? 0 : level === 'medium' ? 0.6 : 1;
    this.parts.max = this.low ? 60 : level === 'medium' ? 200 : 380;
    this.trails.on = on;
    this.trails.thin = this.low ? 2.2 : level === 'medium' ? 1.4 : 1;
  }

  /** `k` things on a strong device, fewer on a weaker one, and fewer the more is flying about already. */
  _n(k) { const v = k * this.q * this.parts.room, n = Math.floor(v); return n + (Math.random() < v - n ? 1 : 0); }

  add(kind, x, y, ttl, data = null) {
    const K = KINDS[kind];
    if (this.low && K.decor && !data?.keep) return null;
    const e = this.pool.pop() ?? {};
    e.kind = kind; e.x = x; e.y = y; e.age = 0; e.ttl = ttl; e.data = data; e.layer = data?.down ? 0 : K.layer; e.seed = (Math.random() * 512) | 0;
    this.list.push(e);
    if (this.list.length > 260) this.pool.push(this.list.shift());
    return e;
  }

  update(dt) {
    const l = this.list;
    this.now += dt;
    let n = 0;
    for (let i = 0; i < l.length; i++) { const e = l[i]; e.age += dt; if (e.age < e.ttl) l[n++] = e; else { e.data = null; this.pool.push(e); } }
    l.length = n;
    this.parts.update(dt);
    this.trails.update(dt);
    while (this.tracks.length && this.now - this.tracks[0].t0 > 7) this.tracks.shift();
  }

  // ---- recipes ------------------------------------------------------------------------------------------------
  /** Glowing streaks, all around or in a fan around the angle `a`. */
  sparks(x, y, n, color, { z = LIFT, v = 200, a, fan = 0.7, up = 90, s = 1, life = 0.45 } = {}) {
    for (let i = this._n(n); i > 0; i--) {
      const d = a === undefined ? rnd(0, TAU) : a + rnd(-fan, fan), w = v * rnd(0.35, 1);
      this.parts.add('spark', x, y, { z, vx: Math.cos(d) * w, vy: Math.sin(d) * w * SEEN_DEPTH, vz: rnd(0.1, 1) * up, c: typeof color === 'string' ? color : color[i % color.length], s: s * rnd(0.7, 1.15), life: life * rnd(0.6, 1.2) });
    }
  }

  /** Thick drops thrown towards the angle `a` (or everywhere); they splash where they land. */
  drops(x, y, n, color, { z = LIFT, v = 130, a, fan = 0.75, up = 150, s = 2.4 } = {}) {
    for (let i = this._n(n); i > 0; i--) {
      const d = a === undefined ? rnd(0, TAU) : a + rnd(-fan, fan) * rnd(0.3, 1), w = v * rnd(0.3, 1.1), r = s * rnd(0.55, 1.25);
      this.parts.add('drop', x, y, { z: z + rnd(-3, 5), vx: Math.cos(d) * w, vy: Math.sin(d) * w * SEEN_DEPTH, vz: rnd(0.25, 1) * up, c: color, s: r, land: r > s * 0.7 && this.onSplat ? (px, py) => this.onSplat(px, py, color, r * 3.4, d) : null });
    }
  }

  /** Splinters of wood, stone, metal or earth. */
  chips(x, y, mat, n, { z = 8, v = 110, a, fan = 0.8, up = 190, s = 1 } = {}) {
    for (let i = this._n(n); i > 0; i--) {
      const d = a === undefined ? rnd(0, TAU) : a + rnd(-fan, fan), w = v * rnd(0.3, 1.1);
      this.parts.add('chip', x, y, { an: `${mat}${i & 1}`, z, vx: Math.cos(d) * w, vy: Math.sin(d) * w * SEEN_DEPTH, vz: rnd(0.45, 1) * up, rot: rnd(0, 16), vr: rnd(9, 20), flip: Math.random() < 0.5, s: s * rnd(0.65, 1.25), life: rnd(0.8, 1.4) });
    }
  }

  /** One small cloud (`kind`: dust, smoke or snow). */
  puff(x, y, { kind = this.soil, s = 0.5, z = LIFT, vx = 0, vy = 0, vz = 12, life = 0.55, a = 1, wait = 0, low = false } = {}) {
    if (!this.low) this.parts.add('puff', x, y, { an: kind, row: Math.random() < 0.5 ? 0 : 1, z, vx, vy, vz, s, life, a, wait, low, flip: Math.random() < 0.5 });
  }

  /** A shining star here and there, rising. */
  stars(x, y, n, color, { r = 18, up = 60, s = 8, life = 0.9, z = 4 } = {}) {
    for (let i = this._n(n); i > 0; i--) { const d = rnd(0, TAU), w = r * Math.sqrt(Math.random()); this.parts.add('star', x + Math.cos(d) * w, y + Math.sin(d) * w * SEEN_DEPTH, { z: z + rnd(0, 14), vx: Math.cos(d) * 14, vz: up * rnd(0.5, 1.2), c: color, s: s * rnd(0.6, 1.2), life: life * rnd(0.6, 1.1), wait: rnd(0, 0.25), rot: rnd(0, 1), g: 0 }); }
  }

  /** Clouds of dust rolling outwards from (x, y). */
  dust(x, y, r, { kind = this.soil, ttl = 0.8, down = true, from = 0.45, a = 0.94, k = 1, lift = 0 } = {}) { this.add('dust', x, y, ttl, { r, kind, seed: x + y, down, from, a, k, lift }); }

  /** A pillar of light from the ground: something good happened here. */
  pillar(x, y, color, { h = 120, w = 40, ttl = 0.9, stars = 8, rays = 0, ring = 46 } = {}) {
    this.add('beam', x, y, ttl, { color, h, w });
    if (ring) this.add('ring', x, y, ttl * 0.75, { color, r: ring, flat: true });
    if (rays) this.add('rays', x, y - 14, ttl * 1.3, { color, r: rays });
    this.stars(x, y, stars, color, { r: w * 0.55, up: 80 });
  }

  /** Goo bursting out of something: a splash, drops flying (along `a` if it was shot), and now and then a bone. */
  gore(x, y, color, { a, size = 1, power = 1, bones = 0, z = LIFT } = {}) {
    this.add('goo', x, y, 0.4, { color, size, row: Math.random() < 0.5 ? 0 : 1, flip: Math.random() < 0.5, lift: z, keep: true });
    this.drops(x, y, 9 * power, color, { z, a, fan: 0.9, v: 150 * Math.sqrt(size), up: 170, s: 2.2 + size * 0.8 });
    this.drops(x, y, 4 * power, color, { z, v: 90, up: 210, s: 2 + size * 0.6 });
    for (let i = this._n(bones); i > 0; i--) { const d = (a ?? rnd(0, TAU)) + rnd(-1, 1), v = rnd(40, 130); this.parts.add('bone', x, y, { row: i & 1, z, vx: Math.cos(d) * v, vy: Math.sin(d) * v * SEEN_DEPTH, vz: rnd(130, 230), rot: rnd(0, 8), vr: rnd(8, 18), s: rnd(0.8, 1.1) * Math.min(1.7, 0.7 + size * 0.35) }); }
  }

  /**
   * An explosion that reaches `r`. `style`: fire (grenades, rockets), mine (throws up earth), big (a bomb: a chain of them).
   */
  explosion(x, y, r, style = 'fire') {
    const big = r > 130, k = r / 80;
    this.add('boom', x, y, big ? 1.8 : 0.85, { r, row: Math.random() < 0.5 ? 0 : 1, flip: Math.random() < 0.5 });
    this.add('wave', x, y, big ? 0.7 : 0.42, { r: r * 1.35, color: '#fff1c4' });
    this.add('lamp', x, y, big ? 1.2 : 0.55, { r: r * 2.3, color: '#ff9a3a', a: 0.85 });
    this.add('pow', x, y - 8, 0.13, { r: r * 1.05, color: '#ffcf4a', n: 11 });
    if (this.low) return;
    this.dust(x, y, r * 1.15, { ttl: 1, from: 0.5 });
    this.sparks(x, y, 16 * Math.min(2, k), FIRE, { v: r * 6.5, up: 260, s: 1.35, life: 0.7 });
    this.chips(x, y, 'dirt', style === 'mine' ? 18 : 9, { v: r * 2.2, up: style === 'mine' ? 380 : 260, s: 1.25 });
    for (let i = this._n(big ? 14 : 5); i > 0; i--) { const d = rnd(0, TAU), q = r * rnd(0.15, 0.7); this.smoke(x + Math.cos(d) * q, y + Math.sin(d) * q * SEEN_DEPTH, { s: rnd(0.45, 0.85) * Math.min(1.8, 0.55 + k * 0.45), wait: rnd(0.18, big ? 1.1 : 0.4), vz: rnd(36, 66), vx: rnd(-10, 14), life: big ? rnd(1.1, 1.9) : rnd(0.8, 1.25), z: rnd(8, 24), a: big ? 0.92 : 0.8 }); }
    for (let i = this._n(big ? 10 : 4); i > 0; i--) { const d = rnd(0, TAU), q = r * rnd(0.15, 0.62); this.parts.add('fire', x + Math.cos(d) * q, y + Math.sin(d) * q * SEEN_DEPTH, { s: rnd(0.4, 0.75), life: rnd(0.8, big ? 3.2 : 1.9), wait: rnd(0.1, 0.35), low: true, flip: i & 1 }); }
    this.embers(x, y, 9 * k, r * 0.6);
    this.add('coals', x, y, 2.6, { r: r * 0.62, color: '#ff6a1a' });
  }

  /** A round of dark smoke that swells and drifts away. */
  smoke(x, y, { s = 0.7, z = 8, vx = 6, vy = 0, vz = 30, life = 1.5, wait = 0, a = 0.92, an = 'smoke' } = {}) {
    if (!this.low) this.parts.add('smoke', x, y, { an, row: Math.random() < 0.5 ? 0 : 1, z, vx, vy, vz, s: s * 0.8, s1: s * 1.12, life, wait, a, flip: Math.random() < 0.5 });
  }

  /** Glowing specks that float up. */
  embers(x, y, n, r, { color = '#ff8a2a', life = 1.4, up = 46, z = 6, wait = 0.5 } = {}) {
    for (let i = this._n(n); i > 0; i--) { const d = rnd(0, TAU), w = r * Math.sqrt(Math.random()); this.parts.add('ember', x + Math.cos(d) * w, y + Math.sin(d) * w * SEEN_DEPTH, { z: z + rnd(0, 12), vz: up * rnd(0.4, 1.2), vx: rnd(-14, 18), sway: rnd(4, 16), c: color, s: rnd(0.9, 2), life: life * rnd(0.6, 1.2), wait: rnd(0, wait) }); }
  }

  /** Something full of goo blows up: a big splash, drops all around, mist and puddles. */
  splash(x, y, r, color, { mist = 'smoke' } = {}) {
    this.add('splash', x, y, 0.75, { r, color, row: 0, flip: Math.random() < 0.5, keep: true });
    this.add('wave', x, y, 0.42, { r: r * 1.25, color });
    this.add('lamp', x, y, 0.5, { r: r * 1.9, color, a: 0.6 });
    this.add('pow', x, y - 10, 0.12, { r: r * 0.95, color, n: 10 });
    if (this.low) return;
    this.drops(x, y, 26, color, { v: r * 3.6, up: 330, s: 4 });
    for (let i = this._n(5); i > 0; i--) this.puff(x + rnd(-1, 1) * r * 0.5, y + rnd(-1, 1) * r * 0.35, { kind: mist, s: rnd(0.8, 1.4), wait: rnd(0.15, 0.4), life: rnd(0.8, 1.3), vz: 26, a: 0.7 });
    this.sparks(x, y, 8, color, { v: r * 4, up: 200, s: 1.2 });
  }

  /** Ice: crystals shoot up out of the ground in a ring and melt, with mist and glitter. */
  ice(x, y, r) {
    this.add('ring', x, y, 0.65, { color: '#9fe6ff', r });
    if (this.low) return;
    this.add('frost', x, y, 2.4, { r: r * 0.92, row: (Math.random() * 2) | 0 });
    this.add('lamp', x, y, 0.6, { r: r * 1.3, color: '#6fd2ff', a: 0.5 });
    const n = this._n(11);
    for (let i = 0; i < n; i++) { const d = (i / n) * TAU + rnd(-0.2, 0.2), w = r * rnd(0.5, 0.92); this.parts.add('ice', x + Math.cos(d) * w, y + Math.sin(d) * w, { row: (Math.random() * 4) | 0, s: rnd(0.65, 1.1), life: rnd(0.8, 1.3), wait: (w / r) * 0.22, pop: 0.16, flip: i & 1, low: true }); }
    this.dust(x, y, r * 0.95, { kind: 'snow', ttl: 0.75, from: 0.4, a: 0.5, k: 0.75 });
    this.stars(x, y, 9, '#dff7ff', { r: r * 0.8, up: 34, s: 6, life: 1 });
  }

  /** A bolt of lightning from one point to another (heights `z`, `z2` above the ground). */
  bolt(x, y, x2, y2, { z = 14, z2 = 14, color = '#7be8ff', w = 1, ttl = 0.24, arms = 2, keep = false } = {}) {
    this.add('bolt', x, y - z, ttl, { x2, y2: y2 - z2, color, w, arms, keep });
    this.sparks(x2, y2, 5 * w, ['#ffffff', color], { z: z2, v: 170, up: 120 });
  }

  /** Lightning from the sky strikes here. */
  strike(x, y, { color = '#7be8ff', w = 1.5 } = {}) {
    this.add('bolt', x + rnd(-60, 60), y - 460, 0.3, { x2: x, y2: y, color, w, arms: 4, keep: true });
    this.add('lamp', x, y, 0.4, { r: 130 * w, color, a: 0.9 });
    this.add('wave', x, y, 0.35, { r: 46 * w, color });
    this.sparks(x, y, 9, ['#ffffff', color], { z: 2, v: 230, up: 190, s: 1.2 });
    this.add('coals', x, y, 1.6, { r: 20 * w, color });
  }

  /** A bullet, bolt or blow hits something: `mat` is what it is made of, `a` the way it was going. */
  impact(mat, x, y, a) {
    if (this.low) return;
    const back = a === undefined ? undefined : a + Math.PI, [chip, cloud] = STUFF[mat] ?? STUFF.dirt;
    this.add('hit', x, y, 0.18, { size: mat === 'metal' ? 0.72 : 0.5, color: mat === 'metal' ? '#ffd98a' : '#fff3d0' });
    if (mat === 'metal' || mat === 'stone') this.sparks(x, y, mat === 'metal' ? 7 : 3, FIRE, { a: back, fan: 0.9, v: 230, up: 90 });
    this.chips(x, y, chip, mat === 'metal' ? 1.4 : 2.6, { z: LIFT, a: back, fan: 0.9, v: 90, up: 150, s: 0.72 });
    if (mat !== 'metal') this.puff(x, y, { kind: cloud, s: 0.4, vz: 14, life: 0.45, vx: back === undefined ? 0 : Math.cos(back) * 26, vy: back === undefined ? 0 : Math.sin(back) * 20 });
  }

  /** Confetti raining down. */
  confetti(x, y, n, { r = 60, up = 240 } = {}) {
    for (let i = this._n(n); i > 0; i--) { const d = rnd(0, TAU), v = rnd(20, r * 2); this.parts.add('paper', x, y, { z: 20, vx: Math.cos(d) * v, vy: Math.sin(d) * v * 0.6, vz: up * rnd(0.5, 1.1), c: CONFETTI[i % 6], s: rnd(2.2, 3.6), rot: rnd(0, 6), vr: rnd(-4, 4), life: rnd(1.4, 2.4) }); }
  }

  /** What lived in something, rising from it and gone. */
  wisps(x, y, n, color, { r = 14, up = 50 } = {}) {
    for (let i = this._n(n); i > 0; i--) { const d = rnd(0, TAU), w = r * Math.sqrt(Math.random()); this.parts.add('soul', x + Math.cos(d) * w, y + Math.sin(d) * w * SEEN_DEPTH, { c: color, z: rnd(4, 16), vz: up * rnd(0.7, 1.3), sway: rnd(8, 22), s: rnd(0.7, 1.15), life: rnd(0.8, 1.4), wait: rnd(0, 0.25), a: 0.85, flip: i & 1 }); }
  }

  /** Fireworks: a spark climbs up from the ground and bursts into a ball of stars at the height `z`. */
  firework(x, y, color, { z = 140, v = 160 } = {}) {
    if (this.low) return;
    const up = 0.42, n = Math.max(12, this._n(30));
    this.parts.add('ember', x, y, { c: '#fff0c0', vz: z / up, g: 0, drag: 0, life: up, s: 2, fade: 1 });
    this.parts.add('glow', x, y, { z, c: color, s: 26, s1: 74, life: 0.34, wait: up, a: 0.9 });
    for (let i = 0; i < n; i++) { const d = (i / n) * TAU + rnd(-0.06, 0.06), w = v * (i % 3 ? rnd(0.86, 1) : rnd(0.3, 0.6)); this.parts.add('spark', x, y, { z, vx: Math.cos(d) * w, vz: Math.sin(d) * w, g: 90, drag: 1.7, c: i % 3 ? color : '#fff6d8', s: 1.15, life: rnd(0.8, 1.25), wait: up }); }
    for (let i = this._n(7); i > 0; i--) this.parts.add('star', x + rnd(-1, 1) * v * 0.45, y, { z: z + rnd(-1, 1) * v * 0.4, vz: -22, c: '#fff6d8', s: rnd(6, 11), life: rnd(0.5, 0.9), wait: up + rnd(0.2, 0.6) });
  }

  /** Little lights that fly to someone (what a kill is worth). */
  motes(x, y, n, to, color, got = null) {
    for (let i = this._n(n); i > 0; i--) { const d = rnd(0, TAU), v = rnd(40, 110); this.parts.add('star', x, y, { z: LIFT, vx: Math.cos(d) * v, vy: Math.sin(d) * v, vz: rnd(20, 70), c: color, s: rnd(5, 8), life: rnd(0.75, 1.1), to, got: i === 1 ? got : null, fade: 1 }); }
  }

  /** A tyre mark. */
  track(x0, y0, x1, y1) { if (this.low) return; this.tracks.push({ x0, y0, x1, y1, t0: this.now }); if (this.tracks.length > 260) this.tracks.shift(); }

  // ---- drawing ---------------------------------------------------------------------------------------------------
  /** What lies on the ground: drawn before anything that stands there. */
  ground(ctx, pen, art, cam) {
    pen.world(ctx);
    if (this.tracks.length) this._tracks(ctx, cam);
    this.trails.draw(ctx, cam);
    this._layer(0, ctx, pen, art, cam, 300);
    this.parts.draw(ctx, pen, art, cam, true);
    pen.world(ctx);
  }

  /** Everything else, on top of the world; `cam` is used for culling and constant-size text. */
  draw(ctx, pen, art, cam) {
    this._layer(1, ctx, pen, art, cam, 220);
    this.parts.draw(ctx, pen, art, cam, false);
    this._layer(2, ctx, pen, art, cam, 480); // light on top of it
    pen.world(ctx);
    this._signs(ctx, art, cam);
  }

  _layer(n, ctx, pen, art, cam, reach) {
    for (const e of this.list) {
      if (e.layer !== n || !cam.sees(e.x, e.y, reach)) continue;
      pen.world(ctx);
      ctx.globalAlpha = 1;
      KINDS[e.kind].draw(this, ctx, pen, art, e, e.age / e.ttl, e.data, cam);
    }
    ctx.globalAlpha = 1;
  }

  _tracks(ctx, cam) {
    ctx.strokeStyle = '#2a1d12'; ctx.lineWidth = 4.5; ctx.lineCap = 'butt';
    for (let band = 0; band < 4; band++) { // older ones are paler: four shades are enough
      ctx.beginPath();
      for (const t of this.tracks) { if (Math.min(3, Math.floor((this.now - t.t0) / 1.75)) !== band || !cam.sees(t.x0, t.y0, 30)) continue; ctx.moveTo(t.x0, t.y0); ctx.lineTo(t.x1, t.y1); }
      ctx.globalAlpha = 0.3 - band * 0.07;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** Floating numbers and hit markers: constant size on the screen, on top of everything. */
  _signs(ctx, art, cam) {
    let font = ''; // setting ctx.font is slow (Safari parses it each time): only when it changes
    for (const e of this.list) {
      if (e.layer !== 3 || !cam.sees(e.x, e.y, 200)) continue;
      const t = e.age / e.ttl, d = e.data;
      if (e.kind === 'hitmark') { // crosshair tick where your hit landed: white, gold for a crit, red for a kill
        const k = 1 / cam.scale, pop = t < 0.3 ? 1.35 - t : 1.05, y0 = e.y - LIFT;
        const g = (d.big ? 6 : 4.5) * k * pop, l = (d.big ? 10 : 7.5) * k * pop;
        ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + (i * Math.PI) / 2, c = Math.cos(a), sn = Math.sin(a);
          ctx.moveTo(e.x + c * g, y0 + sn * g); ctx.lineTo(e.x + c * (g + l), y0 + sn * (g + l));
        }
        ctx.strokeStyle = INK; ctx.lineWidth = 5 * k; ctx.stroke();
        ctx.strokeStyle = d.color ?? '#ffffff'; ctx.lineWidth = 2.6 * k; ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      // damage / gain numbers, with a drawn icon for resources
      const fs = (d.size ?? 14) / cam.scale, f = `${Math.round(fs * 2) / 2}px ${NUM_FONT}`;
      if (f !== font) { ctx.font = f; font = f; }
      ctx.globalAlpha = 1 - t * t;
      ctx.lineWidth = 3.6 / cam.scale; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
      const big = d.pop ?? 0.15; // how far past full size it pops
      const pop = t < 0.12 ? 0.6 + (t / 0.12) * (0.4 + big) : t < 0.22 ? 1 + big - ((t - 0.12) / 0.1) * big : 1; // pops in, then floats up
      const y = e.y - 24 - (1 - (1 - t) ** 2) * (d.rise ?? 26);
      const nx = e.x + (d.dx ?? 0) * Math.sqrt(t); // a little sideways drift, so numbers on one zombie don't stack
      const tilt = d.tilt && t < 0.3 ? Math.sin(e.age * 60) * d.tilt * (1 - t / 0.3) : 0; // shaken by the blow
      const bent = pop !== 1 || tilt;
      if (bent) { ctx.translate(nx, y); if (tilt) ctx.rotate(tilt); ctx.scale(pop, pop); ctx.translate(-nx, -y); }
      let x = nx;
      if (d.icon) {
        d.w1 ??= ctx.measureText(d.text).width / fs; // width per unit of font size: measured once
        const iw = fs * 1.35, tw = d.w1 * fs;
        x = nx - (iw + fs * 0.12) / 2;
        art.icon(ctx, d.icon, x + tw / 2 + fs * 0.12 + iw / 2, y - fs * 0.34, iw);
      }
      ctx.textAlign = 'center';
      ctx.strokeText(d.text, x, y);
      if (d.under) { ctx.fillStyle = d.under; ctx.fillText(d.text, x, y + fs * 0.07); } // a darker edge below: thick letters
      ctx.fillStyle = d.color;
      ctx.fillText(d.text, x, y);
      if (bent) { ctx.translate(nx, y); ctx.scale(1 / pop, 1 / pop); if (tilt) ctx.rotate(-tilt); ctx.translate(-nx, -y); }
      ctx.globalAlpha = 1;
    }
  }
}

// ---- the shapes --------------------------------------------------------------------------------------------------------
const oval = (ctx, x, y, r, flat) => { ctx.beginPath(); ctx.ellipse(x, y, r, flat ? r * SEEN_DEPTH : r, 0, 0, TAU); };
const lit = (ctx, on) => { ctx.globalCompositeOperation = on ? 'lighter' : 'source-over'; };
/** Fades in quickly and out slowly. */
const swell = (t, a = 0.12, b = 0.55) => (t < a ? t / a : t < b ? 1 : (1 - t) / (1 - b));

/**
 * layer: 0 on the ground · 1 in the air · 2 light on top of that · 3 signs (numbers, always readable).
 * decor: left out on Low graphics.
 */
const KINDS = {
  /** A line running outwards. */
  ring: { layer: 0, draw(_, ctx, pen, art, e, t, d) {
    const r = d.r * (0.3 + 0.7 * out(t)), w = (d.w ?? 7) * (1 - t) + 1;
    ctx.strokeStyle = d.color;
    ctx.globalAlpha = (1 - t) * 0.3; ctx.lineWidth = w * 2.6; oval(ctx, e.x, e.y, Math.max(1, r - w), d.flat); ctx.stroke();
    ctx.globalAlpha = (1 - t) * 0.95; ctx.lineWidth = Math.max(1.4, w * 0.55); oval(ctx, e.x, e.y, r, d.flat); ctx.stroke();
    if (t < 0.5) { ctx.globalAlpha = 1 - t * 2; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, w * 0.22); oval(ctx, e.x, e.y, r, d.flat); ctx.stroke(); }
  } },

  /** The pressure wave of a blast: a broad band that thins out. */
  wave: { layer: 0, draw(_, ctx, pen, art, e, t, d) {
    const r = d.r * (0.12 + 0.88 * out(t, 2.4)), w = 22 * (1 - t) ** 1.3 + 1;
    ctx.strokeStyle = d.color;
    ctx.globalAlpha = (1 - t) * 0.32; ctx.lineWidth = w; oval(ctx, e.x, e.y, Math.max(1, r - w * 0.5)); ctx.stroke();
    ctx.globalAlpha = (1 - t) * 0.9; ctx.lineWidth = 1.2 + 3 * (1 - t); oval(ctx, e.x, e.y, r); ctx.stroke();
  } },

  disc: { layer: 0, draw(_, ctx, pen, art, e, t, d) {
    const r = d.r * (0.5 + 0.7 * Math.sqrt(t));
    ctx.globalAlpha = (1 - t) * 0.8;
    ctx.drawImage(art.tint('glow', d.color), e.x - r, e.y - r, r * 2, r * 2);
  } },

  /** Light falling on the ground, by day too. */
  lamp: { layer: 0, decor: true, draw(_, ctx, pen, art, e, t, d) {
    lit(ctx, true); ctx.globalAlpha = (d.a ?? 0.7) * (1 - t) ** 1.4;
    ctx.drawImage(art.tint('glow', d.color), e.x - d.r, e.y - d.r * 0.85, d.r * 2, d.r * 1.7);
    lit(ctx, false);
  } },

  /** Ground that goes on glowing where something burned. */
  coals: { layer: 0, decor: true, draw(fx, ctx, pen, art, e, t, d) {
    const r = d.r * (1 - t * 0.3);
    lit(ctx, true); ctx.globalAlpha = (1 - t) ** 1.6 * (0.55 + 0.1 * Math.sin(fx.now * 9 + e.seed));
    ctx.drawImage(art.tint('glow', d.color), e.x - r, e.y - r * SEEN_DEPTH, r * 2, r * 2 * SEEN_DEPTH);
    lit(ctx, false);
  } },

  /** A crackling ring of lightning. */
  nova: { layer: 0, draw(_, ctx, pen, art, e, t, d) {
    const r = d.i + (d.r - d.i) * Math.min(1, t * 1.8), k = Math.floor(e.age * 26) * 37 + e.seed;
    ctx.lineJoin = 'round';
    lit(ctx, true); ctx.globalAlpha = (1 - t) * 0.32; ctx.drawImage(art.tint('glow', '#2f9dff'), e.x - r * 1.3, e.y - r * 1.3, r * 2.6, r * 2.6); lit(ctx, false);
    for (const [w, c, a] of [[13, '#2f9dff', 0.35], [5, '#7be8ff', 0.8], [2, '#ffffff', 1]]) {
      ctx.globalAlpha = (1 - t) * a; ctx.strokeStyle = c; ctx.lineWidth = w;
      ctx.beginPath();
      for (let i = 0; i <= 72; i++) { const a2 = (i / 72) * TAU, rr = r + jitter(k + (i % 72)) * 13; ctx.lineTo(e.x + Math.cos(a2) * rr, e.y + Math.sin(a2) * rr); }
      ctx.stroke();
    }
  } },

  /** A danger zone that fills up until it hits (boulders, a burrowing boss, a slam). */
  mark: { layer: 0, draw(_, ctx, pen, art, e, t, d, cam) {
    const inner = d.i ?? 0, hot = t > 0.72 && Math.sin(e.age * 42) > 0, col = d.color ?? '#ff3b3b', soft = d.r > 150 ? 0.62 : 1, zone = (r) => { ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, TAU); if (inner) ctx.arc(e.x, e.y, inner, 0, TAU, true); ctx.fill('evenodd'); };
    ctx.fillStyle = ctx.strokeStyle = col;
    ctx.globalAlpha = (0.18 + 0.12 * t) * soft; zone(d.r);
    ctx.globalAlpha = (hot ? 0.62 : 0.4) * soft; zone(inner + (d.r - inner) * t); // fills in towards the moment it lands
    ctx.globalAlpha = hot ? 1 : 0.9;
    ctx.lineWidth = 3.6 / cam.scale;
    ctx.setLineDash([18, 9]); ctx.lineDashOffset = -e.age * 60;
    ctx.beginPath(); ctx.arc(e.x, e.y, d.r, 0, TAU); ctx.stroke();
    if (inner) { ctx.beginPath(); ctx.arc(e.x, e.y, inner, 0, TAU); ctx.stroke(); }
    ctx.setLineDash([]);
    const n = 4, q = d.r * (1.16 - 0.12 * t); // arrows closing in
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + e.age * 0.9, c = Math.cos(a), s = Math.sin(a), w = 7; ctx.moveTo(e.x + c * (q + 9) - s * w, e.y + s * (q + 9) + c * w); ctx.lineTo(e.x + c * q, e.y + s * q); ctx.lineTo(e.x + c * (q + 9) + s * w, e.y + s * (q + 9) - c * w); ctx.closePath(); }
    ctx.fill();
    if (d.b) { // the shadow of a boulder on its way down
      const k = t * t, r = 12 + 16 * k;
      ctx.globalAlpha = 0.3 + 0.5 * k; ctx.fillStyle = '#0a1828'; oval(ctx, e.x, e.y, r, true); ctx.fill();
    }
  } },

  /** The boulder itself. */
  boulder: { layer: 1, draw(fx, ctx, pen, art, e, t) {
    const sh = art.sheet(fx.nature), k = 1 - t * t;
    pen.spin(ctx, sh, sh.id('rock/1'), e.x, e.y - k * 300, false, e.age * 5, 0, -8, 1.15 + k * 0.3);
  } },

  /** A magic circle turning on the ground. */
  rune: { layer: 0, draw(_, ctx, pen, art, e, t, d) {
    const r = d.r * (0.6 + 0.4 * out(Math.min(1, t * 3))), k = pen.k, a = e.age * (d.spin ?? 1.4), im = art.tint('rune', d.color), q = (k * r) / 128, c = Math.cos(a) * q, s = Math.sin(a) * q;
    lit(ctx, true);
    ctx.globalAlpha = 0.6 * swell(t); ctx.drawImage(art.tint('glow', d.color), e.x - r * 1.2, e.y - r * 1.2 * SEEN_DEPTH, r * 2.4, r * 2.4 * SEEN_DEPTH);
    ctx.setTransform(c, s * SEEN_DEPTH, -s, c * SEEN_DEPTH, pen.ox + k * e.x, pen.oy + k * e.y);
    ctx.globalAlpha = swell(t); ctx.drawImage(im, -128, -128); ctx.drawImage(im, -128, -128);
    lit(ctx, false);
  } },

  /** A puddle of something nasty, bubbling. */
  pool: { layer: 0, decor: true, draw(fx, ctx, pen, art, e, t, d) {
    const sh = art.sheet('fx_splash'), grow = t < 0.08 ? 0.4 + (t / 0.08) * 0.6 : 1;
    ctx.globalAlpha = 0.92 * (t > 0.7 ? (1 - t) / 0.3 : 1);
    pen.cell(ctx, art.dye.cell(sh, sh.at('pool', d.row ?? 0, Math.floor(fx.now * 8 + e.seed) & 7), flatInk(d.color)), e.x, e.y, (e.seed & 1) > 0, 0, 0, 0, (d.r / 23) * grow);
  } },

  /** Frozen ground. */
  frost: { layer: 0, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const sh = art.sheet('fx_ice'), grow = 0.5 + 0.5 * out(Math.min(1, t * 6));
    ctx.globalAlpha = 0.92 * (t > 0.45 ? (1 - t) / 0.55 : 1);
    pen.put(ctx, sh, sh.at('frost', d.row, 0), e.x, e.y, (e.seed & 1) > 0, (d.r / 60) * grow);
  } },

  /** A footprint in snow or sand. */
  print: { layer: 0, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const c = Math.cos(d.a), s = Math.sin(d.a) * SEEN_DEPTH;
    ctx.globalAlpha = t > 0.6 ? (1 - t) / 0.4 : 1;
    ctx.fillStyle = d.color;
    ctx.beginPath(); ctx.ellipse(e.x + c * 1.4, e.y + s * 1.4, 3.4, 1.9, Math.atan2(s, c), 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(e.x - c * 2.7, e.y - s * 2.7, 1.8, 1.4, 0, 0, TAU); ctx.fill();
  } },

  /** Poison gas hanging about: puffs that swell and drift, over a stained ground. */
  gas: { layer: 1, draw(fx, ctx, pen, art, e, t, d) {
    const im = art.tint('fog', d.color), glow = art.tint('glow', d.color), k = Math.min(1, e.age * 2.4) * Math.min(1, (e.ttl - e.age) / 1.2), r = d.r * (0.55 + 0.45 * Math.min(1, e.age * 1.8));
    if (k <= 0) return;
    ctx.globalAlpha = 0.34 * k; ctx.drawImage(glow, e.x - r * 1.2, e.y - r * 1.2 * SEEN_DEPTH, r * 2.4, r * 2.4 * SEEN_DEPTH);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + e.seed + e.age * (i & 1 ? 0.5 : -0.36), q = r * (i ? 0.52 : 0), w = r * (1.02 + 0.16 * Math.sin(e.age * 1.7 + i * 2));
      ctx.globalAlpha = (0.5 + 0.14 * Math.sin(e.age * 2 + i)) * k;
      ctx.drawImage(im, e.x + Math.cos(a) * q - w, e.y + Math.sin(a) * q * SEEN_DEPTH - w * 0.62 - 7, w * 2, w * 1.12);
    }
    ctx.globalAlpha = 0.55 * k; ctx.strokeStyle = d.color; ctx.lineWidth = 1.6; ctx.setLineDash([7, 9]); ctx.lineDashOffset = -e.age * 16;
    ctx.beginPath(); ctx.ellipse(e.x, e.y, d.r, d.r * SEEN_DEPTH, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  } },

  /** Clouds rolling outwards (slams, collapsing buildings, a dash). `from`: where the ring starts. */
  dust: { layer: 1, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const sh = art.sheet('fx_small'), R = d.r, n = R < 13 ? 1 : R < 32 ? 4 : R < 80 ? 7 : 11, sz = (R < 13 ? R / 20 : R / (n === 4 ? 40 : n === 7 ? 46 : 58)) * (d.k ?? 1), from = d.from ?? 0.24;
    ctx.globalAlpha = d.a ?? 0.94;
    for (let i = 0; i < n; i++) {
      const q = ((i * 53 + 17) % 13) / 13, u = (t - q * 0.16) / (0.84 - q * 0.1);
      if (u < 0 || u >= 1) continue;
      const a = (i / n) * TAU + (d.seed ?? 0) + q * 0.5, r = n === 1 ? 0 : R * (from + (0.86 - from) * out(u)) * (0.8 + 0.35 * q);
      pen.put(ctx, sh, sh.at(d.kind ?? 'dust', i & 1, Math.floor(u * 9)), e.x + Math.cos(a) * r, e.y + Math.sin(a) * r * SEEN_DEPTH - u * 5 - (d.lift ?? 0), (i & 2) > 0, sz * (0.8 + 0.5 * q));
    }
  } },

  /** The rolling fireball of an explosion with radius r; a huge one is many, one after the other. */
  boom: { layer: 1, draw(_, ctx, pen, art, e, t, d) {
    const R = d.r, sh = art.sheet('fx_boom');
    if (t < 0.3) { const r = R * 1.7; lit(ctx, true); ctx.globalAlpha = 1 - t / 0.3; ctx.drawImage(art.tint('glow', '#ffb44a'), e.x - r, e.y - r, r * 2, r * 2); lit(ctx, false); ctx.globalAlpha = 1; }
    const one = (x, y, k, u, row, flip) => { if (u < 0 || u >= 1) return; ctx.globalAlpha = u < 0.4 ? 1 : 1.32 - u * 0.8; pen.put(ctx, sh, sh.at('boom', row, Math.floor(u * 16)), x, y, flip, k); }; // (the smoke lets you see through)
    if (R <= 130) { one(e.x, e.y, R / 62, t, d.row ?? 0, d.flip); return; }
    for (let i = 0; i < 10; i++) { const a = i * 2.4, r = i ? R * (0.28 + 0.07 * i) : 0; one(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r * SEEN_DEPTH, (i ? 1.5 : 2.6) * (0.8 + ((i * 7) % 5) / 10), (t - i * 0.05) / 0.52, i & 1, i % 3 === 1); }
  } },

  /** The big splash of something full of goo. */
  splash: { layer: 1, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const sh = art.sheet('fx_splash');
    pen.cell(ctx, art.dye.cell(sh, sh.at('splash', d.row, Math.min(11, Math.floor(t * 12))), flatInk(d.color)), e.x, e.y, d.flip, 0, 0, 0, d.r / 44);
  } },

  /** A comic-book flash: a spiky star with an ink outline. */
  pow: { layer: 1, draw(_, ctx, pen, art, e, t, d) {
    const n = d.n ?? 9, r = d.r * (0.62 + 0.45 * out(t)), y = e.y;
    const star = (R, off) => { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU + e.seed, q = i % 2 ? R * 0.52 : R * (0.86 + 0.2 * jitter(e.seed + i)); ctx.lineTo(e.x + Math.cos(a) * q, y + Math.sin(a) * q * 0.86 + off); } ctx.closePath(); };
    ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4; ctx.lineJoin = 'round';
    star(r, 0); ctx.fillStyle = d.color; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = Math.min(3, r * 0.06 + 0.8); ctx.stroke();
    star(r * 0.66, 0); ctx.fillStyle = '#fffbe6'; ctx.fill();
  } },

  /** The small star of light where something is hit. */
  hit: { layer: 1, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const sh = art.sheet('fx_small'), f = Math.floor(t * 5);
    if (f < 5) pen.cell(ctx, art.dye.cell(sh, sh.at('impact', 0, f), flatInk(d.color ?? '#fff3a8')), e.x, e.y - (d.lift ?? LIFT), false, e.seed, 0, 0, d.size ?? 0.8);
  } },

  /** Something bursts. */
  goo: { layer: 1, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const sh = art.sheet('fx_goo');
    pen.cell(ctx, art.dye.cell(sh, sh.at('burst', d.row ?? 0, Math.min(6, Math.floor(t * 7))), flatInk(d.color)), e.x, e.y - (d.lift ?? 10), !!d.flip, 0, 0, 0, d.size ?? 1);
  } },

  /** A crescent smear that sweeps like the weapon does, lying flat at hand height and following the swinger. */
  swing: { layer: 1, draw(_, ctx, pen, art, e, t, d) {
    const x = d.ent ? d.ent.x : e.x, y = (d.ent ? d.ent.y : e.y) - LIFT, a = d.ent ? d.ent.aim : d.a;
    const g = Math.atan2(Math.sin(a) / SEEN_DEPTH, Math.cos(a)), R = d.r ?? 34, k = pen.k; // the angle as seen from straight above
    const from = g - 1.45, head = from + 2.8 * Math.min(1, 0.2 + t * 2.3), tail = Math.max(from, head - 2.2 * (1 - t * 0.5));
    ctx.setTransform(k, 0, 0, k * SEEN_DEPTH, pen.ox + k * x, pen.oy + k * y);
    const n = 10, w = 17 * (1 - t) + 2, arc = (grow, thick) => {
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const q = tail + ((head - tail) * i) / n; ctx.lineTo(Math.cos(q) * (R + grow), Math.sin(q) * (R + grow)); }
      for (let i = n; i >= 0; i--) { const q = tail + ((head - tail) * i) / n, r = R - w * thick * (i / n) ** 1.4 - grow; ctx.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
      ctx.closePath(); ctx.fill();
    };
    lit(ctx, true); ctx.globalAlpha = (1 - t) * 0.4; ctx.fillStyle = d.color ?? '#6fc3ff'; arc(6, 1.5); lit(ctx, false);
    ctx.globalAlpha = (1 - t) * 0.5; ctx.fillStyle = d.color ?? '#9fd8ff'; arc(2.4, 1); // thin at the tail, thick at the blade
    ctx.globalAlpha = (1 - t) * 0.92; ctx.fillStyle = '#ffffff'; arc(0, 0.8);
  } },

  /** Three claw marks torn across something. */
  slash: { layer: 1, draw(_, ctx, pen, art, e, t, d) {
    const a = d.a ?? 0.8, c = Math.cos(a), s = Math.sin(a), L = d.r ?? 17, u = Math.min(1, t * 3.4), x = d.ent ? d.ent.x : e.x, y = (d.ent ? d.ent.y : e.y) - LIFT;
    ctx.globalAlpha = t < 0.4 ? 1 : (1 - t) / 0.6;
    for (const [w, col] of [[3.4, INK], [2.1, d.color ?? '#ff4a4f'], [0.8, '#ffffff']]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) {
        const l = L * (1 - Math.abs(i) * 0.22), ox = x - s * i * 7, oy = y + c * i * 7, bx = -c * l, by = -s * l, ex = bx + c * 2 * l * u, ey = by + s * 2 * l * u, mx = (bx + ex) / 2, my = (by + ey) / 2;
        ctx.moveTo(ox + bx, oy + by);
        ctx.quadraticCurveTo(ox + mx - s * (3 + w), oy + my + c * (3 + w), ox + ex, oy + ey);
        ctx.quadraticCurveTo(ox + mx - s * (3 - w), oy + my + c * (3 - w), ox + bx, oy + by);
      }
      ctx.fill();
    }
  } },

  /** Speed lines behind a dash (they ride along with the dasher, if known). */
  streak: { layer: 1, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const c = Math.cos(d.a), sn = Math.sin(d.a), L = d.len * (1 - t * 0.5), px = d.ent ? d.ent.x : e.x, py = (d.ent ? d.ent.y : e.y) - 10;
    ctx.globalAlpha = (1 - t) * 0.8;
    ctx.strokeStyle = d.color ?? '#ffffff'; ctx.lineCap = 'round'; ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) { const ox = -sn * i * 7, oy = c * i * 7, back = 8 + Math.abs(i) * 6, l = L * (1 - Math.abs(i) * 0.18); ctx.moveTo(px + ox - c * back, py + oy - sn * back); ctx.lineTo(px + ox - c * (back + l), py + oy - sn * (back + l)); }
    ctx.stroke();
  } },

  /** Muzzle flash, on the gun's tip wherever the shooter is by now. */
  flash: { layer: 2, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const small = art.sheet('fx_small'), ent = d.ent, a = ent ? ent.aim : d.a, look = FLASH[d.w] ?? FLASH.pistol, barrel = TURRET_BARREL[d.w], K = d.k ?? 1; // (k: how big the turret is)
    const q = barrel ? bodyPoint(a, 0, barrel[0] * K, barrel[1] * K) : muzzleAt(d.w ?? 'pistol', a, ent?._driver ? RIDER : undefined);
    const x = (ent ? ent.x + (ent._driver ? ent._sx ?? 0 : 0) : e.x) + q.x, y = (ent ? ent.y + (ent._driver ? ent._sy ?? 0 : 0) : e.y) + q.y - (barrel ? TURRET_PIVOT * K : 0), r = 34 * look[1] * K;
    lit(ctx, true);
    ctx.globalAlpha = 0.9 * (1 - t); ctx.drawImage(art.tint('glow', '#ff9a3a'), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 0.35 * (1 - t); ctx.drawImage(art.tint('glow', '#ffb45a'), x - r * 2.4, y - r * 1.6 + 14, r * 4.8, r * 3.2); // on the ground around it
    lit(ctx, false); ctx.globalAlpha = 1;
    pen.spin(ctx, small, small.at(look[0], e.seed % 3, Math.min(2, Math.floor(t * 3))), x, y, false, a, 0, 0, look[1] * K * (0.9 + (e.seed % 7) * 0.035), look[1] * K * (e.seed & 1 ? 1 : -1) * (0.9 + (e.seed % 5) * 0.05));
  } },

  /** The line a fast bullet leaves in the air. */
  trail: { layer: 2, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const dx = d.x2 - e.x, dy = d.y2 - e.y, L = Math.hypot(dx, dy) || 1, k = pen.k, c = dx / L, s = dy / L, sx = (k * L) / 64, sy = (k * d.w * (1 - t * 0.7)) / 12;
    lit(ctx, true); ctx.globalAlpha = (1 - t) ** 1.5 * (d.a ?? 0.8);
    ctx.setTransform(c * sx, s * sx, -s * sy, c * sy, pen.ox + k * e.x, pen.oy + k * (e.y - LIFT));
    ctx.drawImage(art.streak(d.color), 0, -6);
    lit(ctx, false);
  } },

  /** A pillar of light, narrowing as it goes out. */
  beam: { layer: 2, draw(_, ctx, pen, art, e, t, d) {
    const a = swell(t, 0.1, 0.4), w = d.w * (0.55 + 0.45 * out(Math.min(1, t * 5))) * (1 - t ** 3), h = d.h * (0.7 + 0.3 * out(Math.min(1, t * 4))), im = art.tint('beam', d.color), y = d.ent ? d.ent.y : e.y, x = d.ent ? d.ent.x : e.x;
    lit(ctx, true);
    ctx.globalAlpha = a * 0.6; ctx.drawImage(im, x - w, y - h + h * 0.1, w * 2, h);
    ctx.globalAlpha = a * 0.55; ctx.drawImage(im, x - w * 0.4, y - h * 0.8, w * 0.8, h * 0.88);
    ctx.globalAlpha = a * 0.6; ctx.drawImage(art.tint('glow', d.color), x - w * 1.25, y - w * 0.7, w * 2.5, w * 1.5);
    lit(ctx, false);
  } },

  /** Rays turning behind something wonderful. */
  rays: { layer: 0, draw(_, ctx, pen, art, e, t, d) {
    const r = d.r * (0.5 + 0.5 * out(Math.min(1, t * 4))), k = (pen.k * r) / 80, a = e.age * 0.7, c = Math.cos(a) * k, s = Math.sin(a) * k;
    lit(ctx, true); ctx.globalAlpha = 0.75 * swell(t, 0.1, 0.5);
    ctx.setTransform(c, s, -s, c, pen.ox + pen.k * (d.ent ? d.ent.x : e.x), pen.oy + pen.k * (d.ent ? d.ent.y - 14 : e.y));
    ctx.drawImage(art.tint('rays', d.color), -80, -80);
    lit(ctx, false);
  } },

  /** Lightning: a jagged line that keeps changing, with a few arms. */
  bolt: { layer: 2, draw(_, ctx, pen, art, e, t, d) {
    const dx = d.x2 - e.x, dy = d.y2 - e.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, n = Math.max(4, Math.min(16, Math.round(L / 26))), k = Math.floor(e.age * 24) * 41 + e.seed, sway = Math.min(19, L * 0.12);
    const main = [], lines = [main]; // points: [x, y, half the width there]
    for (let i = 0; i <= n; i++) {
      const u = i / n, j = i === 0 || i === n ? 0 : ((i & 1 ? 0.55 : -0.55) + jitter(k + i) * 0.6) * sway; // zig, zag
      main.push([e.x + dx * u - uy * j, e.y + dy * u + ux * j, d.w * (0.7 + 1.9 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.86)))]);
    }
    for (let q = 0; q < d.arms; q++) {
      const [x, y, h] = main[1 + Math.floor(((jitter(k + 60 + q) + 1) / 2) * (n - 2))], s = q & 1 ? 1 : -1, l = (L * 0.13 + 9) * (0.7 + 0.3 * jitter(k + 80 + q)), arm = [[x, y, h * 0.6]];
      for (const [f, g] of [[0.36, 0.34], [0.6, 0.38], [1, 0.72]]) arm.push([x + (ux * f - uy * s * g) * l, y + (uy * f + ux * s * g) * l, h * 0.45 * (1 - f)]);
      lines.push(arm);
    }
    const blade = (q) => { // the lines as one shape, `q` times as wide
      ctx.beginPath();
      for (const l of lines) {
        const a = l[0], b = l[l.length - 1], m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / m) * q, ny = ((b[0] - a[0]) / m) * q;
        for (let i = 0; i < l.length; i++) { const p = l[i]; if (i) ctx.lineTo(p[0] + nx * p[2], p[1] + ny * p[2]); else ctx.moveTo(p[0] + nx * p[2], p[1] + ny * p[2]); }
        for (let i = l.length - 1; i >= 0; i--) { const p = l[i]; ctx.lineTo(p[0] - nx * p[2], p[1] - ny * p[2]); }
        ctx.closePath();
      }
    };
    const a = t < 0.5 ? 1 : (1 - t) * 2;
    lit(ctx, true); ctx.lineCap = ctx.lineJoin = 'round';
    blade(1.25);
    ctx.globalAlpha = a * 0.2; ctx.strokeStyle = d.color; ctx.lineWidth = 11 * d.w; ctx.stroke();
    ctx.globalAlpha = a * 0.3; ctx.lineWidth = 4.5 * d.w; ctx.stroke();
    ctx.globalAlpha = a * 0.9; ctx.fillStyle = d.color; ctx.fill();
    blade(0.62);
    ctx.globalAlpha = a; ctx.fillStyle = '#ffffff'; ctx.fill();
    lit(ctx, false);
  } },

  /** Arrows rising over something that got better. */
  better: { layer: 1, draw(_, ctx, pen, art, e, t, d) {
    ctx.lineCap = ctx.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const u = (t - i * 0.12) / 0.7;
      if (u <= 0 || u >= 1) continue;
      const w = (d.w ?? 14) * (0.7 + 0.3 * Math.sin(u * Math.PI)), y = e.y + 6 - u * (d.h ?? 46);
      ctx.globalAlpha = Math.sin(u * Math.PI);
      ctx.beginPath(); ctx.moveTo(e.x - w, y); ctx.lineTo(e.x, y - w * 0.72); ctx.lineTo(e.x + w, y);
      ctx.strokeStyle = INK; ctx.lineWidth = 7.5; ctx.stroke();
      ctx.strokeStyle = d.color; ctx.lineWidth = 4.4; ctx.stroke();
    }
  } },

  /** A tree going down: it creaks, gives way after half a second and lands on its side. */
  timber: { layer: 1, decor: true, draw(_, ctx, pen, art, e, t, d) {
    const sh = art.sheet(d.sheet), s = e.age, u = Math.max(0, Math.min(1, (s - 0.5) / 0.52)), rest = Math.max(0, s - 1.02);
    const a = d.side * (0.03 * Math.min(1, s * 2) + Math.sin(s * 38) * 0.016 * Math.max(0, 1 - u * 2) + 1.4 * u ** 2.3 - 0.08 * Math.sin(Math.min(1, rest / 0.22) * Math.PI));
    ctx.globalAlpha = rest > 0.12 ? Math.max(0, 1 - (rest - 0.12) / 0.3) : 1;
    pen.spin(ctx, sh, sh.id(d.trunk), e.x, e.y, false, a);
    pen.spin(ctx, sh, sh.id(d.frame), e.x, e.y, false, a);
  } },

  num: { layer: 3 },
  hitmark: { layer: 3 },
};
