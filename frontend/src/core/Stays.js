import { CLASSES } from '@zd/shared';

const TAU = Math.PI * 2;
const MINI = CLASSES.engineer.move;
const wrap = (a) => a - Math.round(a / TAU) * TAU;
const rnd = (a, b) => a + Math.random() * (b - a);
const FALL = 0.24; // seconds until a mini turret has landed (as in its sound)

/**
 * What special moves leave in the world for a while (see shared/classes): the healing circles of Medics and the
 * mini turrets of Engineers. The server says where one is and how long it lasts, and when it is gone; how it looks
 * in between, and which zombie a mini turret turns to, is worked out here.
 */
export class Stays {
  constructor(game) {
    this.g = game;
    this.list = new Map(); // id -> {id, k: 'heal' | 'mini', x, y, r, by, life, born, until, …}
    this.fill(game.init.stays);
  }

  // ---- messages from the server ---------------------------------------------------------------------
  /** What is there when we join (again). */
  fill(rows) {
    this.list.clear();
    for (const s of rows ?? []) this._put(s, -9);
  }

  _put(s, born) {
    const { time } = this.g, q = { ...s, born, until: time + s.t, life: s.l ?? s.t, aim: s.a ?? 0, aimT: s.a ?? 0, fired: -9, landed: born < 0 };
    this.list.set(s.id, q);
    return q;
  }

  add(s) { this._put(s, this.g.time); }

  /** How far the newest circle of this player reaches (0: there is none). */
  reach(by) { let r = 0; for (const q of this.list.values()) if (q.k === 'heal' && q.by === by) ({ r } = q); return r; }

  /** It is over: the circle fades, the turret falls to pieces. */
  end(id) {
    const q = this.list.get(id), { effects: fx, audio } = this.g;
    if (!q) return;
    this.list.delete(id);
    if (!this.g.fx.near(q.x, q.y)) return;
    if (q.k === 'heal') { fx.add('ring', q.x, q.y, 0.5, { color: '#8dffb0', r: q.r }); return; }
    audio.at('fall_tech', q.x, q.y, 0.45, { rate: 1.35 });
    fx.chips(q.x, q.y, 'metal', 7, { v: 90, up: 190, s: 0.8 });
    fx.dust(q.x, q.y, 20, { ttl: 0.5 });
    fx.smoke(q.x, q.y, { s: 0.4, z: 10 });
  }

  // ---- every frame -----------------------------------------------------------------------------------
  update(dt) {
    const { time } = this.g;
    for (const q of this.list.values()) {
      if (time > q.until + 2) this.list.delete(q.id); // (its last message got lost)
      else if (q.k === 'heal') this._circle(q, dt); else this._turret(q, dt);
    }
  }

  /** Little crosses rise from the ground, and from everybody it heals. A walking one (`f`) is where its owner is, while they are on their feet. */
  _circle(q, dt) {
    const g = this.g, fx = g.effects, by = q.f ? g.entities.get(q.by) : null;
    if (by && by.state === 0 && !by.zombie) { q.x = by.x; q.y = by.y; }
    q.beat = (q.beat ?? 0) + dt;
    if (q.beat < 0.16) return;
    q.beat %= 0.16;
    if (fx.low || !g.fx.near(q.x, q.y)) return;
    const plus = (x, y, s) => fx.parts.add('plus', x, y, { z: rnd(0, 6), vz: rnd(26, 50), c: '#8df08a', s });
    const a = rnd(0, TAU), r = q.r * Math.sqrt(Math.random()) * 0.94;
    if (Math.random() < 0.3 + fx.q * 0.5) plus(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r, rnd(3, 4.4));
    for (const p of [...g.drawPlayers, ...g.humans]) {
      const hurt = p.human ? p.hpPct < 100 : p.hp < p.maxHp;
      if (p.state === 0 && !p.zombie && hurt && Math.hypot(p.x - q.x, p.y - q.y) < q.r + 12 && Math.random() < 0.55) plus(p.x + rnd(-13, 13), p.y + rnd(-8, 4), rnd(3.6, 5));
    }
  }

  /** It drops from the sky, then turns to the nearest zombie (the server does the shooting). */
  _turret(q, dt) {
    const g = this.g;
    if (!q.landed && g.time - q.born >= FALL) {
      q.landed = true; // (heard in the sound of the move)
      if (g.fx.near(q.x, q.y)) { g.effects.dust(q.x, q.y + 3, 30, { ttl: 0.6 }); g.effects.sparks(q.x, q.y, 7, ['#ffffff', '#ffd98a'], { v: 160, up: 140 }); g.fx.shakeAt(q.x, q.y, 0.14); }
    }
    let best = null, bd = MINI.range * MINI.range;
    for (const z of g.zombies.values()) { if (z.dead) continue; const d = (z.x - q.x) ** 2 + (z.y - q.y) ** 2; if (d < bd) { bd = d; best = z; } }
    if (best) q.aimT = Math.atan2(best.y - q.y, best.x - q.x);
    q.aim += wrap(q.aimT - q.aim) * Math.min(1, dt * 14);
  }

  /** The mini turret whose bullet has just appeared at (x, y) on its way `a`: it kicks back. Null if it was not one of them. */
  shooter(x, y, a) {
    const c = Math.cos(a), s = Math.sin(a);
    for (const q of this.list.values()) {
      if (q.k !== 'mini') continue;
      const dx = x - q.x, dy = y - q.y, along = dx * c + dy * s;
      if (along < 4 || along > 90 || Math.abs(dy * c - dx * s) > 7) continue;
      q.fired = this.g.time; q.aim = q.aimT = a;
      return q;
    }
    return null;
  }

  // ---- drawing -----------------------------------------------------------------------------------------
  /** The mini turrets in view, for the renderer's list (9 = a mini turret). */
  gather(list, camera) {
    const { time } = this.g;
    for (const q of this.list.values()) if (q.k === 'mini' && camera.sees(q.x, q.y, 60)) { q._k = 9; q.sortY = q.y; q.up = q.landed ? 0 : 150 * (1 - Math.min(1, (time - q.born) / FALL)) ** 1.6; list.push(q); }
  }
}
