import { BASE, BUILDINGS, TILE_SIZE, ZOMBIES, upgradeCost, repairCost } from '@zd/shared';

const T = TILE_SIZE;
/**
 * Where bots put things: [what, dx, dy, from wave], in tiles from the core's corner (the core covers 0..1).
 * CAMP is the shared base in co-op: a loose ring that leaves room for what people build.
 * FORT is a home of one's own (Homes, Versus): guns in the corners, then a wall with a door, then more outside.
 */
const CAMP = [
  ['gun', 5, -5, 1], ['gun', -5, 5, 1], ['crafting_station', -5, 0, 2], ['gun', -5, -5, 2], ['gun', 5, 5, 3], ['gun', 8, 0, 4],
  ['storage', 5, 1, 5], ['gun', -8, 1, 5], ['gun', 0, -8, 6], ['repair_station', -2, 5, 7], ['gun', 1, 8, 7], ['generator', 2, -5, 8],
  ['gun', 9, -5, 9], ['gun', -9, 5, 10], ['frost_tower', -9, -4, 10], ['frost_tower', 9, 5, 11],
];
const FORT = [
  ['gun', 2, -2, 1], ['gun', -2, 2, 1], ['gun', 2, 2, 2], ['crafting_station', -2, -2, 2], ['ring', 0, 0, 2],
  ['gun', -6, 0, 4], ['gun', 6, 0, 5], ['gun', 0, -6, 6], ['storage', -6, -4, 6], ['repair_station', 6, -4, 7],
  ['gun', 5, 6, 8], ['gun', -5, 6, 9], ['generator', -6, 3, 9], ['frost_tower', 3, -6, 10],
];
const GUNS = new Set(['basic_turret', 'machine_gun_turret', 'sniper_turret', 'flame_turret']);
const NEAR = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [0, 2], [-2, 0], [0, -2]];

/** The building plan of one team, shared by its bots so they don't all do the same thing. */
export class Architect {
  constructor(room, team, fort) {
    this.room = room;
    this.team = team;
    this.fort = fort;
    this.claims = new Map(); // what -> {by, until}
    this.bad = new Map(); // spots that didn't work -> until
    this._calm = 0; this._calmFrom = 0; this._calmAt = -1;
  }

  claim(key, by, secs = 4) { this.claims.set(key, { by, until: this.room.time + secs }); }
  taken(key, by) { const c = this.claims.get(key); return !!c && c.by !== by && c.until > this.room.time; }

  mine() { const out = []; for (const b of this.room.buildings.list.values()) if (b.team === this.team) out.push(b); return out; }

  /** Which gun goes in the n-th spot: cheap ones first, steel and gold once there is some to be had. */
  _gun(n, wave, p) {
    const r = this.room.poolOf(p).res;
    if (wave >= 8 && n % 4 === 3 && r.gold >= 6) return 'sniper_turret';
    if (wave >= 3 && n % 2 === 1 && r.iron >= 12) return 'machine_gun_turret';
    return 'basic_turret';
  }

  _spot(p, type, tx, ty, rot = 0) {
    const key = `${type}:${tx}:${ty}`;
    if ((this.bad.get(key) ?? 0) > this.room.time) return null;
    for (const [ox, oy] of BUILDINGS[type].size[0] === 1 ? [[0, 0]] : NEAR) {
      const at = { type, tx: tx + ox, ty: ty + oy, rot };
      if (!this._byDoor(at) && this.room.buildings.check(p, at).ok) return at;
    }
    this.bad.set(key, this.room.time + 45);
    return null;
  }

  /** Keep the way through every door free. */
  _byDoor({ type, tx, ty }) {
    const [w, h] = BUILDINGS[type].size;
    if (w === 1) return false;
    for (const b of this.room.buildings.list.values()) {
      if (!BUILDINGS[b.type].gate) continue;
      if (tx < b.tx + b.w + 1 && tx + w > b.tx - 1 && ty < b.ty + b.h + 2 && ty + h > b.ty - 2) return true;
    }
    return false;
  }

  /**
   * The next few things worth building for `p` when wave `wave` is coming, most important first:
   * {type, tx, ty, rot, cost, key}, or {upgrade: id, ...} once the plan for that wave stands.
   */
  next(p, wave, limit = 3) {
    const core = this.room.buildings.coreOf(this.team), out = [];
    if (!core) return out;
    const have = this.mine(), count = new Map();
    let guns = 0;
    for (const b of have) { count.set(b.type, (count.get(b.type) ?? 0) + 1); if (GUNS.has(b.type)) guns++; }
    const wantGuns = Math.min(10, 2 + Math.floor(wave * 0.8));
    let n = 0;
    for (const [what, dx, dy, from] of this.fort ? FORT : CAMP) {
      if (from > wave || out.length >= limit) break;
      if (what === 'ring') { const w = this._ring(p, core); if (w) out.push(w); continue; }
      const gun = what === 'gun';
      if (gun) n++;
      if (gun ? guns >= wantGuns || guns >= n : count.has(what)) continue; // people may have built it already, somewhere else
      const type = gun ? this._gun(n - 1, wave, p) : what;
      const key = `${what}:${dx}:${dy}`;
      if (this.taken(key, p.id)) continue;
      const at = this._spot(p, type, core.tx + dx, core.ty + dy);
      if (at) out.push({ ...at, key, cost: BUILDINGS[type].build });
    }
    if (out.length < limit) { const up = this._upgrade(p, have, wave); if (up) out.push(up); }
    return out;
  }

  /** The wall of a fort, piece by piece, with a door at the bottom. */
  _ring(p, core) {
    const x0 = core.tx + BASE.from, y0 = core.ty + BASE.from, x1 = core.tx + BASE.to, y1 = core.ty + BASE.to, door = core.tx + BASE.door, B = this.room.buildings;
    let walls = 0;
    const open = [];
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (tx !== x0 && tx !== x1 && ty !== y0 && ty !== y1) continue;
      if (ty === y1 && (tx === door || tx === door + 1)) continue;
      if (B.occupied(tx, ty)) { walls++; continue; }
      open.push([tx, ty]);
    }
    if (walls >= 16 && !B.occupied(door, y1) && !B.occupied(door + 1, y1)) {
      const at = { type: 'wood_gate', tx: door, ty: y1, rot: 0 };
      if (B.check(p, at).ok) return { ...at, key: 'gate', cost: BUILDINGS.wood_gate.build };
    }
    for (const [tx, ty] of open) {
      const key = `wall:${tx}:${ty}`;
      if (this.taken(key, p.id)) continue;
      const at = this._spot(p, 'wood_wall', tx, ty);
      if (at) return { ...at, key, cost: BUILDINGS.wood_wall.build };
    }
    return null;
  }

  _upgrade(p, have, wave) {
    let best = null, bs = Infinity;
    const top = wave >= 9 ? 3 : wave >= 3 ? 2 : 1;
    for (const b of have) {
      const wall = b.type === 'wood_wall' || b.type === 'wood_gate', shop = b.type === 'crafting_station'; // (a better station: more stars for guns)
      if (!GUNS.has(b.type) && !((wall || shop) && wave >= 6)) continue;
      if (b.level >= (wall || (shop && wave < 10) ? 2 : top) || this.taken(`up:${b.id}`, p.id)) continue;
      const s = b.level * 10 + (wall ? 5 : shop ? 2 : 0) + Math.hypot(b.x - p.x, b.y - p.y) / 1000;
      if (s < bs) { bs = s; best = b; }
    }
    return best ? { upgrade: best.id, x: best.x, y: best.y, key: `up:${best.id}`, cost: upgradeCost(best.type, best.level) } : null;
  }

  /** Seconds until zombies can be at the base (what a trip into the woods has to fit into). */
  calm() {
    const room = this.room;
    if (this._calmAt > room.time) return this._calm - (room.time - this._calmFrom);
    const home = room.buildings.coreOf(this.team), wm = room.waves.get(this.team);
    let t = 60;
    if (wm?.phase === 'prep') t = wm.timer + 13; // they have to walk here first
    if (home) for (const z of room.zombies.values()) {
      if (z.team !== this.team || z.dead) continue;
      t = Math.min(t, Math.max(0, Math.hypot(z.x - home.x, z.y - home.y) - 380) / (ZOMBIES[z.type].speed * 1.1));
    }
    this._calm = t; this._calmFrom = room.time; this._calmAt = room.time + 0.7;
    return t;
  }

  /** The most damaged building this player could repair now. */
  broken(p, below = 0.6) {
    const pool = this.room.poolOf(p);
    let best = null, bs = below;
    for (const b of this.mine()) {
      const f = b.hp / b.maxHp - (b.type === 'core' ? 0.15 : 0);
      if (f >= bs || this.taken(`fix:${b.id}`, p.id)) continue;
      const cost = repairCost(b.type, b.hp, b.maxHp);
      if (!cost || !pool.can(cost)) continue;
      bs = f; best = b;
    }
    return best;
  }
}
export { T, GUNS };
