import { WEAPONS, PLAYER, TILE_SIZE } from '@zd/shared';
import { PSTATE } from './Player.js';

const MAX_FX_PER_TICK = 80;

/**
 * Server-side combat: weapons, projectiles, melee, and all damage application.
 * Damage is computed here only; clients merely *request* an attack by holding `fire`.
 */
export class Combat {
  constructor(room) {
    this.room = room;
    this.projectiles = [];
  }

  // ---- player attacks ---------------------------------------------------------
  startReload(p) {
    const w = p.weapon;
    if (w.type !== 'ranged' || p.reloadLeft > 0) return false;
    const slot = p.weapons.get(p.cur);
    if (slot.mag >= w.magazine || p.reserve[w.ammo] <= 0) return false;
    p.reloadLeft = w.reload;
    p.reloadingWeapon = p.cur;
    p.dirty = true;
    return true;
  }

  updatePlayer(p, dt) {
    p.attackCd = Math.max(0, p.attackCd - dt);
    if (p.reloadLeft > 0) {
      p.reloadLeft -= dt;
      if (p.reloadLeft <= 0) {
        p.reloadLeft = 0;
        const w = WEAPONS[p.reloadingWeapon], slot = p.weapons.get(p.reloadingWeapon);
        if (slot && w) {
          const take = Math.min(w.magazine - slot.mag, p.reserve[w.ammo]);
          slot.mag += take;
          p.reserve[w.ammo] -= take;
        }
        p.dirty = true;
      }
    }
    if (!p.fire || !p.alive || p.attackCd > 0 || p.reloadLeft > 0) return;
    const w = p.weapon;
    if (w.type === 'melee') {
      p.attackCd = w.interval;
      this.melee(p, w);
      return;
    }
    const slot = p.weapons.get(p.cur);
    if (slot.mag <= 0) { this.startReload(p); return; }
    slot.mag--;
    p.attackCd = w.interval;
    p.dirty = true;
    const dmg = w.damage * p.dmgMult;
    for (let i = 0; i < w.pellets; i++) {
      const ang = p.aim + (this.room.rng() - 0.5) * 2 * w.spread;
      this.spawn({ kind: 'bullet', x: p.x + Math.cos(p.aim) * 16, y: p.y + Math.sin(p.aim) * 16, angle: ang, speed: w.speed, range: w.range, damage: dmg, ownerId: p.id, team: p.team });
    }
    this.room.fx('shot', p.x, p.y, { a: p.aim, w: p.cur });
    if (slot.mag === 0) this.startReload(p);
  }

  // ---- melee (also gathers resources) -----------------------------------------------
  melee(p, w) {
    const room = this.room;
    const dmg = w.damage * p.dmgMult;
    let hitSomething = false;
    const inCone = (tx, ty, tr) => {
      const dx = tx - p.x, dy = ty - p.y;
      if (Math.hypot(dx, dy) - tr > w.range) return false;
      let da = Math.atan2(dy, dx) - p.aim;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      return Math.abs(da) <= w.arc / 2 + 0.2;
    };
    room.zhash.forEachNear(p.x, p.y, w.range + 40, (z) => {
      if (inCone(z.x, z.y, z.radius)) { this.damageZombie(z, dmg, p.id); hitSomething = true; }
    });
    if (room.rules.pvp) {
      for (const q of room.players.values()) {
        if (q === p || q.team === p.team || !q.alive) continue;
        if (inCone(q.x, q.y, PLAYER.radius)) { this.damagePlayer(q, dmg, p.id); hitSomething = true; }
      }
      for (const b of room.buildings.list.values()) {
        if (b.team === p.team) continue;
        if (inCone(b.x, b.y, (Math.max(b.w, b.h) * TILE_SIZE) / 2)) { this.damageBuilding(b, dmg, p.id); hitSomething = true; }
      }
    }
    const node = w.gather ? room.resources.nearestInCone(p.x, p.y, p.aim, w.range, w.arc) : null;
    if (node) { room.resources.hit(p, node, p.cur); hitSomething = true; }
    room.fx('swing', p.x, p.y, { a: p.aim, hit: hitSomething });
  }

  // ---- projectiles --------------------------------------------------------------
  spawn({ kind, x, y, angle, speed, range, damage, ownerId = null, team, pierce = false, hostile = false }) {
    this.projectiles.push({
      id: this.room.nextId(), kind, x, y, angle, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      speed, left: range, damage, ownerId, team, pierce, hostile, hits: pierce ? new Set() : null, age: 0,
    });
  }

  update(dt) {
    const room = this.room;
    const list = this.projectiles;
    for (let i = list.length - 1; i >= 0; i--) {
      const pr = list[i];
      const step = Math.min(pr.left, pr.speed * dt);
      const n = Math.max(1, Math.ceil(step / 10)); // sample every <=10 units: no tunnelling through 24-unit zombies
      const sx = (pr.vx / pr.speed) * (step / n), sy = (pr.vy / pr.speed) * (step / n);
      let dead = false;
      for (let s = 0; s < n && !dead; s++) {
        pr.x += sx;
        pr.y += sy;
        if (room.solid.circleBlocked(pr.x, pr.y, 2)) { room.fx('spark', pr.x, pr.y, {}); dead = true; break; }
        dead = this._hitTest(pr);
      }
      pr.left -= step;
      pr.age += dt;
      if (dead || pr.left <= 0.01) list.splice(i, 1);
    }
  }

  /** @returns {boolean} true if the projectile is consumed */
  _hitTest(pr) {
    const room = this.room;
    if (pr.hostile) { // zombie spit: players and buildings
      for (const q of room.players.values()) {
        if (!q.alive || q.team !== pr.team) continue;
        if (Math.hypot(q.x - pr.x, q.y - pr.y) < PLAYER.radius + 5) { this.damagePlayer(q, pr.damage, null); room.fx('spark', pr.x, pr.y, {}); return true; }
      }
      const b = this._buildingAt(pr.x, pr.y);
      if (b) { this.damageBuilding(b, pr.damage * 1.5, null); return true; }
      return false;
    }
    let consumed = false;
    room.zhash.forEachNear(pr.x, pr.y, 30, (z) => {
      if (consumed && !pr.pierce) return;
      if (pr.hits?.has(z.id)) return;
      if (Math.hypot(z.x - pr.x, z.y - pr.y) < z.radius + 3) {
        pr.hits?.add(z.id);
        this.damageZombie(z, pr.damage, pr.ownerId);
        consumed = true;
      }
    });
    if (consumed && !pr.pierce) return true;
    if (room.rules.pvp) {
      for (const q of room.players.values()) {
        if (q.team === pr.team || !q.alive) continue;
        if (pr.hits?.has(q.id)) continue;
        if (Math.hypot(q.x - pr.x, q.y - pr.y) < PLAYER.radius + 3) {
          pr.hits?.add(q.id);
          this.damagePlayer(q, pr.damage, pr.ownerId);
          if (!pr.pierce) return true;
        }
      }
      const b = this._buildingAt(pr.x, pr.y);
      if (b && b.team !== pr.team && !pr.hits?.has(`b${b.id}`)) {
        pr.hits?.add(`b${b.id}`);
        this.damageBuilding(b, pr.damage, pr.ownerId);
        if (!pr.pierce) return true;
      }
    }
    return false;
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
  damageZombie(z, amount, sourcePlayerId) {
    if (z.dead || amount <= 0) return;
    z.hp -= amount;
    const src = sourcePlayerId ? this.room.players.get(sourcePlayerId) : null;
    if (src) src.damageDealt += Math.min(amount, z.hp + amount);
    if (this.room.fxBudget() > 0) this.room.fx('hit', z.x, z.y, { d: Math.round(amount), z: z.id });
    if (z.hp <= 0) this.room.killZombie(z, src);
  }

  damagePlayer(p, amount, sourceId) {
    if (!p.alive || p.invuln > 0 || amount <= 0) return;
    p.health -= amount;
    p.dirty = true;
    this.room.fx('hurt', p.x, p.y, { p: p.id, d: Math.round(amount) });
    if (p.health <= 0) { p.health = 0; this.room.rules.onPlayerHealthZero(p, sourceId); }
  }

  damageBuilding(b, amount, sourceId) {
    const src = sourceId ? this.room.players.get(sourceId) : null;
    this.room.buildings.damage(b, amount, src);
  }
}
export { MAX_FX_PER_TICK };
