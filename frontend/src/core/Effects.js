const TAU = Math.PI * 2;
const NUM_FONT = '"Lilita One", "Trebuchet MS", system-ui, sans-serif';

/** Short-lived visual effects (hit sparks, numbers, rings). Pooled: no per-frame allocation once warm. */
export class Effects {
  constructor() {
    this.list = [];
    this.pool = [];
    this.low = false; // Low graphics: skip purely decorative particles (numbers and warning rings stay)
    this.icons = null; // name -> sprite, for resource icons next to floating numbers
  }

  add(kind, x, y, ttl, data = null) {
    if (this.low && (kind === 'spark' || kind === 'flash' || kind === 'debris' || kind === 'dust' || kind === 'casing' || kind === 'streak' || (kind === 'disc' && ttl < 0.5))) return null;
    const e = this.pool.pop() ?? {};
    e.kind = kind; e.x = x; e.y = y; e.age = 0; e.ttl = ttl; e.data = data;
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

  /** Draw in world space; `cam` is used for culling and constant-size text. */
  draw(ctx, cam) {
    let font = ''; // setting ctx.font is slow (Safari parses it each time): only when it changes
    for (const e of this.list) {
      if (!cam.sees(e.x, e.y, 160)) continue;
      const t = e.age / e.ttl;
      switch (e.kind) {
        case 'num': { // floating damage / gain numbers, with a drawn icon for resources
          const fs = (e.data.size ?? 14) / cam.scale;
          const f = `${Math.round(fs * 2) / 2}px ${NUM_FONT}`;
          if (f !== font) { ctx.font = f; font = f; }
          const icon = e.data.icon ? this.icons?.[e.data.icon] : null;
          ctx.globalAlpha = 1 - t * t;
          ctx.lineWidth = 3.2 / cam.scale; ctx.strokeStyle = '#1d2b3a'; ctx.lineJoin = 'round';
          const big = e.data.pop ?? 0.15; // how far past full size it pops
          const pop = t < 0.12 ? 0.6 + (t / 0.12) * (0.4 + big) : t < 0.22 ? 1 + big - ((t - 0.12) / 0.1) * big : 1; // pops in, then floats up
          const y = e.y - 10 - t * (e.data.rise ?? 26);
          const nx = e.x + (e.data.dx ?? 0) * Math.sqrt(t); // a little sideways drift, so numbers on one zombie don't stack
          if (pop !== 1) { ctx.translate(nx, y); ctx.scale(pop, pop); ctx.translate(-nx, -y); } // no save(): it is slow
          let x = nx;
          if (icon) {
            e.data.w1 ??= ctx.measureText(e.data.text).width / fs; // width per unit of font size: measured once
            const iw = fs * 1.05, tw = e.data.w1 * fs;
            x = nx - (iw + fs * 0.12) / 2;
            ctx.drawImage(icon.canvas, x + tw / 2 + fs * 0.12, y - iw * 0.8, iw, iw);
          }
          ctx.textAlign = 'center';
          ctx.strokeText(e.data.text, x, y);
          ctx.fillStyle = e.data.color;
          ctx.fillText(e.data.text, x, y);
          if (pop !== 1) { ctx.translate(nx, y); ctx.scale(1 / pop, 1 / pop); ctx.translate(-nx, -y); }
          ctx.globalAlpha = 1;
          break;
        }
        case 'ring':
          ctx.globalAlpha = (1 - t) * 0.8;
          ctx.strokeStyle = e.data.color; ctx.lineWidth = 3 / cam.scale;
          ctx.beginPath(); ctx.arc(e.x, e.y, e.data.r * (0.3 + 0.7 * t), 0, TAU); ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        case 'disc':
          ctx.globalAlpha = (1 - t) * 0.55;
          ctx.fillStyle = e.data.color;
          ctx.beginPath(); ctx.arc(e.x, e.y, e.data.r * (0.4 + 0.6 * Math.sqrt(t)), 0, TAU); ctx.fill();
          ctx.globalAlpha = 1;
          break;
        case 'spark': {
          const n = e.data.n ?? 5, sz = e.data.size ?? 1, ease = 1 - (1 - t) * (1 - t);
          ctx.globalAlpha = 1 - t;
          ctx.fillStyle = e.data.color ?? '#fff3a8';
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + e.data.seed + (i % 2) * 0.3, d = (4 + ease * (i % 3 === 0 ? 20 : 14)) * sz, rr = (2.2 * (1 - t) + 0.6) * sz;
            const px = e.x + Math.cos(a) * d, py = e.y + Math.sin(a) * d;
            ctx.moveTo(px + rr, py); ctx.arc(px, py, rr, 0, TAU);
          }
          ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }
        case 'swing': { // a crescent smear that sweeps like the weapon does (left to right), following the swinger
          const d = e.data, px = d.ent ? d.ent.x : e.x, py = d.ent ? d.ent.y : e.y, a = d.ent ? d.ent.aim : d.a;
          const R = d.r ?? 34, s0 = a - 1.35, sweep = 2.5 * Math.min(1, 0.25 + t * 2.4), tail = Math.max(0, sweep - 1.5);
          const w = 10 * (1 - t) + 2;
          ctx.globalAlpha = (1 - t) * 0.5;
          ctx.fillStyle = d.hit ? '#fff3a8' : '#ffffff';
          ctx.beginPath(); ctx.arc(px, py, R + w * 0.35, s0 + tail, s0 + sweep); ctx.arc(px, py, R - w, s0 + sweep, s0 + tail, true); ctx.closePath(); ctx.fill();
          ctx.globalAlpha = (1 - t) * 0.95;
          ctx.strokeStyle = d.hit ? '#ffe066' : '#ffffff'; ctx.lineWidth = 2.6 / cam.scale; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(px, py, R + w * 0.35, Math.max(s0 + tail, s0 + sweep - 0.7), s0 + sweep); ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        }
        case 'hitmark': { // crosshair tick where your hit landed: white, gold for a crit, red for a kill
          const k = 1 / cam.scale, d = e.data, pop = t < 0.3 ? 1.35 - t : 1.05;
          const g = (d.big ? 5 : 4) * k * pop, l = (d.big ? 9 : 7) * k * pop;
          ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let i = 0; i < 4; i++) {
            const a = Math.PI / 4 + (i * Math.PI) / 2, c = Math.cos(a), sn = Math.sin(a);
            ctx.moveTo(e.x + c * g, e.y + sn * g); ctx.lineTo(e.x + c * (g + l), e.y + sn * (g + l));
          }
          ctx.strokeStyle = '#1d2b3a'; ctx.lineWidth = 4.6 * k; ctx.stroke();
          ctx.strokeStyle = d.color ?? '#ffffff'; ctx.lineWidth = 2.4 * k; ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        }
        case 'casing': { // a spent shell thrown out of the gun: flies, bounces once or twice and fades
          const d = e.data, fly = Math.min(e.age, 0.4), dist = (d.v * (1 - Math.exp(-fly * 6))) / 6;
          const hop = t < 0.4 ? Math.sin((t / 0.4) * Math.PI) * 10 : Math.abs(Math.sin(((t - 0.4) / 0.3) * Math.PI)) * 3 * Math.max(0, 1 - (t - 0.4) / 0.4);
          const x = e.x + Math.cos(d.a) * dist, y = e.y + Math.sin(d.a) * dist - hop, r = d.r0 + fly * d.spin;
          const c = Math.cos(r), sn = Math.sin(r), L = d.len ?? 2.6, W = d.wid ?? 1.3;
          ctx.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3;
          ctx.fillStyle = d.color ?? '#e8b84a';
          ctx.beginPath();
          ctx.moveTo(x + c * L - sn * W, y + sn * L + c * W); ctx.lineTo(x - c * L - sn * W, y - sn * L + c * W);
          ctx.lineTo(x - c * L + sn * W, y - sn * L - c * W); ctx.lineTo(x + c * L + sn * W, y + sn * L - c * W);
          ctx.closePath(); ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }
        case 'streak': { // speed lines behind a dash (they ride along with the dasher, if known)
          const d = e.data, c = Math.cos(d.a), sn = Math.sin(d.a), L = d.len * (1 - t * 0.5);
          const px = d.ent ? d.ent.x : e.x, py = d.ent ? d.ent.y : e.y;
          ctx.globalAlpha = (1 - t) * 0.6;
          ctx.strokeStyle = d.color ?? '#ffffff'; ctx.lineCap = 'round'; ctx.lineWidth = 2.2 / cam.scale;
          ctx.beginPath();
          for (let i = -1; i <= 1; i++) {
            const ox = -sn * i * 7, oy = c * i * 7, back = 6 + Math.abs(i) * 6;
            ctx.moveTo(px + ox - c * back, py + oy - sn * back); ctx.lineTo(px + ox - c * (back + L), py + oy - sn * (back + L));
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        }
        case 'flash': { // muzzle flash: a hot core and a few spikes at the gun's tip (on the shooter, if known)
          const ent = e.data.ent, d = e.data.d ?? 20, a = ent ? ent.aim : e.data.a, big = e.data.big ? 1.45 : 1, k = (1 - t) * big;
          const cx = (ent ? ent.x : e.x) + Math.cos(a) * d, cy = (ent ? ent.y : e.y) + Math.sin(a) * d;
          ctx.globalAlpha = 1 - t * 0.6;
          ctx.fillStyle = '#ffb547';
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const aa = a + (i / 10) * TAU, l = (i % 2 ? 3 : i === 0 ? 13 : 7) * k + 1.5;
            ctx.lineTo(cx + Math.cos(aa) * l, cy + Math.sin(aa) * l);
          }
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#fff6c9';
          ctx.beginPath(); ctx.arc(cx, cy, 3.4 * k + 1, 0, TAU); ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }
        case 'mark': { // a danger zone that fills up until it hits (boulders, a burrowing boss)
          const d = e.data, inner = d.i ?? 0, blink = t > 0.75 && Math.sin(e.age * 40) > 0;
          ctx.globalAlpha = 0.18 + 0.12 * t;
          ctx.fillStyle = d.color ?? '#ff3b3b';
          ctx.beginPath(); ctx.arc(e.x, e.y, d.r, 0, TAU);
          if (inner) ctx.arc(e.x, e.y, inner, 0, TAU, true);
          ctx.fill('evenodd');
          ctx.globalAlpha = blink ? 1 : 0.85;
          ctx.strokeStyle = d.color ?? '#ff3b3b'; ctx.lineWidth = 3 / cam.scale;
          ctx.beginPath(); ctx.arc(e.x, e.y, d.r, 0, TAU); ctx.stroke();
          if (inner) { ctx.beginPath(); ctx.arc(e.x, e.y, inner, 0, TAU); ctx.stroke(); }
          ctx.globalAlpha = 0.35; // fills in towards the moment it lands
          ctx.beginPath(); ctx.arc(e.x, e.y, inner + (d.r - inner) * t, 0, TAU);
          if (inner) ctx.arc(e.x, e.y, inner, 0, TAU, true);
          ctx.fill('evenodd');
          if (d.b) { // a boulder falling in: its shadow grows, the rock drops at the end
            const k = t * t, rr = 10 + 12 * k;
            ctx.globalAlpha = 0.35 + 0.4 * k; ctx.fillStyle = '#1d2b3a';
            ctx.beginPath(); ctx.ellipse(e.x, e.y, rr, rr * 0.6, 0, 0, TAU); ctx.fill();
            ctx.globalAlpha = 1; ctx.fillStyle = '#8d8478'; ctx.strokeStyle = '#1d2b3a'; ctx.lineWidth = 2 / cam.scale;
            const hy = e.y - (1 - k) * 260;
            ctx.beginPath(); ctx.arc(e.x, hy, 16, 0, TAU); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#b3aa9c'; ctx.beginPath(); ctx.arc(e.x - 5, hy - 5, 5, 0, TAU); ctx.fill();
          }
          ctx.globalAlpha = 1;
          break;
        }
        case 'boom': this._boom(ctx, e, t); break;
        case 'dust': { // soft puffs rolling outwards (slams, collapsing buildings)
          const n = 7, R = e.data.r, ease = 1 - (1 - t) * (1 - t);
          ctx.globalAlpha = (1 - t) * 0.5;
          ctx.fillStyle = e.data.color ?? '#c9b48f';
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + (e.data.seed ?? 0), d = R * (0.25 + 0.6 * ease), rr = R * (0.16 + 0.14 * t);
            const px = e.x + Math.cos(a) * d, py = e.y + Math.sin(a) * d * 0.8;
            ctx.moveTo(px + rr, py); ctx.arc(px, py, rr, 0, TAU);
          }
          ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }
        case 'debris': { // chunks thrown out and tumbling (wood chips, stone bits, planks)
          const n = e.data.n ?? 6, sz = e.data.size ?? 3, ease = 1 - (1 - t) * (1 - t) * (1 - t);
          ctx.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3;
          ctx.fillStyle = e.data.color;
          ctx.strokeStyle = '#1d2b3a'; ctx.lineWidth = 1;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TAU + (e.data.seed ?? 0) * 1.7 + i * 0.5, d = (e.data.r ?? 26) * (0.35 + 0.65 * ((i * 37) % 10) / 10) * ease;
            const px = e.x + Math.cos(a) * d, py = e.y + Math.sin(a) * d - Math.sin(t * Math.PI) * 8, s2 = sz * (0.7 + ((i * 13) % 5) / 8);
            const c = Math.cos(t * 9 + i), sn = Math.sin(t * 9 + i);
            ctx.beginPath();
            ctx.moveTo(px + c * s2 - sn * s2 * 0.6, py + sn * s2 + c * s2 * 0.6);
            ctx.lineTo(px - c * s2 - sn * s2 * 0.6, py - sn * s2 + c * s2 * 0.6);
            ctx.lineTo(px - c * s2 + sn * s2 * 0.6, py - sn * s2 - c * s2 * 0.6);
            ctx.lineTo(px + c * s2 + sn * s2 * 0.6, py + sn * s2 - c * s2 * 0.6);
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
          ctx.globalAlpha = 1;
          break;
        }
        default: break;
      }
    }
  }

  /** Explosion: a puffy outlined fireball over a white pop, then a shock ring and rising smoke. */
  _boom(ctx, e, t) {
    const R = e.data.r, ease = 1 - (1 - t) * (1 - t), x = e.x, y = e.y;
    ctx.globalAlpha = Math.max(0, 0.6 * (1 - t)); // smoke outlives the fire
    ctx.fillStyle = '#4e4a55';
    puffs(ctx, x, y - t * 16, 6, R * (0.22 + 0.5 * ease), R * (0.16 + 0.2 * t), 0.4);
    ctx.fill();
    if (t < 0.55) { // fireball: an orange cloud with a yellow heart, outlined like everything else
      // it shrinks away rather than fading: a see-through cloud would show the outlines inside it
      const k = t / 0.55, d = R * (0.12 + 0.2 * Math.sqrt(k)), rr = R * (0.24 + 0.14 * Math.sqrt(k)) * (k < 0.5 ? 1 : 1 - (k - 0.5) * 1.8);
      ctx.globalAlpha = 1;
      ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#1d2b3a';
      puffs(ctx, x, y, 7, d, rr, 0); ctx.stroke();
      ctx.fillStyle = '#ff7a2a'; ctx.fill();
      ctx.fillStyle = '#ffc93d'; puffs(ctx, x - R * 0.04, y - R * 0.05, 5, d * 0.55, rr * 0.62, 0.6); ctx.fill();
      ctx.fillStyle = '#fff4c2'; ctx.beginPath(); ctx.arc(x - R * 0.06, y - R * 0.08, rr * 0.45 * (1 - k), 0, TAU); ctx.fill();
    }
    if (t < 0.14) { ctx.globalAlpha = 1 - t / 0.14; ctx.fillStyle = '#fffbe6'; ctx.beginPath(); ctx.arc(x, y, R * (0.5 + t * 2), 0, TAU); ctx.fill(); }
    ctx.globalAlpha = (1 - t) * 0.9; // shock ring
    ctx.strokeStyle = '#fff1c4'; ctx.lineWidth = Math.max(1, 5 * (1 - t));
    ctx.beginPath(); ctx.arc(x, y, R * (0.35 + 0.85 * ease), 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/** A ring of `n` circles as one path (fill = their union; stroke then fill = an outlined cloud). */
function puffs(ctx, x, y, n, d, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU, rr = r * (0.8 + 0.25 * ((i * 7) % 3) / 2);
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.85;
    ctx.moveTo(px + rr, py); ctx.arc(px, py, rr, 0, TAU);
  }
  ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU);
}
