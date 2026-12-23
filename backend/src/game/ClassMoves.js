import { CLASSES, PLAYER, XP } from '@zd/shared';

const fail = (error) => ({ ok: false, error });
const HEAL_EVERY = 0.5;
const LOOKS = 4; // a mini turret checks this many of the nearest for a free line of fire

/**
 * The special moves of the classes (see shared/classes): what happens when the button is pressed, and what stays
 * where it was put for a while (healing circles, mini turrets). What a player does to themselves, the Tank's shield
 * and the Soldier's rage, is `moveLeft` on the player: Combat and ZombieSystem ask for it.
 */
export class ClassMoves {
  constructor(room) {
    this.room = room;
    this.stays = new Map(); // id -> {id, k: 'heal' | 'mini', x, y, left, team, by, …}
  }

  /** Every tick, for everybody with a class: the move wears off, and gets ready again. */
  tick(p, dt) {
    if (p.moveCd > 0 && (p.moveCd -= dt) <= 0) { p.moveCd = 0; p.dirty = true; }
    if (p.moveLeft > 0 && ((p.moveLeft -= dt) <= 0 || !p.alive || p.zombie)) { p.moveLeft = 0; p.dirty = true; }
  }

  /** The button was pressed. */
  use(p) {
    const move = CLASSES[p.cls]?.move;
    if (!move) return fail('no_class');
    if (!p.alive) return fail('not_alive');
    if (p.riding) return fail('riding');
    if (p.moveCd > 0) return fail('not_ready');
    this[p.cls](p, move);
    p.moveCd = move.cooldown;
    p.dirty = true;
    this.room.fx('move', p.x, p.y, { p: p.id, c: p.cls });
    return { ok: true };
  }

  /** A healing circle where they stand, for everybody on their side. */
  medic(p, m) { this._stay({ k: 'heal', x: p.x, y: p.y, left: m.seconds, r: m.radius, heal: m.heal, burn: (m.burn ?? 0) * p.dmgMult, next: 0 }, p); }

  /** A mini turret in front of them. It is no building: nobody bumps into it, and nothing can break it. */
  engineer(p, m) {
    const x = p.x + Math.cos(p.aim) * 34, y = p.y + Math.sin(p.aim) * 34, free = !this.room.move.circleBlocked(x, y, 12);
    this._stay({ k: 'mini', x: free ? x : p.x, y: free ? y : p.y, left: m.seconds, a: p.aim, damage: m.damage * p.dmgMult, cool: 0.4 }, p);
  }

  tank(p, m) {
    p.moveLeft = m.seconds;
    this.room.zhash.forEachNear(p.x, p.y, m.taunt, (z) => { z.retarget = 0; }); // they look up at once
  }

  soldier(p, m) {
    p.moveLeft = m.seconds;
    p.reloadLeft = 0; p.attackCd = 0;
    const w = p.weapon, slot = p.weapons.get(p.cur);
    if (!slot || w.type !== 'ranged') return;
    const n = Math.min(w.magazine - slot.mag, p.reserve[w.ammo]);
    slot.mag += n; p.reserve[w.ammo] -= n;
  }

  demolisher(p, m) {
    this.room.combat.spawn({
      kind: 'sticky', x: p.x + Math.cos(p.aim) * 16, y: p.y + Math.sin(p.aim) * 16, angle: p.aim, speed: m.speed, range: m.range,
      damage: m.damage * p.dmgMult, vs: m.vsPlayers, aoe: m.radius * p.mods.blast, kb: m.kb, fuse: m.fuse, ownerId: p.id, team: p.team, hand: true,
    });
  }

  // ---- what stays for a while -----------------------------------------------------------------------
  _stay(s, p) {
    Object.assign(s, { id: this.room.nextId(), team: p.team, by: p.id });
    this.stays.set(s.id, s);
    this.room.event({ k: 'stay', s: this._net(s) });
  }

  _net(s) { return { id: s.id, k: s.k, x: Math.round(s.x), y: Math.round(s.y), t: Math.round(s.left * 10) / 10, r: s.r, a: s.a && Math.round(s.a * 100) / 100, by: s.by }; }
  /** For somebody who joins (again) in the middle of it. */
  netList() { return [...this.stays.values()].map((s) => this._net(s)); }

  _end(s) {
    this.stays.delete(s.id);
    this.room.event({ k: 'stayx', id: s.id });
  }

  /** A new round: nothing is left over from the last one, and everybody's move is ready. */
  clear() {
    for (const s of [...this.stays.values()]) this._end(s);
    for (const p of this.room.players.values()) { p.moveCd = 0; p.moveLeft = 0; }
  }

  update(dt) {
    for (const s of this.stays.values()) {
      s.left -= dt;
      if (s.left <= 0) this._end(s); else if (s.k === 'heal') this._heal(s, dt); else this._shoot(s, dt);
    }
  }

  _heal(s, dt) {
    if ((s.next -= dt) > 0) return;
    s.next += HEAL_EVERY;
    const { room } = this, part = s.heal * HEAL_EVERY, by = room.players.get(s.by);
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
