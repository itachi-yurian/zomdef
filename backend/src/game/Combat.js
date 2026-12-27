import { ZOMBIES, PLAYER, TILE_SIZE, CRIT_MULT, ATTACKS_PER_TICK } from '@zd/shared';

const MAX_FX_PER_TICK = 80;
const KB_RATE = 14; // knockback fades like exp(-KB_RATE·t): a shove of `kb` units, half of it in the first tick
const KB_MAX_SPEED = 1600;
/** Chain Reaction: how big and strong the explosions of zombies are (`damage`: of the one that started it), how far it goes and how many there are at most. */
const CHAIN = { radius: 62, damage: 0.3, kb: 30, delay: 0.14, links: 2, most: 8 };
const DAZED = 0.6; // how fast zombies are when an explosion has dazed them
/** What is thrown in a high arc: this close to where it lands it is low enough to hit somebody, and it still gets hold of whoever stands this close to it. */
const LOB_LOW = 30, LOB_CATCH = 22;

/**
 * Server-side combat: weapons, projectiles, melee, and all damage application.
 * Damage is computed here only; clients merely *request* an attack by holding `fire`.
 */
export class Combat {
  constructor(room) {
    this.room = room;
    this.projectiles = [];
    this.chained = []; // zombies that are about to blow up: {at, …} (see explode)
  }

  // ---- player attacks ---------------------------------------------------------
  startReload(p) {
    const w = p.weapon;
    if (w.type !== 'ranged' || p.reloadLeft > 0) return false;
    const slot = p.weapons.get(p.cur);
    if (slot.mag >= w.magazine || p.reserve[w.ammo] <= 0) return false;
    p.reloadLeft = w.reload * p.mods.reload;
    p.reloadingWeapon = p.cur;
    p.dirty = true;
    return true;
  }

  updatePlayer(p, dt) {
    if (p.reloadLeft > 0) {
      p.reloadLeft -= dt;
      if (p.reloadLeft <= 0) {
        p.reloadLeft = 0;
        const w = p.gunOf(p.reloadingWeapon), slot = p.weapons.get(p.reloadingWeapon);
        if (slot && w) {
          const take = Math.min(w.magazine - slot.mag, p.reserve[w.ammo]);
          slot.mag += take;
          p.reserve[w.ammo] -= take;
        }
        p.dirty = true;
      }
    }
    // every attack that falls into this tick (the fastest guns: sometimes two), so a weapon is exactly as fast as it says
    for (let n = 0; n < ATTACKS_PER_TICK && p.attackCd < dt - 1e-6; n++) if (!this._attack(p)) break;
    p.attackCd = Math.max(0, p.attackCd - dt);
  }

  /** One attack with what `p` holds, if they want to and can. */
  _attack(p) {
    if (!p.fire || !p.alive || p.reloadLeft > 0) return false;
    const w = p.weapon;
    if (w.type === 'melee') {
      p.attackCd += w.interval * p.pace;
      this.melee(p, w);
      return true;
    }
    const slot = p.weapons.get(p.cur);
    if (slot.mag <= 0) { this.startReload(p); return false; }
    slot.mag--;
    p.attackCd += w.interval * p.pace;
    p.dirty = true;
    const dmg = w.damage * p.punch * (w.aoe ? p.mods.boom : 1), pierce = w.pierce === true || w.aoe ? w.pierce : (w.pierce ?? 0) + p.mods.pierce;
    for (let i = 0; i < w.pellets; i++) {
      const ang = p.aim + (this.room.rng() - 0.5) * 2 * w.spread;
      this.spawn({ kind: w.proj ?? 'bullet', x: p.x + Math.cos(p.aim) * 16, y: p.y + Math.sin(p.aim) * 16, angle: ang, speed: w.speed, range: w.range, damage: dmg, ownerId: p.id, team: p.team, pierce: pierce ?? false, aoe: (w.aoe ?? 0) * p.mods.blast, kb: w.kb ?? 0, crit: p.zombie ? 0 : (w.crit ?? 0) + p.mods.crit, critMult: p.critMult, vs: w.vs, hand: true });
    }
    this.room.fx('shot', p.x, p.y, { a: Math.round(p.aim * 1000) / 1000, w: p.cur, p: p.id });
    if (slot.mag === 0) this.startReload(p);
    return true;
  }

  // ---- melee (also gathers resources) -----------------------------------------------
  melee(p, w) {
    const room = this.room;
    const dmg = w.damage * p.punch * (p.zombie ? 1 : p.mods.melee), chance = p.zombie ? 0 : (w.crit ?? 0) + p.mods.crit;
    let hitSomething = false;
    const inCone = (tx, ty, tr) => {
      const dx = tx - p.x, dy = ty - p.y;
      if (Math.hypot(dx, dy) - tr > w.range) return false;
      let da = Math.atan2(dy, dx) - p.aim;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      return Math.abs(da) <= w.arc / 2 + 0.2;
    };
    if (!p.zombie) room.zhash.forEachNear(p.x, p.y, w.range + 40, (z) => { // turned players leave zombies alone
      if (!inCone(z.x, z.y, z.radius)) return;
      this.damageZombie(z, dmg, p.id, Math.atan2(p.y - z.y, p.x - z.x), { kb: w.kb ?? 0, crit: room.rng() < chance ? p.critMult : 0, hand: true });
      hitSomething = true;
    });
    for (const q of room.players.values()) {
      if (q === p || !q.alive || !room.hostile(p, q)) continue;
      if (inCone(q.x, q.y, PLAYER.radius)) { this.damagePlayer(q, dmg, p.id); hitSomething = true; }
    }
    if (room.rules.pvp || p.zombie) { // a turned player smashes anyone's buildings, even their own team's
      for (const b of room.buildings.list.values()) {
        if (b.team === p.team && !p.zombie) continue;
        if (inCone(b.x, b.y, (Math.max(b.w, b.h) * TILE_SIZE) / 2)) { this.damageBuilding(b, dmg * (p.zombie ? 2 : 1), p.id); hitSomething = true; }
      }
    }
    const node = w.gather ? room.resources.nearestInCone(p.x, p.y, p.aim, w.range, w.arc) : null;
    if (node) { room.resources.hit(p, node, p.cur); hitSomething = true; }
    room.fx('swing', p.x, p.y, { a: Math.round(p.aim * 1000) / 1000, hit: hitSomething, p: p.id });
  }

  // ---- projectiles --------------------------------------------------------------
  /** `pierce`: true = passes through everything, a number = passes through that many extra targets. `aoe`: explodes with this radius. */
  /** `kb`: knockback on zombies; `crit`: crit chance on zombies, for `critMult` times the damage; `hand`: fired by a player (not a turret, trap or survivor). */
  /** `vs`: how much of the damage players take; `fuse`: sticks to whatever it hits and explodes this many seconds later; `cluster`: into small bombs. */
  spawn({ kind, x, y, angle, speed, range, damage, bDamage = null, ownerId = null, team, pierce = false, hostile = false, aoe = 0, kb = 0, crit = 0, critMult = CRIT_MULT, hand = false, vs = 1, fuse = 0, cluster = null, lob = false }) {
    this.projectiles.push({
      id: this.room.nextId(), kind, x, y, angle, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      speed, left: range, damage, bDamage, ownerId, team, pierce: !!pierce, pl: pierce === true ? Infinity : (pierce | 0), hostile, aoe,
      hits: pierce ? new Set() : null, age: 0, kb, crit, critMult, hand, vs, fuse, cluster, on: null, stuck: false, lob, air: lob ? range / speed : 0, // (air: seconds in the air)
    });
  }

  update(dt) {
    const room = this.room;
    const list = this.projectiles;
    while (this.chained.length && this.chained[0].at <= room.time) this.explode(this.chained.shift());
    for (let i = list.length - 1; i >= 0; i--) {
      const pr = list[i];
      if (pr.stuck) { if (this._fused(pr, dt)) { list.splice(i, 1); this.explode(pr); } continue; }
      const step = Math.min(pr.left, pr.speed * dt), high = pr.lob && pr.left - step > LOB_LOW; // over everybody's heads, until it comes down
      const n = Math.max(1, Math.ceil(step / 10)); // sample every <=10 units: no tunnelling through 24-unit zombies
      const sx = (pr.vx / pr.speed) * (step / n), sy = (pr.vy / pr.speed) * (step / n);
      let dead = false;
      for (let s = 0; s < n && !dead; s++) {
        pr.x += sx;
        pr.y += sy;
        if (room.solid.circleBlocked(pr.x, pr.y, 2)) {
          if (pr.aoe) { pr.x -= sx; pr.y -= sy; } else room.fx('spark', pr.x, pr.y, {});
          dead = true;
          break;
        }
        dead = high ? this._hitWall(pr) : this._hitTest(pr);
      }
      pr.left -= step;
      pr.age += dt;
      if (dead || pr.left <= 0.01) {
        if (pr.fuse) { this._stick(pr); continue; }
        list.splice(i, 1);
        if (pr.aoe) this.explode(pr);
      }
    }
  }

  /** A sticky bomb has hit something (or the ground): it holds on to it, and the fuse burns. */
  _stick(pr) {
    pr.stuck = true;
    if (pr.lob) pr.on ??= this._below(pr);
    if (pr.on) { pr.dx = (pr.x - pr.on.x) * 0.7; pr.dy = (pr.y - pr.on.y) * 0.7; }
    this.room.fx('stick', pr.x, pr.y, { t: pr.fuse, r: Math.round(pr.aoe) });
  }

  /** @returns {boolean} true when it goes off */
  _fused(pr, dt) {
    if (pr.on && (pr.on.dead || pr.on.under || pr.on.alive === false)) pr.on = null; // it falls off
    if (pr.on) { pr.x = pr.on.x + pr.dx; pr.y = pr.on.y + pr.dy; }
    return (pr.fuse -= dt) <= 0;
  }

  /** @returns {boolean} true if the projectile is consumed */
  _hitTest(pr) {
    const room = this.room;
    if (pr.hostile) { // spit / raider bullets: players, survivors and buildings
      for (const q of room.players.values()) {
        if (!q.alive || q.zombie || (pr.team !== '*' && q.team !== pr.team)) continue;
        if (Math.hypot(q.x - pr.x, q.y - pr.y) < PLAYER.radius + 5) { this.damagePlayer(q, pr.damage, null); room.fx('spark', pr.x, pr.y, {}); return true; }
      }
      let hitAlly = null;
      room.survivors.forEachAlive(pr.team, (s) => { if (!hitAlly && Math.hypot(s.x - pr.x, s.y - pr.y) < 17) hitAlly = s; });
      if (hitAlly) { room.survivors.damage(hitAlly, pr.damage); room.fx('spark', pr.x, pr.y, {}); return true; }
      const b = this._buildingAt(pr.x, pr.y);
      if (b) { this.damageBuilding(b, pr.bDamage ?? pr.damage * 1.5, null); return true; }
      return false;
    }
    let consumed = false;
    room.zhash.forEachNear(pr.x, pr.y, 40, (z) => {
      if (consumed || z.dead) return;
      if (pr.hits?.has(z.id)) return;
      if (Math.hypot(z.x - pr.x, z.y - pr.y) < z.radius + 3) {
        if (pr.aoe) { consumed = true; pr.on = z; return; } // grenades burst on contact; the blast does the damage
        pr.hits?.add(z.id);
        const crit = pr.crit > 0 && room.rng() < pr.crit;
        this.damageZombie(z, pr.damage, pr.ownerId, pr.angle + Math.PI, { kb: pr.kb, crit: crit ? pr.critMult : 0, hand: pr.hand });
        if (pr.pl > 0) pr.pl--; else consumed = true;
      }
    });
    if (consumed) return true;
    for (const q of room.players.values()) {
      if (!q.alive || q.id === pr.ownerId || !room.hostileTo(pr.team, q)) continue;
      if (pr.hits?.has(q.id)) continue;
      {
        if (Math.hypot(q.x - pr.x, q.y - pr.y) < PLAYER.radius + 3) {
          if (pr.aoe) { pr.on = q; return true; }
          pr.hits?.add(q.id);
          this.damagePlayer(q, pr.damage * pr.vs, pr.ownerId);
          if (pr.pl > 0) pr.pl--; else return true;
        }
      }
    }
    return this._hitWall(pr);
  }

  /** Somebody else's walls and turrets stop it, too, where players fight each other. */
  _hitWall(pr) {
    const b = this.room.rules.pvp && this._buildingAt(pr.x, pr.y);
    if (b && b.team !== pr.team && !pr.hits?.has(`b${b.id}`)) {
      if (pr.aoe) return true;
      pr.hits?.add(`b${b.id}`);
      this.damageBuilding(b, pr.damage, pr.ownerId);
      if (pr.pl > 0) pr.pl--; else return true;
    }
    return false;
  }

  /** Whom a bomb hits that comes down here: the closest enemy it (nearly) touches. */
  _below(pr) {
    let best = null, bd = LOB_CATCH;
    const look = (o, r) => { const d = Math.hypot(o.x - pr.x, o.y - pr.y) - r; if (d < bd) { bd = d; best = o; } };
    this.room.zhash.forEachNear(pr.x, pr.y, LOB_CATCH + 60, (z) => { if (!z.dead) look(z, z.radius); });
    for (const q of this.room.players.values()) if (q.alive && q.id !== pr.ownerId && this.room.hostileTo(pr.team, q)) look(q, PLAYER.radius);
    return best;
  }

  /** Chain Reaction: a zombie that an explosion has killed blows up too, a moment later. */
  _chain(pr, z) {
    const run = (pr.run ??= { damage: pr.damage * CHAIN.damage, vs: pr.kind === 'rocket' ? pr.vs : 1, left: CHAIN.most }), link = (pr.link ?? 0) + 1; // (one `run` for everything that the first one sets off)
    if (link > CHAIN.links || run.left <= 0) return;
    run.left--;
    this.chained.push({ at: this.room.time + CHAIN.delay, x: z.x, y: z.y, aoe: CHAIN.radius, damage: run.damage, vs: run.vs, kb: CHAIN.kb, ownerId: pr.ownerId, team: pr.team, hand: pr.hand, run, link });
  }

  /** Cluster Bomb: it bursts into small ones that fly off to all sides. */
  _burst(pr) {
    const { count, damage, radius } = pr.cluster, a0 = this.room.rng() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      this.spawn({ kind: 'grenade', x: pr.x, y: pr.y, angle: a0 + (i / count) * Math.PI * 2, speed: 250, range: pr.aoe * 0.8, damage: pr.damage * damage, vs: pr.vs, aoe: pr.aoe * radius, kb: pr.kb * 0.5, ownerId: pr.ownerId, team: pr.team, hand: pr.hand });
    }
  }

  /** Grenade blast: full damage at the centre, half at the edge. Hits zombies (shields do not help) and, in PvP, other teams. */
  explode(pr) {
    const room = this.room, R = pr.aoe, { daze = 0, chain = 0 } = room.players.get(pr.ownerId)?.mods ?? {};
    if (pr.cluster) this._burst(pr);
    room.fx('boom', pr.x, pr.y, { r: R });
    const fall = (d, r) => pr.damage * (1 - 0.5 * Math.min(1, Math.max(0, d - r) / R));
    const hit = [];
    room.zhash.forEachNear(pr.x, pr.y, R + 40, (z) => { if (!z.dead && Math.hypot(z.x - pr.x, z.y - pr.y) < R + z.radius) hit.push(z); });
    for (const z of hit) {
      const d = Math.hypot(z.x - pr.x, z.y - pr.y);
      const kb = (pr.kb ?? 0) * Math.max(0.3, 1 - d / (R + z.radius));
      this.damageZombie(z, fall(d, z.radius), pr.ownerId, null, { kb, dir: Math.atan2(z.y - pr.y, z.x - pr.x), hand: !!pr.hand });
      if (z.dead) { if (chain) this._chain(pr, z); } else if (daze) room.zsys.slow(z, DAZED, daze);
    }
    for (const q of room.players.values()) {
      if (!q.alive || !room.hostileTo(pr.team, q)) continue;
      const d = Math.hypot(q.x - pr.x, q.y - pr.y);
      if (d < R + PLAYER.radius) this.damagePlayer(q, fall(d, PLAYER.radius) * (pr.vs ?? 1), pr.ownerId);
    }
    if (!room.rules.pvp) return;
    for (const b of [...room.buildings.list.values()]) {
      if (b.team === pr.team) continue;
      const r = (Math.max(b.w, b.h) * TILE_SIZE) / 2;
      const d = Math.hypot(b.x - pr.x, b.y - pr.y);
      if (d < R + r) this.damageBuilding(b, fall(d, r), pr.ownerId);
    }
  }

  _buildingAt(x, y) {
    let found = null;
    this.room.move.query(x - 1, y - 1, x + 1, y + 1, (c) => {
      if (found || typeof c.id !== 'string') return;
      if (Math.abs(x - c.x) <= c.w / 2 && Math.abs(y - c.y) <= c.h / 2) found = this.room.buildings.byCollider.get(c.id) ?? null;
    });
    return found;
  }

  // ---- damage ----------------------------------------------------------------------
  /**
   * `fromAngle`: direction (radians, from the zombie) the hit came from; a shielder blocks most of a hit from the front.
   * opts: `kb` knockback (units, before the zombie's resistance), `dir` the push direction when there is no
   * fromAngle (explosions), `crit` a critical hit, and how many times the damage that is, `hand` dealt by a player's
   * own weapon (hit markers, combos).
   */
  damageZombie(z, amount, sourcePlayerId, fromAngle = null, { kb = 0, dir = null, crit = 0, hand = false } = {}) {
    if (z.dead || amount <= 0) return;
    const T = ZOMBIES[z.type];
    const sh = T.shield;
    let blocked = false;
    if (sh && fromAngle !== null) {
      const da = Math.atan2(Math.sin(fromAngle - z.aim), Math.cos(fromAngle - z.aim));
      if (Math.abs(da) < sh.arc) {
        blocked = true;
        amount *= sh.mult;
        crit = 0; // a shield takes the sting out of a crit too
        kb *= 0.3;
        if (this.room.fxBudget() > 0) this.room.fx('block', z.x + Math.cos(fromAngle) * z.radius, z.y + Math.sin(fromAngle) * z.radius, { z: z.id });
      }
    }
    if (crit) amount *= crit;
    z.hp -= amount;
    const src = sourcePlayerId ? this.room.players.get(sourcePlayerId) : null;
    if (src) src.damageDealt += Math.min(amount, z.hp + amount);
    const push = dir ?? (fromAngle !== null ? fromAngle + Math.PI : null);
    if (push !== null) z.lastHitA = push;
    z.lastHand = hand && src ? src.id : null; // whose own weapon landed the last hit (combos, kill feedback)
    if (kb > 0 && push !== null && !z.under) this.knock(z, kb * (T.kbRes ?? 1), push);
    if (this.room.fxBudget() > 0) {
      const data = { d: Math.round(amount), z: z.id };
      if (hand && src) data.s = src.id;
      if (crit) data.c = 1;
      if (push !== null) data.a = Math.round(push * 100) / 100;
      if (blocked) data.b = 1;
      this.room.fx('hit', z.x, z.y, data);
    }
    if (z.hp <= 0) this.room.killZombie(z, src);
  }

  /** Shove a zombie `dist` units towards `angle` (it slides there over a few ticks). A big shove staggers it. */
  knock(z, dist, angle) {
    if (dist <= 0.5) return;
    z.kx = (z.kx ?? 0) + Math.cos(angle) * dist * KB_RATE;
    z.ky = (z.ky ?? 0) + Math.sin(angle) * dist * KB_RATE;
    const v = Math.hypot(z.kx, z.ky);
    if (v > KB_MAX_SPEED) { z.kx *= KB_MAX_SPEED / v; z.ky *= KB_MAX_SPEED / v; }
    if (dist >= 10 && z.type !== 'boss') { // staggered: stumbles back and can't bite for a moment
      const s = Math.min(0.35, 0.06 + dist * 0.0075);
      z.stagger = Math.max(z.stagger ?? 0, s);
      z.cd = Math.max(z.cd, s * 0.8);
    }
  }

  damagePlayer(p, amount, sourceId) {
    if (!p.alive || p.invuln > 0 || amount <= 0) return;
    amount *= (p.mods?.armor ?? 1) * (p.armor ? this.room.armorMult : 1) * (p.move ? p.ownMove.armor ?? 1 : 1) * this.room.classes.cover(p);
    amount = this.room.absorbForVehicle(p, amount);
    if (amount <= 0) return;
    p.health -= amount;
    p.lastHurt = this.room.time;
    p.dirty = true;
    this.room.fx('hurt', p.x, p.y, { p: p.id, d: Math.round(amount) });
    if (sourceId && sourceId !== p.id) p.lastHitBy = sourceId;
    if (p.health <= 0) {
      p.health = 0;
      if (p.zombie) this.room.turnedDown(p, sourceId);
      else this.room.rules.onPlayerHealthZero(p, sourceId);
    }
  }

  damageBuilding(b, amount, sourceId) {
    const src = sourceId ? this.room.players.get(sourceId) : null;
    this.room.buildings.damage(b, amount, src);
  }
}
export { MAX_FX_PER_TICK };
