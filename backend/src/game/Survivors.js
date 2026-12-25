import { XP } from '@zd/shared';

const SPEED = 150;
const RANGE = 380;
const SHOT = { dmg: 14, interval: 0.55, speed: 720 };
const MAX_HP = 160;
const RECRUIT_RANGE = 70;
const KEEP = 90; // allies stay about this far from the player they follow

/**
 * Stranded human survivors (AI). One sometimes appears somewhere on the map with zombies all
 * around them. Walk up to them (or press Use next to them) and they join you: they follow the
 * nearest teammate and shoot zombies and raiders until they die. Zombies hunt them too.
 */
export class Survivors {
  constructor(room) {
    this.room = room;
    this.list = new Map();
    this._tmp = { x: 0, y: 0 };
  }

  /** Spawn a stranded survivor in a house (or out in the wilds) with zombies already on them. */
  spawnStranded(team, wave, spec) {
    const room = this.room;
    if ([...this.list.values()].some((s) => s.team === team && s.state === 0)) return null;
    const { mid, size } = room.map, houses = (room.map.houses ?? []).filter((h) => h.x > mid.x0 && h.x < mid.x1 && h.y > mid.y0 && h.y < mid.y1); // (not out in the big land)
    let x, y;
    if (houses.length) {
      const h = houses[Math.floor(room.rng() * houses.length)];
      x = h.x; y = h.y;
    } else {
      const a = room.rng() * Math.PI * 2, r = (mid.x1 - mid.x0) * 0.32;
      x = size / 2 + Math.cos(a) * r; y = size / 2 + Math.sin(a) * r;
    }
    room.move.resolveCircle(x, y, 12, this._tmp);
    const s = {
      id: room.nextId(), team, x: this._tmp.x, y: this._tmp.y, aim: 0, hp: MAX_HP, maxHp: MAX_HP,
      state: 0, cd: 0, shot: false, isAlly: true, dead: false, stuck: 0,
      get alive() { return !this.dead; }, get health() { return this.hp; }, get maxHealth() { return this.maxHp; },
    };
    this.list.set(s.id, s);
    // the zombies that have them cornered (part of this wave)
    const n = 3 + Math.floor(wave / 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, r = 150 + room.rng() * 90;
      room.zsys.spawn(wave >= 4 && i % 3 === 0 ? 'runner' : 'walker', team, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, { hpMult: spec.hpMult, dmgMult: spec.dmgMult });
    }
    room.event({ k: 'surv', id: s.id, team, x: Math.round(s.x), y: Math.round(s.y) });
    return s;
  }

  _recruit(s, p) {
    s.state = 1;
    this.room.event({ k: 'hjoin', id: s.id, by: p.id });
    this.room.addXp(p, XP.rescue);
  }

  /** Use pressed next to a stranded survivor: they join. */
  recruitNear(p) {
    for (const s of this.list.values()) {
      if (s.state === 0 && s.team === p.team && !p.zombie && Math.hypot(s.x - p.x, s.y - p.y) <= RECRUIT_RANGE + 20) { this._recruit(s, p); return true; }
    }
    return false;
  }

  damage(s, amount) {
    if (s.dead || amount <= 0) return;
    s.hp -= amount;
    const room = this.room;
    if (room.fxBudget() > 0) room.fx('hhurt', s.x, s.y, { h: s.id });
    if (s.hp <= 0) {
      s.dead = true;
      this.list.delete(s.id);
      room.fx('hdie', s.x, s.y, { h: s.id });
      room.event({ k: 'hx', id: s.id });
    }
  }

  forEachAlive(team, fn) { for (const s of this.list.values()) if (!s.dead && s.team === team) fn(s); }

  update(dt) {
    const room = this.room;
    for (const s of this.list.values()) {
      if (s.dead) continue;
      s.cd -= dt;
      s.shot = false;
      // nearest teammate (to follow / be found by)
      let lead = null, ld = Infinity;
      for (const p of room.players.values()) {
        if (!p.alive || p.zombie || p.team !== s.team) continue;
        const d = Math.hypot(p.x - s.x, p.y - s.y);
        if (d < ld) { ld = d; lead = p; }
      }
      if (s.state === 0 && lead && ld <= RECRUIT_RANGE) this._recruit(s, lead);

      // shoot the nearest zombie / raider they can see
      let target = null, td = RANGE;
      room.zhash.forEachNear(s.x, s.y, RANGE, (z) => {
        if (z.dead || z.team !== s.team) return;
        const d = Math.hypot(z.x - s.x, z.y - s.y);
        if (d < td) { td = d; target = z; }
      });
      if (target) {
        s.aim = Math.atan2(target.y - s.y, target.x - s.x);
        if (s.cd <= 0 && room.lineClear(s.x, s.y, target.x, target.y)) {
          s.cd = SHOT.interval;
          s.shot = true;
          const a = s.aim + (room.rng() - 0.5) * 0.08;
          room.combat.spawn({ kind: 'bullet', x: s.x + Math.cos(a) * 14, y: s.y + Math.sin(a) * 14, angle: a, speed: SHOT.speed, range: RANGE + 40, damage: SHOT.dmg * (1 + 0.03 * Math.max(0, room.maxWave)), team: s.team });
          room.fx('shot', s.x, s.y, { a, w: 'pistol', h: s.id });
        }
      } else if (s.hp < s.maxHp) s.hp = Math.min(s.maxHp, s.hp + 3 * dt); // catches their breath when it's quiet

      // allies follow; if they get hopelessly separated they catch up off-screen
      if (s.state === 1 && lead) {
        if (ld > 900) {
          const a = room.rng() * Math.PI * 2;
          room.move.resolveCircle(lead.x + Math.cos(a) * 60, lead.y + Math.sin(a) * 60, 12, this._tmp);
          s.x = this._tmp.x; s.y = this._tmp.y;
        } else if (ld > KEEP) {
          const dx = (lead.x - s.x) / ld, dy = (lead.y - s.y) / ld;
          const sp = SPEED * (ld > 260 ? 1.25 : 1) * dt;
          room.move.resolveCircle(s.x + dx * sp, s.y + dy * sp, 12, this._tmp);
          s.x = this._tmp.x; s.y = this._tmp.y;
          if (!target) s.aim = Math.atan2(dy, dx);
        }
      }
    }
  }

  /** Snapshot rows: [id, x, y, aim, hp%, state (0 stranded, 1 ally), shot this tick] */
  netRows(fx, fy, R2) {
    if (!this.list.size) return null;
    const out = [];
    for (const s of this.list.values()) {
      const dx = s.x - fx, dy = s.y - fy;
      if (s.state === 0 || dx * dx + dy * dy <= R2) out.push([s.id, Math.round(s.x * 10) / 10, Math.round(s.y * 10) / 10, Math.round(s.aim * 100) / 100, Math.max(1, Math.ceil((s.hp / s.maxHp) * 100)), s.state, s.shot ? 1 : 0]);
    }
    return out.length ? out : null;
  }
}
