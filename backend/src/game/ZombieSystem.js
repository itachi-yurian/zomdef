import { ZOMBIES, ZOMBIE_BY_ID, BOSS_VARIANTS, BOSS_ABILITY, PLAYER, TILE_SIZE, SOLID_KINDS, BURN, PONDS, pondKind, pondTiles } from '@zd/shared';
import { FlowField, buildBlockedTiles } from './FlowField.js';
import { Pockets } from './Pockets.js';

/** On a big map the last zombies of a wave come after you from this far; whoever is further away leaves them the crystal. */
const HUNT = 2600;
const FIELD_AROUND = 40; // tiles around a player the way to them is known, wherever they are

/** Distance from a point to an axis-aligned collider (rect or circle), 0 if inside. */
function colliderDist(c, x, y) {
  if (c.w !== undefined) {
    const nx = Math.max(c.x - c.w / 2, Math.min(x, c.x + c.w / 2)), ny = Math.max(c.y - c.h / 2, Math.min(y, c.y + c.h / 2));
    return Math.hypot(x - nx, y - ny);
  }
  return Math.max(0, Math.hypot(x - c.x, y - c.y) - c.r);
}

/**
 * All zombie behaviour: target selection, navigation (shared flow fields, NOT per-zombie
 * pathfinding), attacks, exploders and boss abilities.
 */
export class ZombieSystem {
  constructor(room) {
    this.room = room;
    this.n = room.map.n; // tiles on each side of the map
    this.size = room.map.size;
    this.hunting = room.map.landing ? HUNT : Infinity;
    this.flow = new FlowField(this.n);
    this.blocked = buildBlockedTiles(room.map, SOLID_KINDS);
    this.pockets = new Pockets(room.move, this.blocked);
    this.pond = pondTiles(room.map); // (close enough for zombies)
    this.pondKind = pondKind(room.map);
    this.fields = new Map(); // key -> {dist, ox, oy (see FlowField), near, goalKey, version, tick}
    this.tmp = { x: 0, y: 0 };
    this.tmp2 = { x: 0, y: 0 };
    this._contactB = null;
    this._contactD = 0;
    this._cz = null;
    this.onContact = (c) => { // reused callback: no closure allocation per zombie per tick
      if (typeof c.id !== 'string') return;
      const b = this.room.buildings.byCollider.get(c.id);
      if (!b) return;
      const d = colliderDist(c, this._cz.x, this._cz.y);
      if (d < this._contactD) { this._contactD = d; this._contactB = b; }
    };
    this.stats = { fieldComputes: 0 };
    this.blasts = []; // {z, x, y, r, t, dmg, bDmg}: delayed hits (boulders)
    this.clouds = []; // {z, x, y, r, t, next}: poison gas a Hazmat left behind
  }

  spawn(type, team, x, y, { hpMult = 1, dmgMult = 1, variant = 0 } = {}) {
    const room = this.room;
    const T = ZOMBIES[type];
    const pos = { x, y };
    room.move.resolveCircle(x, y, T.radius, pos);
    const z = {
      id: room.nextId(), type, team, x: pos.x, y: pos.y, radius: T.radius,
      maxHp: T.hp * hpMult, hp: T.hp * hpMult, dmgMult, aim: 0, state: 0,
      cd: 0.5, retarget: 0, tp: null, blocked: false, stuck: 0, fieldMode: 0,
      slowUntil: 0, slowMult: 1, hasteUntil: 0, hasteMult: 1, fuse: 0, windup: 0, charge: 0, chargeDir: 0, chargeSpeed: 0, leapHit: false, dead: false,
      los: false, burst: 0, dig: 0, under: 0, ux: 0, uy: 0, windKind: null, down: 0, risen: false, lavaAt: 0,
      variant, ab: {}, spawnedAt: room.time,
      wx: pos.x, wy: pos.y, wt: 0, strikes: 0, busyAt: 0, hunt: false, // stuck watchdog + straggler hunting
      kx: 0, ky: 0, stagger: 0, lastHitA: 0, lastHand: null, // knockback velocity, stagger time, last hit (direction, by whose hand)
    };
    if (type === 'boss') for (const a of BOSS_VARIANTS[variant].abilities) z.ab[a] = BOSS_ABILITY[a].cooldown * 0.6;
    if (T.scream) z.ab.scream = T.scream.cooldown * 0.3;
    if (T.leap) z.ab.leap = T.leap.cooldown * 0.5;
    if (T.dig) z.ab.dig = 0;
    room.zombies.set(z.id, z);
    room.teamCount.set(team, (room.teamCount.get(team) ?? 0) + 1);
    return z;
  }

  // ---- navigation ------------------------------------------------------------
  tileOf(x, y) { const n = this.n; return Math.max(0, Math.min(n - 1, Math.floor(y / TILE_SIZE))) * n + Math.max(0, Math.min(n - 1, Math.floor(x / TILE_SIZE))); }

  /** The way to a player (`tp`) or to the core of a team: `dist`, how far every tile is, and `near` for the last bit into a gap (Pockets). */
  _field(key, goalKey, tp, team) {
    const room = this.room;
    let f = this.fields.get(key);
    const age = f ? room.tick_n - f.tick : Infinity;
    const stale = !f || ((f.goalKey !== goalKey || f.version !== room.buildings.version) && age >= 10) || age >= 60;
    if (stale) {
      const goal = tp ? this.pockets.goals(tp.x, tp.y) : null, tiles = goal ? goal.tiles : this._coreTiles(team);
      if (!tiles) return null;
      f = { ...this.flow.field(this.blocked, room.buildings.navCost(), tiles, tp ? FIELD_AROUND : 0, f), near: goal?.near ?? null, goalKey, version: room.buildings.version, tick: room.tick_n };
      this.fields.set(key, f);
      this.stats.fieldComputes++;
    }
    return f;
  }

  _coreTiles(team) {
    const core = this.room.buildings.coreOf(team);
    if (!core) return null;
    const out = [];
    for (let j = 0; j < core.h; j++) for (let i = 0; i < core.w; i++) out.push((core.ty + j) * this.n + core.tx + i);
    return out;
  }

  dropTeamFields(team) { for (const k of [...this.fields.keys()]) if (k === `core:${team}`) this.fields.delete(k); }

  // ---- per tick ----------------------------------------------------------------
  update(dt) {
    const room = this.room;
    for (let i = this.blasts.length - 1; i >= 0; i--) { // boulders in the air
      const b = this.blasts[i];
      if ((b.t -= dt) > 0) continue;
      this.blasts.splice(i, 1);
      this._areaDamage(b.z, b.x, b.y, b.r, b.dmg, b.bDmg);
    }
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      if ((c.t -= dt) <= 0) { this.clouds.splice(i, 1); continue; }
      if ((c.next -= dt) > 0) continue;
      const G = ZOMBIES[c.z.type].gas;
      c.next += G.every;
      this._near(c.z, c.x, c.y, c.r, (t) => { if (t.isAlly) room.survivors.damage(t, G.dmg * c.z.dmgMult); else room.combat.damagePlayer(t, G.dmg * c.z.dmgMult, null); });
    }
    for (const z of room.zombies.values()) {
      if (z.dead) continue;
      if (z.kx || z.ky) this._knockback(z, dt);
      if (this.pondKind === 'lava' && this._inLava(z)) continue;
      if (z.stagger > 0) z.stagger -= dt;
      this._think(z, dt);
      if (!z.dead) this._watchdog(z, dt);
    }
  }

  /** Lava burns zombies, too, except bosses and those who come from there. Returns whether that was its end. */
  _inLava(z) {
    const T = ZOMBIES[z.type], room = this.room;
    if (T.fire || z.type === 'boss' || z.under > 0 || room.time < z.lavaAt || !this.pond[this.tileOf(z.x, z.y)]) return false;
    z.lavaAt = room.time + PONDS.lava.every;
    if ((z.hp -= z.maxHp * PONDS.lava.zombies) <= 0) room.killZombie(z, null);
    return z.dead;
  }

  /** A Drowned goes down for the first time: into the mud, and it gets up again unless somebody finishes it there. False: that was too much for it. */
  fall(z, R) {
    z.risen = true;
    z.hp += z.maxHp * R.hp; // (what a mighty blow did beyond killing it counts)
    if (z.hp <= 0) return false;
    z.down = R.wait;
    z.charge = 0;
    this.room.fx('fall', z.x, z.y, { z: z.id, t: R.wait, a: Math.round((z.lastHitA ?? 0) * 100) / 100 });
    return true;
  }

  /** A shoved zombie slides back (walls stop it); the shove fades out over a few ticks. */
  _knockback(z, dt) {
    if (z.under > 0) { z.kx = z.ky = 0; return; }
    const decay = Math.exp(-14 * dt), f = (1 - decay) / 14; // distance covered this tick by a velocity fading like exp(-14t)
    this.room.move.resolveCircle(z.x + z.kx * f, z.y + z.ky * f, z.radius, this.tmp2);
    z.x = this.tmp2.x; z.y = this.tmp2.y;
    z.kx *= decay; z.ky *= decay;
    if (z.kx * z.kx + z.ky * z.ky < 64) z.kx = z.ky = 0;
  }

  /**
   * A zombie that hasn't really moved for ~15 s while not fighting is stuck (wedged in a corner,
   * lost far away...). It is put back into play: near its target, out of walls. This keeps a
   * wave from hanging on one zombie nobody can find.
   */
  _watchdog(z, dt) {
    z.wt += dt;
    if (z.wt < 5) return;
    z.wt = 0;
    const moved = Math.hypot(z.x - z.wx, z.y - z.wy);
    z.wx = z.x; z.wy = z.y;
    const busy = this.room.time - z.busyAt < 4;
    if (moved < 28 && !busy) z.strikes++; else z.strikes = 0;
    if (z.strikes >= 3) { z.strikes = 0; this.unstick(z); }
  }

  /**
   * Moves a zombie to a free spot 350-550 units from its target (the nearest player it would hunt, else the base).
   * `close`: right next to it, with nothing in between.
   */
  unstick(z, close = false) {
    const room = this.room;
    let goal = null, bd = this.hunting;
    for (const p of room.players.values()) {
      if (!this.preys(z, p)) continue;
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      if (d < bd) { bd = d; goal = p; }
    }
    goal ??= room.buildings.coreOf(z.team);
    if (!goal) return false;
    const base = Math.atan2(z.y - goal.y, z.x - goal.x);
    const pos = { x: 0, y: 0 };
    for (let i = 0; i < 24; i++) {
      const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 12);
      const r = close ? 150 + (i % 3) * 40 : 350 + (i % 3) * 100;
      const x = goal.x + Math.cos(a) * r, y = goal.y + Math.sin(a) * r;
      if (x < 60 || y < 60 || x > this.size - 60 || y > this.size - 60) continue;
      if (room.move.circleBlocked(x, y, z.radius + 6)) continue;
      room.move.resolveCircle(x, y, z.radius, pos);
      if (this.pockets.inside(pos.x, pos.y) || (close && !room.lineClear(pos.x, pos.y, goal.x, goal.y))) continue;
      z.x = pos.x; z.y = pos.y; z.wx = z.x; z.wy = z.y;
      z.fieldMode = 0; z.charge = 0; z.retarget = 0; z.blocked = false;
      room.fx('zport', z.x, z.y, { z: z.id });
      return true;
    }
    return false;
  }

  /** Players a zombie goes after: living humans of its team (team '*' hunts everybody). Turned players are left alone. */
  preys(z, p) { return p.alive && !p.zombie && (z.team === '*' || p.team === z.team); }

  /** A Tank behind the shield, close by: this one has their attention, whoever else is around. */
  _lured(z, p) {
    return p.move === 'tank' && p.alive && (this.preys(z, p) || !this.room.rules.pvp) && Math.hypot(p.x - z.x, p.y - z.y) < p.ownMove.taunt;
  }

  /** Closest player (or survivor) of the zombie's team within its aggro range. */
  _pickTarget(z, T) {
    const room = this.room;
    let best = null, bs = Infinity;
    const consider = (p) => {
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      if (d > (z.hunt ? this.hunting : T.aggro)) return; // the last zombies of a wave hunt you from anywhere
      const score = T.prefersWeak ? d * (0.4 + p.health / p.maxHealth) : d;
      if (score < bs) { bs = score; best = p; }
    };
    for (const p of room.players.values()) {
      if (this._lured(z, p)) { z.tp = p; return; }
      if (this.preys(z, p)) consider(p);
    }
    if (z.team !== '*') room.survivors.forEachAlive(z.team, consider);
    z.tp = best;
  }

  /** Everybody this zombie would go for (players, survivors) in a circle. */
  _near(z, x, y, r, fn) {
    for (const p of this.room.players.values()) if (this.preys(z, p) && Math.hypot(p.x - x, p.y - y) < r + PLAYER.radius) fn(p);
    if (z.team !== '*') this.room.survivors.forEachAlive(z.team, (s) => { if (Math.hypot(s.x - x, s.y - y) < r + 12) fn(s); });
  }

  /** What a world's special zombie leaves behind when it is killed: a burst of cold or fire, or a cloud of poison gas. */
  lastBreath(z, T) {
    const room = this.room;
    if (T.chill) {
      room.fx('frostburst', z.x, z.y, { r: T.chill.radius });
      this._near(z, z.x, z.y, T.chill.radius, (t) => { if (!t.isAlly) room.chill(t); });
    }
    if (T.fire) {
      room.fx('fireburst', z.x, z.y, { r: T.fire.radius });
      this._near(z, z.x, z.y, T.fire.radius, (t) => { if (!t.isAlly) room.ignite(t, BURN.dmg * z.dmgMult); });
    }
    if (T.gas) {
      this.clouds.push({ z, x: z.x, y: z.y, r: T.gas.radius, t: T.gas.seconds, next: 0.6 });
      room.fx('gas', z.x, z.y, { r: T.gas.radius, t: T.gas.seconds });
    }
  }

  /** Slow a zombie down to `mult` of its speed for a while. A slow that is stronger already stays. */
  slow(z, mult, seconds) {
    const now = this.room.time;
    if (z.type === 'boss') mult = (1 + mult) / 2; // (bosses shrug off half of it)
    if (!(z.slowUntil > now && z.slowMult < mult)) z.slowMult = mult;
    z.slowUntil = Math.max(z.slowUntil, now + seconds);
  }

  /** Damage a target that may be a player or a survivor. A zombie's bite can infect a player. */
  _hurt(t, amount, z = null) {
    if (t.isAlly) { this.room.survivors.damage(t, amount); return; }
    this.room.combat.damagePlayer(t, amount, null);
    if (z && t.move === 'tank') this.room.combat.damageZombie(z, t.ownMove.thorns * t.dmgMult, t.id, Math.atan2(t.y - z.y, t.x - z.x), { kb: 26 }); // it bites into the shield
    if (z && ZOMBIES[z.type].chill) this.room.chill(t);
    if (z && ZOMBIES[z.type].fire) this.room.ignite(t, BURN.dmg * z.dmgMult);
    if (z && !ZOMBIES[z.type].human && z.type !== 'boss') this.room.maybeInfect(t);
  }

  _think(z, dt) {
    const room = this.room, T = ZOMBIES[z.type];
    z.cd -= dt;
    z.state = 0;
    if (z.fuse > 0) { // exploder: committed, warns visibly, then detonates
      z.state = 2;
      z.fuse -= dt;
      if (z.fuse <= 0) this._explode(z, T);
      return;
    }
    if (z.windup > 0) {
      z.state = z.windKind === 'nova' ? 7 : 3;
      z.windup -= dt;
      if (z.windup <= 0) { if (z.windKind === 'nova') this._nova(z); else this._slam(z); z.windKind = null; }
      return;
    }
    if (z.down > 0) { // lying in the mud
      z.state = 9;
      z.busyAt = room.time;
      if ((z.down -= dt) <= 0) { z.state = 0; z.hasteUntil = room.time + 2.5; z.hasteMult = 1.35; room.fx('rise', z.x, z.y, { z: z.id }); }
      return;
    }
    if (z.dig > 0 || z.under > 0) { this._burrowing(z, dt, T.dig ?? BOSS_ABILITY.burrow); return; }
    if (T.dig) z.ab.dig -= dt;
    if (--z.retarget <= 0) { z.retarget = 8 + (z.id % 5); this._pickTarget(z, T); }
    if (z.tp && !z.tp.alive) z.tp = null;
    const dm = z.dmgMult;
    const tp = z.tp;
    const dToP = tp ? Math.hypot(tp.x - z.x, tp.y - z.y) : Infinity;

    if (z.type === 'boss') this._bossAbilities(z, dt, tp, dToP);
    if (T.scream) this._scream(z, T.scream, dt, dToP);
    if (T.leap && z.charge <= 0) this._leap(z, T.leap, dt, tp, dToP);
    if (z.charge > 0 && z.leapHit === false && tp && T.leap && dToP <= T.reach + T.radius + PLAYER.radius) { // leap lands on the target
      z.leapHit = true;
      this._hurt(tp, T.leap.dmg * dm, z);
      room.fx('zatk', z.x, z.y, { z: z.id });
    }

    // --- ranged (spitters, raiders): stop at a distance and shoot while they can see the target ---
    if (T.ranged && tp && z.charge <= 0) {
      const R = T.ranged;
      if (z.retarget === 8 + (z.id % 5)) z.los = dToP <= R.range && room.lineClear(z.x, z.y, tp.x, tp.y); // re-checked with each retarget
      if (z.los && dToP <= R.range) {
        z.aim = Math.atan2(tp.y - z.y, tp.x - z.x);
        if (z.cd <= 0) {
          const a = z.aim + (room.rng() - 0.5) * 2 * R.spread;
          room.combat.spawn({ kind: R.kind, x: z.x + Math.cos(a) * (z.radius + 4), y: z.y + Math.sin(a) * (z.radius + 4), angle: a, speed: R.speed, range: R.range + 40, damage: R.dmg * dm, bDamage: R.bDmg * dm, team: z.team, hostile: true });
          room.fx('zshot', z.x, z.y, { z: z.id, a: Math.round(a * 100) / 100, k: R.kind === 'spit' ? 1 : 0 });
          if (R.burst && ++z.burst < R.burst) z.cd = 0.16; else { z.burst = 0; z.cd = R.interval; }
        }
        if (dToP <= R.keep) { z.state = 1; z.busyAt = room.time; return; } // close enough: stand and shoot
      }
    }

    // --- attack ---------------------------------------------------------------
    let attacking = false;
    if (tp && dToP <= T.reach + T.radius + PLAYER.radius) {
      z.busyAt = room.time;
      if (z.type === 'exploder') this._lightFuse(z, T);
      else if (z.cd <= 0) { this._hurt(tp, T.dmg * dm, z); z.cd = T.interval; room.fx('zatk', z.x, z.y, { z: z.id }); }
      attacking = true;
    }
    if (!attacking) {
      this._contactB = null;
      this._contactD = T.reach + 4;
      this._cz = z;
      room.move.query(z.x - z.radius - T.reach - 6, z.y - z.radius - T.reach - 6, z.x + z.radius + T.reach + 6, z.y + z.radius + T.reach + 6, this.onContact);
      const b = this._contactB;
      if (b && (z.blocked || !tp)) {
        z.busyAt = room.time;
        if (T.dig && this._digUnder(z, T.dig, tp)) return;
        if (z.type === 'exploder') this._lightFuse(z, T);
        else if (z.cd <= 0) { room.buildings.damage(b, T.bDmg * dm, null); z.cd = T.interval; room.fx('zatk', z.x, z.y, { z: z.id }); }
        attacking = true;
      }
    }
    if (attacking) {
      z.state = z.state || 1;
      if (tp) z.aim = Math.atan2(tp.y - z.y, tp.x - z.x);
      if (z.charge <= 0) return;
    }

    // --- move -----------------------------------------------------------------
    let tx, ty;
    const useField = !tp || dToP > 110 || z.fieldMode > 0 || this.pockets.inside(tp.x, tp.y);
    if (z.fieldMode > 0) z.fieldMode--;
    let got = false;
    if (useField) {
      const f = tp ? this._field(`p:${tp.id}`, this.tileOf(tp.x, tp.y), tp) : this._field(`core:${z.team}`, 'c', null, z.team);
      if (f && ((f.near && this.pockets.step(f.near, z.x, z.y, this.tmp)) || this.flow.step(f, this.blocked, z.x, z.y, this.tmp))) { tx = this.tmp.x; ty = this.tmp.y; got = true; }
    }
    if (!got) {
      if (tp) { tx = tp.x; ty = tp.y; got = true; }
      else {
        const core = room.buildings.coreOf(z.team);
        if (core) { tx = core.x; ty = core.y; got = true; }
      }
    }
    if (!got) return;

    let dx = tx - z.x, dy = ty - z.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    z.aim = Math.atan2(dy, dx);
    let speed = T.speed * (z.slowUntil > room.time ? z.slowMult : 1) * (z.hasteUntil > room.time ? z.hasteMult : 1);
    if (z.stagger > 0) speed *= 0.2; // reeling from a big hit
    if (this.pondKind === 'bog' && !T.rise && this.pond[this.tileOf(z.x, z.y)]) speed *= PONDS.bog.slow; // knee-deep in the mud
    if (z.charge > 0) { // boss dash / leaper jump
      z.charge -= dt;
      z.state = 4;
      dx = Math.cos(z.chargeDir); dy = Math.sin(z.chargeDir);
      speed = T.speed * (z.chargeSpeed || BOSS_ABILITY.charge.speedMult);
    }
    const ox = z.x, oy = z.y;
    room.move.resolveCircle(z.x + dx * speed * dt, z.y + dy * speed * dt, z.radius, this.tmp2);
    z.x = this.tmp2.x; z.y = this.tmp2.y;
    const moved = Math.hypot(z.x - ox, z.y - oy);
    z.blocked = moved < speed * dt * 0.45;
    if (z.charge > 0 && z.blocked) { z.charge = 0; if (z.type === 'boss') this._slamDamage(z, BOSS_ABILITY.charge.radius ?? 70, BOSS_ABILITY.charge.dmg, BOSS_ABILITY.charge.bDmg); }
    if (z.blocked && !useField) { if (++z.stuck > 12) { z.fieldMode = 50; z.stuck = 0; } } else z.stuck = 0;

    // soft separation so a horde doesn't stack on one pixel
    room.zhash.forEachNear(z.x, z.y, z.radius * 2, (o) => {
      if (o === z || o.dead) return;
      const ddx = z.x - o.x, ddy = z.y - o.y;
      const min = z.radius + o.radius;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 > 0 && d2 < min * min) {
        const d = Math.sqrt(d2), push = (min - d) * 0.12;
        z.x += (ddx / d) * push; z.y += (ddy / d) * push;
      }
    });
  }

  // ---- special attacks -----------------------------------------------------------
  /** Screamer: when it spots a target, every zombie nearby speeds up for a few seconds. */
  _scream(z, S, dt, dToP) {
    z.ab.scream -= dt;
    if (z.ab.scream > 0 || dToP > S.range) return;
    z.ab.scream = S.cooldown;
    const room = this.room, until = room.time + S.duration;
    room.zhash.forEachNear(z.x, z.y, S.radius, (o) => {
      if (o.dead || o.team !== z.team || Math.hypot(o.x - z.x, o.y - z.y) > S.radius) return;
      o.hasteUntil = until; o.hasteMult = S.haste;
    });
    room.fx('scream', z.x, z.y, { z: z.id, r: S.radius });
  }

  /** Leaper: from mid range it jumps at the target; a hit on landing hurts. */
  _leap(z, L, dt, tp, dToP) {
    z.ab.leap -= dt;
    if (z.ab.leap > 0 || !tp || dToP < L.min || dToP > L.max) return;
    z.ab.leap = L.cooldown;
    z.charge = L.duration;
    z.chargeSpeed = L.speedMult;
    z.chargeDir = Math.atan2(tp.y - z.y, tp.x - z.x);
    z.leapHit = false;
    this.room.fx('leap', z.x, z.y, { z: z.id });
  }

  _lightFuse(z, T) {
    if (z.fuse > 0) return;
    z.fuse = T.explode.fuse;
    this.room.fx('fuse', z.x, z.y, { z: z.id });
  }

  _explode(z, T) {
    const e = T.explode, room = this.room, dm = z.dmgMult;
    room.fx('boom', z.x, z.y, { r: e.radius });
    for (const p of room.players.values()) {
      if (!this.preys(z, p)) continue;
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      if (d < e.radius + PLAYER.radius) room.combat.damagePlayer(p, e.dmg * dm * (1 - d / (e.radius * 1.6)), null);
    }
    if (z.team !== '*') room.survivors.forEachAlive(z.team, (s) => { const d = Math.hypot(s.x - z.x, s.y - z.y); if (d < e.radius + 12) room.survivors.damage(s, e.dmg * dm * (1 - d / (e.radius * 1.6))); });
    for (const b of [...room.buildings.list.values()]) {
      if (Math.hypot(b.x - z.x, b.y - z.y) < e.radius + (Math.max(b.w, b.h) * TILE_SIZE) / 2) room.buildings.damage(b, e.bDmg * dm, null);
    }
    z.dead = true;
    room.removeZombie(z, false);
  }

  _slamDamage(z, radius, dmg, bDmg) { this._areaDamage(z, z.x, z.y, radius, dmg, bDmg); }

  /** Hurts players, survivors and buildings in a circle (or a ring, with `inner`) at x, y. */
  _areaDamage(z, x, y, radius, dmg, bDmg, inner = 0, f = 'slam') {
    const room = this.room, dm = z.dmgMult;
    room.fx(f, x, y, { r: radius, ...(inner ? { i: inner } : {}) });
    const inRing = (d, pad) => d < radius + pad && d > inner - pad;
    for (const p of room.players.values()) {
      if (this.preys(z, p) && inRing(Math.hypot(p.x - x, p.y - y), PLAYER.radius)) room.combat.damagePlayer(p, dmg * dm, null);
    }
    if (z.team !== '*') room.survivors.forEachAlive(z.team, (s) => { if (inRing(Math.hypot(s.x - x, s.y - y), 12)) room.survivors.damage(s, dmg * dm); });
    for (const b of [...room.buildings.list.values()]) {
      const pad = (Math.max(b.w, b.h) * TILE_SIZE) / 2;
      if (inRing(Math.hypot(b.x - x, b.y - y), pad)) room.buildings.damage(b, bDmg * dm, null);
    }
  }

  /**
   * Burrower in front of a building: looks for a free spot behind it, on the way to its target (or the base),
   * and starts to dig. Returns false when there is none (it hits the building like everybody else).
   */
  _digUnder(z, D, tp) {
    if (z.ab.dig > 0) return false;
    const room = this.room, goal = tp ?? room.buildings.coreOf(z.team);
    if (!goal) return false;
    const a = Math.atan2(goal.y - z.y, goal.x - z.x), far = Math.min(D.range, Math.hypot(goal.x - z.x, goal.y - z.y) - (tp ? 26 : 70));
    for (let r = far; r >= 58; r -= 18) {
      const x = z.x + Math.cos(a) * r, y = z.y + Math.sin(a) * r;
      if (x < 60 || y < 60 || x > this.size - 60 || y > this.size - 60 || this.blocked[this.tileOf(x, y)] || room.move.circleBlocked(x, y, z.radius + 2)) continue;
      z.ab.dig = D.cooldown;
      z.dig = D.dig;
      z.exit = [x, y];
      z.aim = a;
      room.fx('dig', z.x, z.y, { z: z.id });
      return true;
    }
    z.ab.dig = 2; // look again in a moment
    return false;
  }

  /** Gravedigger and Burrower: digs in, travels underground (it can't be hit), then bursts out where you stood or behind the wall. */
  _burrowing(z, dt, A) {
    const room = this.room;
    z.busyAt = room.time;
    if (z.dig > 0) {
      z.state = 5;
      if ((z.dig -= dt) > 0) return;
      const tp = z.tp && z.tp.alive ? z.tp : null;
      z.ux = tp ? tp.x : z.x; z.uy = tp ? tp.y : z.y;
      if (z.exit) { [z.ux, z.uy] = z.exit; z.exit = null; }
      z.under = A.under;
      room.fx('mark', z.ux, z.uy, { r: A.radius, t: A.under });
      room.fx('dig', z.x, z.y, { z: z.id });
      return;
    }
    z.state = 6;
    if ((z.under -= dt) > 0) return;
    z.under = 0;
    room.move.resolveCircle(z.ux, z.uy, z.radius, this.tmp2);
    z.x = this.tmp2.x; z.y = this.tmp2.y;
    z.wx = z.x; z.wy = z.y;
    this._areaDamage(z, z.x, z.y, A.radius, A.dmg, A.bDmg, 0, 'erupt');
  }

  _nova(z) { const A = BOSS_ABILITY.nova; this._areaDamage(z, z.x, z.y, A.outer, A.dmg, A.bDmg, A.inner, 'nova'); }

  /** Underground bosses can't be shot, hit or targeted (the room leaves them out of the hash). */
  hidden(z) { return z.under > 0; }
  _slam(z) { const a = BOSS_ABILITY.slam; this._slamDamage(z, a.radius, a.dmg, a.bDmg); }

  _bossAbilities(z, dt, tp, dToP) {
    const room = this.room;
    for (const name of Object.keys(z.ab)) z.ab[name] -= dt;
    const A = BOSS_ABILITY;
    if (z.ab.slam <= 0 && (dToP < 140 || (z.blocked && z.stuck > 3))) { z.ab.slam = A.slam.cooldown; z.windup = A.slam.windup; room.fx('windup', z.x, z.y, { r: A.slam.radius, z: z.id }); }
    if (z.ab.summon <= 0 && z.hp < z.maxHp) {
      z.ab.summon = A.summon.cooldown;
      for (let i = 0; i < A.summon.count; i++) {
        if (room.zombies.size >= room.cfg.maxZombies + 20) break;
        const a = (i / A.summon.count) * Math.PI * 2;
        this.spawn('walker', z.team, z.x + Math.cos(a) * 50, z.y + Math.sin(a) * 50, { hpMult: 1 + (z.dmgMult - 1), dmgMult: z.dmgMult });
      }
      room.fx('summon', z.x, z.y, {});
    }
    if (z.ab.charge <= 0 && tp && dToP > 130 && dToP < 420) { z.ab.charge = A.charge.cooldown; z.charge = A.charge.duration; z.chargeDir = Math.atan2(tp.y - z.y, tp.x - z.x); }
    if (z.ab.burrow <= 0 && tp && dToP > A.burrow.min && dToP < 700) { z.ab.burrow = A.burrow.cooldown; z.dig = A.burrow.dig; room.fx('dig', z.x, z.y, { z: z.id }); return; }
    if (z.ab.firering <= 0 && tp && dToP < A.firering.range) {
      z.ab.firering = A.firering.cooldown;
      const F = A.firering, off = room.rng() * Math.PI;
      for (let i = 0; i < F.count; i++) {
        const a = off + (i / F.count) * Math.PI * 2;
        room.combat.spawn({ kind: 'fireball', x: z.x + Math.cos(a) * z.radius, y: z.y + Math.sin(a) * z.radius, angle: a, speed: F.speed, range: F.range, damage: F.dmg * z.dmgMult, bDamage: F.bDmg * z.dmgMult, team: z.team, hostile: true });
      }
      room.fx('firering', z.x, z.y, { z: z.id });
    }
    if (z.ab.boulders <= 0 && tp && dToP < A.boulders.range) {
      const B = A.boulders;
      z.ab.boulders = B.cooldown;
      for (let i = 0; i < B.count; i++) {
        const a = room.rng() * Math.PI * 2, r = i === 0 ? 0 : B.spread * (0.6 + room.rng() * 0.6);
        const x = Math.max(0, Math.min(this.size, tp.x + Math.cos(a) * r)), y = Math.max(0, Math.min(this.size, tp.y + Math.sin(a) * r));
        const t = B.delay + i * 0.25;
        this.blasts.push({ z, x, y, r: B.radius, t, dmg: B.dmg, bDmg: B.bDmg });
        room.fx('mark', x, y, { r: B.radius, t: Math.round(t * 100) / 100, b: 1, sx: Math.round(z.x), sy: Math.round(z.y) });
      }
    }
    if (z.ab.nova <= 0 && tp && dToP < A.nova.outer + 40) {
      z.ab.nova = A.nova.cooldown; z.windup = A.nova.windup; z.windKind = 'nova';
      room.fx('novawarn', z.x, z.y, { r: A.nova.outer, i: A.nova.inner, t: A.nova.windup, z: z.id });
      return;
    }
    if (z.ab.howl <= 0 && tp) {
      z.ab.howl = A.howl.cooldown;
      for (let i = 0; i < A.howl.count; i++) {
        if (room.zombies.size >= room.cfg.maxZombies + 20) break;
        const a = (i / A.howl.count) * Math.PI * 2;
        this.spawn(A.howl.type, z.team, z.x + Math.cos(a) * 60, z.y + Math.sin(a) * 60, { hpMult: 1 + (z.dmgMult - 1), dmgMult: z.dmgMult });
      }
      room.fx('scream', z.x, z.y, { z: z.id, r: 200 });
    }
    if (z.ab.spit <= 0 && tp && dToP < A.spit.range) {
      z.ab.spit = A.spit.cooldown;
      const ang = Math.atan2(tp.y - z.y, tp.x - z.x);
      for (const off of [-0.12, 0.12]) room.combat.spawn({ kind: 'spit', x: z.x, y: z.y, angle: ang + off, speed: A.spit.speed, range: A.spit.range, damage: A.spit.dmg * z.dmgMult, bDamage: A.spit.bDmg * z.dmgMult, team: z.team, hostile: true });
    }
  }

  /** Network row: [id, typeIdx, x, y, hp%, state, aim, variant] */
  toNet(z) {
    return [z.id, ZOMBIES[z.type].id, Math.round(z.x * 10) / 10, Math.round(z.y * 10) / 10, Math.max(1, Math.ceil((z.hp / z.maxHp) * 100)), z.state, Math.round(z.aim * 100) / 100, z.variant];
  }
}
export { ZOMBIE_BY_ID };
