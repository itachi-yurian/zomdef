import { DROP, DROPS, PET, petInfo } from '@zd/shared';
import { HOVER } from './art/pets.js';

const TAU = Math.PI * 2;
const wrap = (a) => a - Math.round(a / TAU) * TAU;
const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const RES_COLOR = { wood: '#e8b36a', stone: '#dfe6ee', iron: '#ffb067', gold: '#ffd34d', medkit: '#7bd957' };

/**
 * The pets of all players and the loot on the ground, as you see them. The server only says "fetch this" and "bite
 * that"; how a pet gets there, trots after its owner, sits down or hops over a wall happens here, on every screen for itself.
 */
export class Companions {
  constructor(game) {
    this.g = game;
    this.on = game.init.mode !== 'bomb';
    this.pets = new Map(); // player id -> pet
    this.drops = new Map(); // id -> piece of loot
    this._at = { x: 0, y: 0 };
    this.fill(game.init.drops);
  }

  // ---- messages from the server ---------------------------------------------------------------------
  /** What lies around when we join (again): [id, kind, x, y, seconds left]. */
  fill(rows) {
    this.drops.clear();
    for (const [id, d, x, y, left] of rows ?? []) this.drops.set(id, { id, d, x, y, born: -9, until: this.g.time + left, by: null });
  }

  /** A zombie left something behind. */
  drop(e) {
    if (!DROPS[e.d]) return;
    this.drops.set(e.id, { id: e.id, d: e.d, x: e.x, y: e.y, born: this.g.time, until: this.g.time + DROP.seconds, by: null });
    if (this.g.fx.near(e.x, e.y)) { this.g.effects.stars(e.x, e.y, 4, '#fff1c9', { r: 10, up: 40, s: 5, life: 0.6 }); this.g.audio.at('drop', e.x, e.y, 0.7); }
  }

  /** A pet is off to fetch something; it is back after `t` seconds. */
  go(e) {
    const q = this.pets.get(e.p), d = this.drops.get(e.d);
    if (!q?.shown || !d) return;
    d.until = Infinity;
    q.job = { d, t: 0, T: e.t, x: q.x, y: q.y };
    q.sit = 0;
    this.g.audio.at(q.dog ? 'pet_yip' : 'pet_chirp', q.x, q.y, e.p === this.g.me ? 1 : 0.45);
  }

  /** A pet goes for a zombie. */
  strike(e) {
    const q = this.pets.get(e.p);
    if (!q?.shown || q.job?.d) return;
    q.job = { z: e.z, zx: e.x, zy: e.y, t: 0, x: q.x, y: q.y, hit: false };
    q.sit = 0;
    if (!q.dog) return; // (a drone is heard when its spark flies)
    const bark = this.g.time - q.barked > 6; // it barks when a fight starts, and snarls from then on
    if (bark) q.barked = this.g.time;
    this.g.audio.at(bark ? 'pet_bark' : 'pet_growl', q.x, q.y, e.p === this.g.me ? 1 : 0.5);
  }

  /** Loot is gone: taken by `p` (or its pet), or it lay there for too long. */
  gone(e) {
    const g = this.g, d = this.drops.get(e.id);
    if (!d) return;
    this.drops.delete(e.id);
    const who = e.p ? g.entities.get(e.p) : null, mine = e.p === g.me, q = d.by, x = q?.x ?? d.x, y = q?.y ?? d.y;
    if (!g.fx.near(x, y)) return;
    if (!who) { g.effects.puff(d.x, d.y, { kind: 'smoke', s: 0.3, z: 6, life: 0.4, a: 0.5 }); return; }
    const icon = DROPS[d.d].icon;
    if (!g.effects.low) g.effects.parts.add('icon', x, y, { an: icon, z: q ? (q.dog ? 10 : HOVER) : 8, vx: 0, vy: 0, vz: 130, s: 15, life: 0.8, to: who });
    if (mine) {
      const col = RES_COLOR[e.r] ?? '#c7e0ff';
      g.effects.add('num', who.x, who.y - 18, 1.2, { text: `+${e.n}`, color: col, size: 13, icon: RES_COLOR[e.r] ? icon : `ammo_${e.r}` });
      if (e.r === 'medkit') g.effects.wisps(who.x, who.y, 6, '#7bd957', { r: 12 });
    }
    g.audio.at('pickup', x, y, mine ? 0.8 : 0.3);
  }

  // ---- every frame -----------------------------------------------------------------------------------
  update(dt) {
    if (!this.on) return;
    for (const p of this.g.drawPlayers) this._pet(p, dt);
    for (const id of this.pets.keys()) if (!this.g.entities.has(id)) this.pets.delete(id);
    for (const d of this.drops.values()) if (this.g.time > d.until + 3) this.drops.delete(d.id); // (its last message got lost)
  }

  _pet(p, dt) {
    const it = petInfo(p.pet), here = it && p.state < 2 && !p.zombie, g = this.g;
    let q = this.pets.get(p.id);
    if (!here) { // no pet, or its owner is dead or turned: it waits out of sight
      if (q?.shown) { q.shown = false; if (q.job?.d) q.job.d.by = null; q.job = null; this._poof(q); }
      return;
    }
    if (!q) {
      const side = p.id.charCodeAt(p.id.length - 1) % 2 ? 1 : -1;
      this.pets.set(p.id, (q = { pet: it.id, dog: it.body === 'dog', owner: p, side, x: p.x, y: p.y, vx: 0, vy: 0, z: 0, aim: p.aim, way: p.aim, gait: 0, moving: false, bite: 0, lean: 0, sit: 0, t: Math.random() * 9, job: null, over: false, stuck: 0, barked: -9, shown: false, inside: false, px: p.x, py: p.y }));
    }
    q.owner = p;
    q.t += dt;
    if (q.bite > 0) q.bite = Math.max(0, q.bite - dt / 0.3);
    const wheels = !!p.vehicle || p.seated;
    // which way its owner goes; its place is behind them, a little to one side
    const mx = p.x - q.px, my = p.y - q.py, step = Math.hypot(mx, my);
    q.px = p.x; q.py = p.y;
    if (step > 0.4 && step < 60) q.way += wrap(Math.atan2(my, mx) - q.way) * Math.min(1, dt * 6);
    const back = q.way + Math.PI + q.side * 0.75, R = q.dog ? 34 : 38, sy = p.y + Math.sin(back) * R * 0.9;
    let sx = p.x + Math.cos(back) * R;
    if (!q.dog && sy < p.y + 8 && Math.abs(sx - p.x) < 44) sx = p.x + (sx < p.x ? -44 : 44); // beside the name, not in front of it
    if (!q.shown || step >= 60 || Math.hypot(sx - q.x, sy - q.y) > 520) { // first seen, or its owner is suddenly somewhere else
      if (q.job?.d) q.job.d.by = null;
      const was = q.shown;
      Object.assign(q, { shown: true, x: sx, y: sy, vx: 0, vy: 0, z: 0, job: null, over: true });
      if (was || g.time > 2) this._poof(q);
    }
    q.inside = q.dog && wheels; // the dog has jumped in; a drone flies along above
    if (q.inside) { q.x = p.x; q.y = p.y; q.job = null; q.over = true; return; }
    const x0 = q.x, y0 = q.y;
    if (q.job?.d) this._fetch(q, dt, sx, sy);
    else if (q.job) this._bite(q, dt);
    else this._follow(q, p, dt, sx, sy);
    const dx = q.x - x0, dy = q.y - y0, moved = Math.hypot(dx, dy), pace = dt > 0 ? moved / dt : 0;
    q.moving = pace > 16;
    q.gait = (q.gait + moved / 52) % 1;
    if (q.moving) { if (!(q.job?.z !== undefined && !q.dog)) q.aim += wrap(Math.atan2(dy, dx) - q.aim) * Math.min(1, dt * 14); q.sit = 0; } else q.sit += dt;
    if (!q.dog) q.lean += (Math.max(-0.22, Math.min(0.22, (dx / Math.max(dt, 1e-3)) / 900)) - q.lean) * Math.min(1, dt * 8);
    // whatever is in its way: the dog hops over it
    const up = q.dog && (q.over || q.job) && g.cw.move.circleBlocked(q.x, q.y, 6) ? 24 : 0;
    q.z += (up - q.z) * Math.min(1, dt * (up ? 16 : 9));
  }

  /** Trot after the owner; stop and sit when they stand still. */
  _follow(q, p, dt, sx, sy) {
    const dx = sx - q.x, dy = sy - q.y, far = Math.hypot(dx, dy), idle = far < (q.moving ? 8 : 26);
    const pace = idle ? 0 : Math.min(q.dog ? 440 : 470, far * 6.5), k = Math.min(1, dt * 11);
    q.vx += ((far ? dx / far : 0) * pace - q.vx) * k;
    q.vy += ((far ? dy / far : 0) * pace - q.vy) * k;
    const nx = q.x + q.vx * dt, ny = q.y + q.vy * dt;
    if (q.dog && !q.over) {
      this.g.cw.move.resolveCircle(nx, ny, 8, this._at);
      const got = Math.hypot(this._at.x - q.x, this._at.y - q.y);
      q.stuck = pace > 60 && got < pace * dt * 0.35 ? q.stuck + dt : 0;
      q.x = this._at.x; q.y = this._at.y;
      if (q.stuck > 0.3) { q.over = true; q.stuck = 0; } // no way around: over it
    } else {
      q.x = nx; q.y = ny;
      if (q.over && far < 44 && !this.g.cw.move.circleBlocked(q.x, q.y, 8)) q.over = false;
    }
    if (!q.moving && q.sit > (q.dog ? 0.7 : 0.1)) q.aim += wrap(p.aim - q.aim) * Math.min(1, dt * (q.dog ? 3 : 6)); // it looks where you look
  }

  /** There and back again, exactly as long as the server says. */
  _fetch(q, dt, sx, sy) {
    const j = q.job, d = j.d, there = (j.T - 0.2) / 2;
    j.t += dt;
    if (j.t < there) { const k = ease(j.t / there); q.x = j.x + (d.x - j.x) * k; q.y = j.y + (d.y - j.y) * k; return; }
    if (!d.by && this.drops.has(d.id)) { d.by = q; if (q.dog) q.bite = 0.6; }
    const k = ease((j.t - there - 0.1) / (j.T - there - 0.1));
    q.x = d.x + (sx - d.x) * k; q.y = d.y + (sy - d.y) * k;
    if (j.t >= j.T) { q.job = null; q.over = true; q.vx = q.vy = 0; }
  }

  /** The dog jumps at the zombie and snaps; the drone darts up to it and lets a spark fly. */
  _bite(q, dt) {
    const j = q.job, z = this.g.zombies.get(j.z), g = this.g;
    j.t += dt;
    if (z && !z.dead) { j.zx = z.x; j.zy = z.y; }
    if (Math.hypot(j.zx - q.x, j.zy - q.y) > PET.reach * 2.4) { q.job = null; return; }
    const at = PET.strikeDelay - 0.06, a = Math.atan2(j.zy - j.y, j.zx - j.x), way = Math.max(0, Math.hypot(j.zx - j.x, j.zy - j.y) - (q.dog ? 17 : 66)) * ease(j.t / at);
    q.x = j.x + Math.cos(a) * way; q.y = j.y + Math.sin(a) * way;
    if (q.dog) {
      if (!j.hit && j.t >= at - 0.08) { j.hit = true; q.bite = 1; }
      if (j.t > at + 0.24) { q.job = null; q.over = true; q.vx = q.vy = 0; }
      return;
    }
    q.aim += wrap(Math.atan2(j.zy - 12 - (q.y - HOVER), j.zx - q.x) - q.aim) * Math.min(1, dt * 18);
    if (!j.hit && j.t >= at) {
      j.hit = true; q.bite = 1;
      if (g.fx.near(q.x, q.y)) {
        g.effects.bolt(q.x, q.y, j.zx, j.zy, { z: HOVER - 4, z2: 14, w: 0.42, ttl: 0.16, arms: 1 });
        g.effects.sparks(j.zx, j.zy, 4, '#7be8ff', { v: 120, life: 0.3 });
        g.fx.light(q.x, q.y - HOVER, 70, '#7be8ff', 0.12);
        g.audio.at('pet_zap', q.x, q.y, q.owner.id === g.me ? 1 : 0.5);
      }
    }
    if (j.t > at + 0.22) { q.job = null; q.vx = q.vy = 0; }
  }

  _poof(q) { if (this.g.fx.near(q.x, q.y)) for (let i = 0; i < 3; i++) this.g.effects.puff(q.x + (i - 1) * 7, q.y, { kind: 'smoke', s: 0.32, z: q.dog ? 8 : HOVER, life: 0.4, a: 0.7 }); }

  // ---- drawing -----------------------------------------------------------------------------------------
  /** Everything in view, for the renderer's list (7 = a pet, 8 = loot). */
  gather(list, camera) {
    for (const q of this.pets.values()) if (q.shown && !q.inside && camera.sees(q.x, q.y, 60)) { q._k = 7; q.sortY = q.y + (q.z > 4 ? 16 : 0); list.push(q); }
    for (const d of this.drops.values()) if (camera.sees(d.x, d.y, 40)) { d._k = 8; d.sortY = d.y; if (!d.by) list.push(d); else d.by.has = d; }
  }
}
