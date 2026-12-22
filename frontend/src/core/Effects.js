import { flatInk } from './art/dye.js';
import { FLASH, INK, LIFT, SEEN_DEPTH, TURRET_BARREL, TURRET_PIVOT, bodyPoint, muzzleAt } from './art/looks.js';

const TAU = Math.PI * 2;
const NUM_FONT = '"Lilita One", "Trebuchet MS", system-ui, sans-serif';
const DECOR = new Set(['spark', 'flash', 'debris', 'dust', 'casing', 'streak', 'puff', 'goo', 'stars', 'plus']); // skipped on Low graphics
const GROUND = new Set(['ring', 'disc', 'mark', 'nova']); // painted on the ground, under everyone's feet

/**
 * Short-lived visual effects: sprites for everything with a body (blasts, smoke, chips, goo) and
 * vector shapes for signals (numbers, rings, danger zones). Pooled: no per-frame allocation once warm.
 */
export class Effects {
  constructor() {
    this.list = [];
    this.pool = [];
    this.low = false; // Low graphics: skip purely decorative particles (numbers and warning rings stay)
  }

  add(kind, x, y, ttl, data = null) {
    if (this.low && DECOR.has(kind) && !data?.keep) return null;
    const e = this.pool.pop() ?? {};
    e.kind = kind; e.x = x; e.y = y; e.age = 0; e.ttl = ttl; e.data = data; e.down = GROUND.has(kind) || !!data?.down;
    this.list.push(e);
    if (this.list.length > 300) this.pool.push(this.list.shift());
    return e;
  }

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const e = l[i];
      e.age += dt;
      if (e.age >= e.ttl) { l[i] = l[l.length - 1]; l.pop(); this.pool.push(e); }
    }
  }

  /** What lies on the ground: drawn before anything that stands there. */
  ground(ctx, pen, art, cam) {
    pen.world(ctx);
    for (const e of this.list) {
      if (!e.down || !cam.sees(e.x, e.y, 280)) continue;
      const t = e.age / e.ttl, d = e.data;
      switch (e.kind) {
        case 'ring': { // a wave running outwards
          const r = d.r * (0.3 + 0.7 * (1 - (1 - t) ** 2)), w = 7 * (1 - t) + 1;
          ctx.strokeStyle = d.color;
          ctx.globalAlpha = (1 - t) * 0.3; ctx.lineWidth = w * 2.6;
          ctx.beginPath(); ctx.arc(e.x, e.y, Math.max(1, r - w), 0, TAU); ctx.stroke();
          ctx.globalAlpha = (1 - t) * 0.95; ctx.lineWidth = Math.max(1.4, w * 0.55);
          ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, TAU); ctx.stroke();
          break;
        }
        case 'dust': this._dust(ctx, pen, art.sheet('fx_small'), e, t); pen.world(ctx); break;
        case 'disc': {
          const r = d.r * (0.5 + 0.7 * Math.sqrt(t));
          ctx.globalAlpha = (1 - t) * 0.8;
          ctx.drawImage(art.tint('glow', d.color), e.x - r, e.y - r, r * 2, r * 2);
          break;
        }
        case 'nova': { // a crackling ring of lightning
          const r = d.i + (d.r - d.i) * Math.min(1, t * 1.8), k = Math.floor(e.age * 26);
          ctx.lineJoin = 'round';
          for (const [w, c, a] of [[13, '#2f9dff', 0.35], [5, '#7be8ff', 0.8], [2, '#ffffff', 1]]) {
            ctx.globalAlpha = (1 - t) * a; ctx.strokeStyle = c; ctx.lineWidth = w;
            ctx.beginPath();
            for (let i = 0; i <= 72; i++) {
              const j = (((i % 72) * 7919 + k * 104729) % 23) - 11, a2 = (i / 72) * TAU, rr = r + j * 1.1;
              if (i) ctx.lineTo(e.x + Math.cos(a2) * rr, e.y + Math.sin(a2) * rr); else ctx.moveTo(e.x + Math.cos(a2) * rr, e.y + Math.sin(a2) * rr);
            }
            ctx.stroke();
          }
          break;
        }
        default: { // mark: a danger zone that fills up until it hits (boulders, a burrowing boss)
          const inner = d.i ?? 0, blink = t > 0.75 && Math.sin(e.age * 40) > 0, col = d.color ?? '#ff3b3b';
          ctx.fillStyle = ctx.strokeStyle = col;
          ctx.globalAlpha = 0.2 + 0.12 * t;
          ctx.beginPath(); ctx.arc(e.x, e.y, d.r, 0, TAU);
          if (inner) ctx.arc(e.x, e.y, inner, 0, TAU, true);
          ctx.fill('evenodd');
          ctx.globalAlpha = 0.4; // fills in towards the moment it lands
          ctx.beginPath(); ctx.arc(e.x, e.y, inner + (d.r - inner) * t, 0, TAU);
          if (inner) ctx.arc(e.x, e.y, inner, 0, TAU, true);
          ctx.fill('evenodd');
          ctx.globalAlpha = blink ? 1 : 0.9;
          ctx.lineWidth = 3.4 / cam.scale;
          ctx.setLineDash([18, 9]); ctx.lineDashOffset = -e.age * 40;
          ctx.beginPath(); ctx.arc(e.x, e.y, d.r, 0, TAU); ctx.stroke();
          if (inner) { ctx.beginPath(); ctx.arc(e.x, e.y, inner, 0, TAU); ctx.stroke(); }
          ctx.setLineDash([]);
          if (d.b) { // the shadow of a boulder on its way down
            const k = t * t, r = 12 + 16 * k;
            ctx.globalAlpha = 0.3 + 0.5 * k; ctx.fillStyle = '#0a1828';
            ctx.beginPath(); ctx.ellipse(e.x, e.y, r, r * SEEN_DEPTH, 0, 0, TAU); ctx.fill();
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Everything else, on top of the world; `cam` is used for culling and constant-size text. */
  draw(ctx, pen, art, cam) {
    const nums = this._nums ?? (this._nums = []);
    nums.length = 0;
    const small = art.sheet('fx_small'), obj = art.sheet('fx_obj');
    for (const e of this.list) {
      if (!cam.sees(e.x, e.y, 200)) continue;
      const t = e.age / e.ttl, d = e.data;
      switch (e.kind) {
        case 'num': case 'hitmark': nums.push(e); break; // on top of the rest
        case 'mark': if (d.b) this._boulder(ctx, pen, art, e, t); break;
        case 'boom': this._boom(ctx, pen, art, e); break;
        case 'spark': { // a hit: a burst of light in some colour with a few drops flying off
          const sz = d.size ?? 1, n = d.n ?? 5, y = e.y - (d.lift ?? LIFT), f = Math.floor(t * 5.4), ease = 1 - (1 - t) ** 2;
          if (f < 5) pen.cell(ctx, art.dye.cell(small, small.at('impact', 0, f), flatInk(d.color ?? '#fff3a8')), e.x, y, false, d.seed ?? 0, 0, 0, 0.62 + sz * 0.42);
          pen.world(ctx);
          ctx.globalAlpha = 1 - t * t;
          ctx.fillStyle = d.color ?? '#fff3a8';
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + (d.seed ?? 0) + (i % 2) * 0.3, r = (5 + ease * (i % 3 === 0 ? 24 : 16)) * sz, rr = (2.3 * (1 - t) + 0.5) * sz;
            const px = e.x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.85 + t * t * 13;
            ctx.moveTo(px + rr, py); ctx.arc(px, py, rr, 0, TAU);
          }
          ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }
        case 'goo': { // something bursts
          const sh = art.sheet('fx_goo'), f = Math.min(6, Math.floor(t * 7));
          pen.cell(ctx, art.dye.cell(sh, sh.at('burst', d.row ?? 0, f), flatInk(d.color)), e.x, e.y - (d.lift ?? 10), !!d.flip, 0, 0, 0, d.size ?? 1);
          break;
        }
        case 'swing': this._swing(ctx, pen, e, t); break;
        case 'casing': { // a spent shell thrown out of the gun: flies, bounces once or twice and fades
          const fly = Math.min(e.age, 0.42), dist = (d.v * (1 - Math.exp(-fly * 6))) / 6;
          const h = t < 0.42 ? LIFT + 4 + Math.sin((t / 0.42) * 2.2) * 9 - (t / 0.42) * 24 * (t / 0.42) : Math.abs(Math.sin(((t - 0.42) / 0.3) * Math.PI)) * 5 * Math.max(0, 1 - (t - 0.42) / 0.45);
          ctx.globalAlpha = t < 0.75 ? 1 : (1 - t) / 0.25;
          pen.spin(ctx, obj, obj.at(d.shell ? 'shell' : 'casing', 0, Math.floor(d.r0 + fly * d.spin * 1.6)), e.x + Math.cos(d.a) * dist, e.y + Math.sin(d.a) * dist * SEEN_DEPTH - Math.max(0, h), false, d.r0, 0, 0, d.size ?? 1);
          ctx.globalAlpha = 1;
          break;
        }
        case 'streak': { // speed lines behind a dash (they ride along with the dasher, if known)
          const c = Math.cos(d.a), sn = Math.sin(d.a), L = d.len * (1 - t * 0.5), px = d.ent ? d.ent.x : e.x, py = (d.ent ? d.ent.y : e.y) - 10;
          pen.world(ctx);
          ctx.globalAlpha = (1 - t) * 0.75;
          ctx.strokeStyle = d.color ?? '#ffffff'; ctx.lineCap = 'round'; ctx.lineWidth = 2.4;
          ctx.beginPath();
          for (let i = -1; i <= 1; i++) {
            const ox = -sn * i * 9, oy = c * i * 9, back = 8 + Math.abs(i) * 7;
            ctx.moveTo(px + ox - c * back, py + oy - sn * back); ctx.lineTo(px + ox - c * (back + L), py + oy - sn * (back + L));
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        }
        case 'flash': { // muzzle flash, on the gun's tip wherever the shooter is by now
          const ent = d.ent, a = ent ? ent.aim : d.a, look = FLASH[d.w] ?? FLASH.pistol, barrel = TURRET_BARREL[d.w];
          const q = barrel ? bodyPoint(a, 0, barrel[0], barrel[1]) : muzzleAt(d.w ?? 'pistol', a);
          const x = (ent ? ent.x + (ent._driver ? ent._sx ?? 0 : 0) : e.x) + q.x, y = (ent ? ent.y + (ent._driver ? ent._sy ?? 0 : 0) : e.y) + q.y - (barrel ? TURRET_PIVOT : 0);
          pen.world(ctx);
          ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8 * (1 - t);
          const r = 26 * look[1];
          ctx.drawImage(art.tint('glow', '#ff9a3a'), x - r, y - r, r * 2, r * 2);
          ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
          pen.spin(ctx, small, small.at(look[0], 0, Math.min(2, Math.floor(t * 3))), x, y, false, a, 0, 0, look[1]);
          break;
        }
        case 'puff': { // one little cloud
          const f = Math.min(8, Math.floor(t * 9));
          pen.put(ctx, small, small.at(d.kind ?? 'dust', d.row ?? 0, f), e.x + (d.dx ?? 0) * t, e.y - (d.lift ?? 0) - (d.up ?? 0) * t, !!d.flip, d.size ?? 1);
          break;
        }
        case 'dust': if (!e.down) this._dust(ctx, pen, small, e, t); break;
        case 'debris': { // chips thrown out, tumbling, bouncing and lying there for a moment
          const n = d.n ?? 6, sz = (d.size ?? 3) / 3, u = Math.min(1, t / 0.62), out = 1 - (1 - u) ** 2;
          ctx.globalAlpha = t < 0.78 ? 1 : (1 - t) / 0.22;
          for (let i = 0; i < n; i++) {
            const q = ((i * 37 + 11) % 10) / 10, a = (i / n) * TAU + (d.seed ?? 0) * 1.7 + q * 0.6, r = (d.r ?? 26) * (0.4 + 0.75 * q) * out;
            const up = u < 0.7 ? Math.sin((u / 0.7) * Math.PI) * (12 + 20 * (1 - q)) : Math.sin(((u - 0.7) / 0.3) * Math.PI) * 4;
            pen.put(ctx, obj, obj.at(`${d.mat ?? 'dirt'}${i & 1}`, 0, u < 1 ? Math.floor(e.age * (10 + 8 * q) + i) : i), e.x + Math.cos(a) * r, e.y + Math.sin(a) * r * SEEN_DEPTH - up - (d.lift ?? 0) * (1 - u), (i & 2) > 0, sz * (0.75 + 0.5 * q));
          }
          ctx.globalAlpha = 1;
          break;
        }
        case 'stars': { // little stars popping out (level up, a good find)
          const n = d.n ?? 6, u = 1 - (1 - t) ** 3;
          pen.world(ctx);
          ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4;
          for (let i = 0; i < n; i++) { const a = (i / n) * TAU - 0.5, r = (d.r ?? 40) * u; art.icon(ctx, d.icon ?? 'star', e.x + Math.cos(a) * r, e.y - 18 + Math.sin(a) * r * 0.7 - Math.sin(u * Math.PI) * 14, (d.size ?? 13) * (1 - t * 0.4)); }
          ctx.globalAlpha = 1;
          break;
        }
        case 'plus': { // healed or repaired
          pen.world(ctx);
          for (let i = 0; i < 6; i++) {
            const u = Math.max(0, Math.min(1, (t - i * 0.07) / 0.6)), s = 4.6 * Math.sin(u * Math.PI), x = e.x + (((i * 47) % 11) / 5 - 1) * (d.r ?? 16), y = e.y - 4 - (i % 3) * 9 - u * 24;
            if (s < 0.3) continue;
            for (const [o, c] of [[1.3, INK], [0, d.color ?? '#7bf08a']]) { ctx.fillStyle = c; ctx.fillRect(x - s - o, y - s * 0.36 - o, s * 2 + o * 2, s * 0.72 + o * 2); ctx.fillRect(x - s * 0.36 - o, y - s - o, s * 0.72 + o * 2, s * 2 + o * 2); }
          }
          break;
        }
        default: break;
      }
    }
    pen.world(ctx);
    this._signs(ctx, art, cam, nums);
  }

  /** Floating numbers and hit markers: constant size on the screen, on top of everything. */
  _signs(ctx, art, cam, nums) {
    let font = ''; // setting ctx.font is slow (Safari parses it each time): only when it changes
    for (const e of nums) {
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
      ctx.lineWidth = 3.4 / cam.scale; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
      const big = d.pop ?? 0.15; // how far past full size it pops
      const pop = t < 0.12 ? 0.6 + (t / 0.12) * (0.4 + big) : t < 0.22 ? 1 + big - ((t - 0.12) / 0.1) * big : 1; // pops in, then floats up
      const y = e.y - 24 - t * (d.rise ?? 26);
      const nx = e.x + (d.dx ?? 0) * Math.sqrt(t); // a little sideways drift, so numbers on one zombie don't stack
      if (pop !== 1) { ctx.translate(nx, y); ctx.scale(pop, pop); ctx.translate(-nx, -y); } // no save(): it is slow
      let x = nx;
      if (d.icon) {
        d.w1 ??= ctx.measureText(d.text).width / fs; // width per unit of font size: measured once
        const iw = fs * 1.35, tw = d.w1 * fs;
        x = nx - (iw + fs * 0.12) / 2;
        art.icon(ctx, d.icon, x + tw / 2 + fs * 0.12 + iw / 2, y - fs * 0.34, iw);
      }
      ctx.textAlign = 'center';
      ctx.strokeText(d.text, x, y);
      ctx.fillStyle = d.color;
      ctx.fillText(d.text, x, y);
      if (pop !== 1) { ctx.translate(nx, y); ctx.scale(1 / pop, 1 / pop); ctx.translate(-nx, -y); }
      ctx.globalAlpha = 1;
    }
  }

  /** A crescent smear that sweeps like the weapon does, lying flat at hand height and following the swinger. */
  _swing(ctx, pen, e, t) {
    const d = e.data, x = d.ent ? d.ent.x : e.x, y = (d.ent ? d.ent.y : e.y) - LIFT, a = d.ent ? d.ent.aim : d.a;
    const g = Math.atan2(Math.sin(a) / SEEN_DEPTH, Math.cos(a)), R = d.r ?? 34, k = pen.k; // the angle as seen from straight above
    const from = g - 1.45, head = from + 2.8 * Math.min(1, 0.2 + t * 2.3), tail = Math.max(from, head - 2 * (1 - t * 0.5));
    ctx.setTransform(k, 0, 0, k * SEEN_DEPTH, pen.ox + k * x, pen.oy + k * y);
    const n = 9, w = 13 * (1 - t) + 2;
    for (const [grow, col, al] of [[2.2, d.hit ? '#ffb02e' : '#9fd8ff', 0.4], [0, '#ffffff', 0.85]]) { // thin at the tail, thick at the blade
      ctx.globalAlpha = (1 - t) * al; ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) { const q = tail + ((head - tail) * i) / n; ctx.lineTo(Math.cos(q) * (R + grow), Math.sin(q) * (R + grow)); }
      for (let i = n; i >= 0; i--) { const q = tail + ((head - tail) * i) / n, r = R - w * (i / n) ** 1.4 - grow; ctx.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Clouds rolling outwards (slams, collapsing buildings, a dash). `down`: along the ground, so nobody is hidden; `from`: where the ring starts. */
  _dust(ctx, pen, sh, e, t) {
    const d = e.data, R = d.r, kind = d.kind ?? 'dust', n = R < 13 ? 1 : R < 32 ? 4 : R < 80 ? 7 : 11, sz = R < 13 ? R / 20 : R / (n === 4 ? 40 : n === 7 ? 46 : 58);
    const from = d.from ?? 0.24, k = d.k ?? 1;
    ctx.globalAlpha = d.a ?? 0.94;
    for (let i = 0; i < n; i++) {
      const q = ((i * 53 + 17) % 13) / 13, u = (t - q * 0.16) / (0.84 - q * 0.1);
      if (u < 0 || u >= 1) continue;
      const a = (i / n) * TAU + (d.seed ?? 0) + q * 0.5, r = n === 1 ? 0 : R * (from + (0.86 - from) * (1 - (1 - u) ** 2)) * (0.8 + 0.35 * q);
      pen.put(ctx, sh, sh.at(kind, i & 1, Math.floor(u * 9)), e.x + Math.cos(a) * r, e.y + Math.sin(a) * r * SEEN_DEPTH - u * 5 - (d.lift ?? 0), (i & 2) > 0, sz * k * (0.8 + 0.5 * q));
    }
    ctx.globalAlpha = 1;
  }

  /** An explosion of radius r: a shock wave on the ground, a blinding flash and a rolling fireball. */
  _boom(ctx, pen, art, e) {
    const R = e.data.r, sh = art.sheet('fx_boom'), t = e.age / e.ttl, big = R > 130;
    pen.world(ctx);
    if (t < 0.6) {
      const u = t / 0.6, r = R * (0.4 + 0.85 * (1 - (1 - u) ** 2));
      ctx.globalAlpha = (1 - u) * 0.9; ctx.strokeStyle = '#fff1c4'; ctx.lineWidth = Math.max(1, 8 * (1 - u));
      ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, TAU); ctx.stroke();
    }
    if (t < 0.3) {
      const r = R * 1.7;
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - t / 0.3;
      ctx.drawImage(art.tint('glow', '#ffb44a'), e.x - r, e.y - r, r * 2, r * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
    const one = (x, y, k, u, flip) => { if (u >= 0 && u < 1) pen.put(ctx, sh, sh.at('boom', 0, Math.floor(u * 16)), x, y, flip, k); };
    if (!big) one(e.x, e.y, R / 62, t, (e.x | 0) % 2 === 0);
    else for (let i = 0; i < 9; i++) { // a huge one is many, one after the other
      const a = i * 2.4, r = i ? R * (0.28 + 0.07 * i) : 0;
      one(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r * SEEN_DEPTH, (i ? 1.5 : 2.4) * (0.8 + ((i * 7) % 5) / 10), (t - i * 0.045) / 0.62, i % 2 === 1);
    }
    pen.world(ctx);
  }

  _boulder(ctx, pen, art, e, t) {
    const sh = art.sheet('w_nature'), k = 1 - t * t;
    pen.spin(ctx, sh, sh.id('rock/1'), e.x, e.y - k * 280, false, e.age * 5, 0, -8, 1.15);
  }
}
