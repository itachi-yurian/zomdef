import { CLASSES, PLAYER, RULES, XP } from '@zd/shared';
import { PSTATE } from './Player.js';

const fail = (error) => ({ ok: false, error });
const HEAL_EVERY = 0.5;
const LOOKS = 4; // a mini turret checks this many of the nearest for a free line of fire

/**
 * The special moves of the classes (see shared/classes): what happens when the button is pressed, and what stays
 * where it was put for a while (healing circles, mini turrets). What a player does to themselves, the Tank's shield
 * and the Soldier's rage, is `moveLeft` on the player: Combat and ZombieSystem ask for it. The numbers are the
 * player's own (`ownMove`): their skills can change them, and add something (see shared/skills).
 */
export class ClassMoves {
  constructor(room) {
    this.room = room;
    this.stays = new Map(); // id -> {id, k: 'heal' | 'mini', x, y, left, life, team, by, …}
  }

  /** Every tick, for everybody with a class: the move wears off, and gets ready again. */
  tick(p, dt) {
    if (p.moveCd > 0 && (p.moveCd -= dt) <= 0) { p.moveCd = 0; p.dirty = true; }
    if (p.moveLeft > 0 && ((p.moveLeft -= dt) <= 0 || !p.alive || p.zombie)) { p.moveLeft = 0; p.dirty = true; }
    if (p.boostLeft > 0 && ((p.boostLeft -= dt) <= 0 || !p.alive || p.zombie)) { p.boostLeft = 0; p.boost = 1; }
  }

  /** The button was pressed. `at`: how they aimed it, {a, d} (only what is thrown can be aimed). */
  use(p, at = {}) {
    const move = p.ownMove;
    if (!move) return fail('no_class');
    if (!p.alive) return fail('not_alive');
    if (p.riding) return fail('riding');
    if (p.moveCd > 0) return fail('not_ready');
    this[p.cls](p, move, at);
    p.moveCd = move.cooldown;
    p.dirty = true;
    this.room.fx('move', p.x, p.y, { p: p.id, c: p.cls, r: move.shock?.radius }); // (r: with a shockwave, this far)
    return { ok: true };
  }

  /** A healing circle where they stand, for everybody on their side. */
  medic(p, m) {
    this._stay({ k: 'heal', x: p.x, y: p.y, left: m.seconds, r: m.radius, heal: m.heal, burn: (m.burn ?? 0) * p.dmgMult, next: 0, follow: !!m.follow, lift: m.lift ? new Map() : null }, p);
    if (m.boost) { p.boost = m.boost; p.boostLeft = m.seconds; }
  }

  /** A mini turret in front of them (or two, side by side). It is no building: nobody bumps into it, and nothing can break it. */
  engineer(p, m) {
    for (let i = 0; i < m.count; i++) {
      const a = p.aim + (i - (m.count - 1) / 2) * 1.2, x = p.x + Math.cos(a) * 34, y = p.y + Math.sin(a) * 34, free = !this.room.move.circleBlocked(x, y, 12);
      this._stay({ k: 'mini', x: free ? x : p.x, y: free ? y : p.y, left: m.seconds, a: p.aim, damage: m.damage * p.dmgMult, cool: 0.4 + i * (m.interval / m.count) }, p);
    }
  }

  tank(p, m) {
    p.moveLeft = m.seconds;
    this.room.zhash.forEachNear(p.x, p.y, m.taunt, (z) => { z.retarget = 0; }); // they look up at once
    if (m.shock) this._shock(p, m.shock);
  }

  /** Shockwave: it throws back whatever is close. */
  _shock(p, { radius, damage, kb }) {
    this.room.zhash.forEachNear(p.x, p.y, radius + 40, (z) => {
      const d = Math.hypot(z.x - p.x, z.y - p.y) / (radius + z.radius);
      if (!z.dead && d < 1) this.room.combat.damageZombie(z, damage * p.dmgMult, p.id, null, { kb: kb * (1 - d * 0.5), dir: Math.atan2(z.y - p.y, z.x - p.x), hand: true });
    });
  }

  /** What is left of a hit on `p` while a Tank who knows how holds the shield next to them. */
  cover(p) {
    for (const q of this.room.players.values()) {
      const c = q.move === 'tank' && q !== p && q.alive && q.ownMove.cover;
      if (c && !this.room.hostile(p, q) && Math.hypot(q.x - p.x, q.y - p.y) < c.radius) return c.part;
    }
    return 1;
  }

  /** `p` has beaten a zombie: that can make a rage go on for longer. */
  kill(p) {
    const more = p.move === 'soldier' && p.ownMove.more;
    if (!more || p.moveMore >= p.ownMove.moreMost) return;
    p.moveLeft += more;
    p.moveMore += more;
    p.dirty = true;
  }

  soldier(p, m) {
    p.moveLeft = m.seconds;
    p.moveMore = 0;
    p.reloadLeft = 0; p.attackCd = 0;
    const w = p.weapon, slot = p.weapons.get(p.cur);
    if (!slot || w.type !== 'ranged') return;
    const n = Math.min(w.magazine - slot.mag, p.reserve[w.ammo]);
    slot.mag += n; p.reserve[w.ammo] -= n;
  }

  /** The bomb flies straight ahead until it hits something, or in a high arc to a spot `d` away: over everybody's heads. */
  demolisher(p, m, { a = p.aim, d }) {
    const far = d === undefined ? m.range : Math.max(m.nearest, Math.min(m.range, d)) - 16;
    this.room.combat.spawn({
      kind: 'sticky', x: p.x + Math.cos(a) * 16, y: p.y + Math.sin(a) * 16, angle: a, speed: m.speed, range: far, lob: d !== undefined,
      damage: m.damage * p.dmgMult, vs: m.vsPlayers, aoe: m.radius * p.mods.blast, kb: m.kb, fuse: m.fuse, cluster: m.cluster, ownerId: p.id, team: p.team, hand: true,
    });
  }

  // ---- what stays for a while -----------------------------------------------------------------------
  _stay(s, p) {
    Object.assign(s, { id: this.room.nextId(), team: p.team, by: p.id, life: s.left });
    this.stays.set(s.id, s);
    this.room.event({ k: 'stay', s: this._net(s) });
  }

  /** t: seconds left, l: of how many, f: it walks with its owner. */
  _net(s) { return { id: s.id, k: s.k, x: Math.round(s.x), y: Math.round(s.y), t: Math.round(s.left * 10) / 10, l: s.life, r: s.r && Math.round(s.r), a: s.a && Math.round(s.a * 100) / 100, by: s.by, f: s.follow ? 1 : undefined }; }
  /** For somebody who joins (again) in the middle of it. */
  netList() { return [...this.stays.values()].map((s) => this._net(s)); }

  _end(s) {
    this.stays.delete(s.id);
    this.room.event({ k: 'stayx', id: s.id });
  }

  update(dt) {
    for (const s of this.stays.values()) {
      s.left -= dt;
      if (s.left <= 0) this._end(s); else if (s.k === 'heal') this._heal(s, dt); else this._shoot(s, dt);
    }
  }

  /** Whoever is knocked down in the circle gets back up, in the time it takes a friend to help them. */
  _lift(s, by, dt) {
    const { room } = this;
    for (const q of room.players.values()) {
      if (q.state !== PSTATE.DOWNED || room.hostileTo(s.team, q) || Math.hypot(q.x - s.x, q.y - s.y) > s.r + PLAYER.radius) { s.lift.delete(q.id); continue; }
      const part = (s.lift.get(q.id) ?? 0) + dt / RULES.reviveSeconds;
      s.lift.set(q.id, part);
      room.rv.set(q.id, Math.min(1, Math.max(part, room.rv.get(q.id) ?? 0)));
      if (part >= 1) room.rules.raise?.(q, q === by ? null : by);
    }
  }

  _heal(s, dt) {
    const { room } = this, part = s.heal * HEAL_EVERY, by = room.players.get(s.by);
    if (s.follow && by?.alive && !by.zombie) { s.x = by.x; s.y = by.y; }
    if (s.lift) this._lift(s, by, dt);
    if ((s.next -= dt) > 0) return;
    s.next += HEAL_EVERY;
    for (const q of room.players.values()) {
      if (!q.alive || q.zombie || (room.rules.pvp && q.team !== s.team) || q.health >= q.maxHealth || Math.hypot(q.x - s.x, q.y - s.y) > s.r + PLAYER.radius) continue;
      const n = Math.min(q.maxHealth - q.health, q.maxHealth * part);
      q.health += n;
      q.dirty = true;
      if (by && by !== q) room.addXp(by, n * XP.heal);
    }
    if (s.burn) room.zhash.forEachNear(s.x, s.y, s.r + 24, (z) => {
      if (!z.dead && Math.hypot(z.x - s.x, z.y - s.y) < s.r + z.radius * 0.5) room.combat.damageZombie(z, s.burn * HEAL_EVERY, s.by, Math.atan2(s.y - z.y, s.x - z.x));
    });
    for (const q of room.survivors.list.values()) if (!q.dead && Math.hypot(q.x - s.x, q.y - s.y) < s.r + PLAYER.radius) q.hp = Math.min(q.maxHp, q.hp + q.maxHp * part);
  }

  _shoot(s, dt) {
    if ((s.cool -= dt) > 1e-6) return;
    const { room } = this, m = CLASSES.engineer.move, seen = [];
    room.zhash.forEachNear(s.x, s.y, m.range, (z) => { const d = Math.hypot(z.x - s.x, z.y - s.y); if (!z.dead && d < m.range) seen.push([d, z]); });
    for (const q of room.players.values()) {
      if (!q.alive || q.invuln > 0 || !room.hostileTo(s.team, q)) continue;
      const d = Math.hypot(q.x - s.x, q.y - s.y);
      if (d < m.range) seen.push([d, q]);
    }
    const at = seen.sort((a, b) => a[0] - b[0]).slice(0, LOOKS).find(([, o]) => room.lineClear(s.x, s.y, o.x, o.y))?.[1];
    if (!at) { s.cool = 0.15; return; } // nobody there: look again in a moment
    s.cool = Math.max(s.cool, -dt) + m.interval; // (on average exactly as fast as it says)
    s.a = Math.atan2(at.y - s.y, at.x - s.x);
    const angle = s.a + (room.rng() - 0.5) * 2 * m.spread;
    room.combat.spawn({ kind: 'bullet', x: s.x + Math.cos(angle) * 14, y: s.y + Math.sin(angle) * 14, angle, speed: m.speed, range: m.range + 20, damage: s.damage, vs: m.vsPlayers, kb: 2, ownerId: s.by, team: s.team });
  }
}
