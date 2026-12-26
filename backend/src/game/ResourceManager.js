import { ByPlace, RULES, RES, XP, WEAPONS, FOUND_GUNS, SOLID_KINDS, AMMO, GEAR, bagRoom, foundGun, slotsUsed, insideHouse, SEARCH_KINDS, searchDist } from '@zd/shared';

const NODE_KINDS = new Set(['tree', 'rock', 'iron', 'gold']);
const NODE_RES = { tree: 'wood', rock: 'stone', iron: 'iron', gold: 'gold' };

/**
 * One player's bag. Holds whole units of each resource in a limited number of slots
 * (see BAG in shared rules): anything that doesn't fit is lost, so a full bag is a real choice.
 * Gold lies in a pocket of its own and always fits.
 */
export class ResourcePool {
  constructor(start, slots = 6) {
    this.res = { wood: 0, stone: 0, iron: 0, gold: 0 };
    this.slots = slots;
    this.dirty = true;
    this.full = false; // set when the last add didn't fit (the room tells the player)
    for (const r of RES) this.add(r, start?.[r] ?? 0);
    this.full = false;
  }
  /** Adds as much as fits; returns how much was added. */
  add(r, n) {
    n = Math.floor(n);
    if (n <= 0) return 0;
    const got = Math.min(n, bagRoom(this.res, this.slots, r));
    if (got < n) this.full = true;
    if (got > 0) { this.res[r] += got; this.dirty = true; }
    return got;
  }
  room(r) { return bagRoom(this.res, this.slots, r); }
  get used() { return slotsUsed(this.res); }
  can(cost) { return RES.every((r) => this.res[r] >= (cost[r] ?? 0)); }
  spend(cost) { for (const r of RES) this.res[r] -= cost[r] ?? 0; this.dirty = true; }
  refund(cost) { for (const [r, n] of Object.entries(cost)) this.add(r, n); }
  take(r, n) { const t = Math.min(this.res[r], n); this.res[r] -= t; if (t) this.dirty = true; return t; }
}

/**
 * Harvestable map objects (trees / rocks / steel / gold) and searchable crates. Server-authoritative:
 * clients only see hp fractions and "gone / back" events. Crates are PERSONAL: every player can
 * search each one, and it refills for that player a few minutes later.
 */
export class ResourceManager {
  constructor(room) {
    this.room = room;
    this.nodes = new Map(); // id -> node
    this.crates = new Map(); // id -> {o, searched: Map(playerId -> time it refills)}
    this.gone = new Set(); // nodes that are used up and grow back
    this.guns = {}; // what is left of the 100 guns that lie on the map (see FOUND_GUNS)
    this.nodesAt = new ByPlace(); this.cratesAt = new ByPlace(); // both again, by place
    this.houses = new Map((room.map.houses ?? []).map((h) => [h.id, h]));
    for (const o of room.map.objects) {
      if (NODE_KINDS.has(o.kind)) {
        const n = { o, kind: o.kind, hp: RULES.nodeHp[o.kind], max: RULES.nodeHp[o.kind], alive: true, respawnAt: 0 };
        this.nodes.set(o.id, n);
        this.nodesAt.add(n, o);
      } else if (SEARCH_KINDS.has(o.kind) && !room.rules.noLoot) {
        const c = { o, searched: new Map() };
        this.crates.set(o.id, c);
        this.cratesAt.add(c, o);
      }
    }
  }

  /** Adds `amount` (may be fractional: it carries over between hits) of `res` to the player's bag. */
  give(player, res, amount) {
    const room = this.room;
    const pool = room.poolOf(player);
    if (!pool) return 0;
    player.frac[res] += amount;
    const whole = Math.floor(player.frac[res] + 1e-9);
    if (whole <= 0) return 0;
    player.frac[res] -= whole;
    const got = pool.add(res, whole);
    if (got < whole) room.bagFull(player, res);
    return got;
  }

  /** Apply a gathering hit. Returns the amount gained (or 0 if the weapon cannot gather). */
  hit(player, node, weaponId) {
    const g = WEAPONS[weaponId].gather?.[node.kind];
    if (!g || !node.alive) return 0;
    node.hp -= g.dmg;
    const res = NODE_RES[node.kind];
    let gain = g.yield;
    const room = this.room;
    if (node.hp <= 0) {
      node.alive = false;
      node.hp = 0;
      this.gone.add(node);
      node.respawnAt = room.time + room.cfg.nodeRespawnSeconds[node.kind];
      gain += room.cfg.nodeFinalBonus[node.kind];
      room.removeNodeCollider(node.o);
      room.event({ k: 'n', id: node.o.id, hp: 0 });
    } else room.event({ k: 'n', id: node.o.id, hp: Math.max(1, Math.round((node.hp / node.max) * 100)) });
    gain *= player.mods?.yield ?? 1;
    const got = this.give(player, res, gain);
    player.gathered += got;
    room.rules.onGather?.(player, res, got);
    room.addXp(player, got * XP.piece[res]);
    room.fx('gather', node.o.x, node.o.y, { res, n: got });
    return got;
  }

  nearestInCone(x, y, aim, range, arc) {
    let best = null, bd = Infinity;
    for (const n of this.nodesAt.near(x, y, range + 20)) {
      if (!n.alive) continue;
      const dx = n.o.x - x, dy = n.o.y - y;
      const d = Math.hypot(dx, dy) - (n.o.r ?? 16);
      if (d > range) continue;
      let da = Math.atan2(dy, dx) - aim;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > arc / 2 + 0.35) continue;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /** Nearest crate this player can search right now. */
  nearestCrate(p, range) {
    let best = null, bd = range;
    for (const c of this.cratesAt.near(p.x, p.y, range + 40)) {
      if ((c.searched.get(p.id) ?? -Infinity) > this.room.time) continue;
      if (c.o.house !== undefined && !insideHouse(this.houses.get(c.o.house), p.x, p.y)) continue; // no looting through walls
      const d = searchDist(c.o, p.x, p.y);
      if (d <= bd) { bd = d; best = c; }
    }
    return best;
  }

  /**
   * Search a crate (variant 0, outdoors) or a cupboard / fridge (indoors, better loot).
   * Mostly basic supplies; steel sometimes, gold rarely, and indoors a small chance of a weapon or a medkit.
   */
  search(p, c) {
    const room = this.room, rng = room.rng;
    const until = room.time + room.cfg.containerRefillSeconds;
    c.searched.set(p.id, until);
    room.emitTo(p.id, 'match:searched', { id: c.o.id, t: room.cfg.containerRefillSeconds });
    const found = [];
    const add = (r, n) => { const got = this.give(p, r, n); if (got) found.push([r, got]); };
    const gear = (id) => { if (p.gear[id] < GEAR[id].max) { p.gear[id]++; found.push([id, 1]); return true; } return false; };
    if (c.o.kind === 'wreck') return this._salvage(p, c, found, add, gear);
    const indoor = (c.o.variant ?? 0) > 0;
    add('wood', 6 + Math.floor(rng() * 10));
    if (rng() < 0.7) add('stone', 4 + Math.floor(rng() * 8));
    if (rng() < (indoor ? 0.45 : 0.25)) add('iron', 2 + Math.floor(rng() * (indoor ? 6 : 4)));
    if (rng() < (indoor ? 0.08 : 0.04)) add('gold', 1 + Math.floor(rng() * 2));
    const ammo = (kind, n) => { if (p.reserve[kind] === undefined) return; const before = p.reserve[kind]; p.addAmmo(kind, n); if (p.reserve[kind] > before) found.push([kind, p.reserve[kind] - before]); };
    if (rng() < 0.6) ammo('pistol', 8 + Math.floor(rng() * 10));
    const w = p.weapon;
    if (w.ammo && w.ammo !== 'pistol' && rng() < 0.4) ammo(w.ammo, Math.max(1, Math.round(AMMO[w.ammo].pack / 3)));
    let item = null;
    if (indoor && rng() < (c.o.variant === 2 ? 0.1 : 0.07)) gear('antidote'); // medicine in the kitchen and cupboards
    if (indoor) {
      const roll = rng();
      if (roll < (room.rules.weaponLoot ?? 0.04)) item = this._gun(p, ammo);
      else if (roll < 0.2 && p.health < p.maxHealth) { p.health = Math.min(p.maxHealth, p.health + 35); item = 'medkit'; }
    }
    room.addXp(p, XP.crate);
    room.fx('loot', c.o.x, c.o.y, { p: p.id, rare: !!item || found.some(([r]) => r === 'gold'), item, found });
    p.dirty = true;
    return { ok: true, found, item };
  }

  /**
   * A wrecked car: whatever still works can be taken. Mostly steel scrap and fuel from the tank, sometimes
   * ammo and a first-aid kit from the glovebox, now and then the gun somebody left in it.
   */
  _salvage(p, c, found, add, gear) {
    const room = this.room, rng = room.rng;
    add('iron', 2 + Math.floor(rng() * 5));
    if (rng() < 0.5) add('stone', 2 + Math.floor(rng() * 5)); // glass and bits of engine block
    if (rng() < 0.3) add('wood', 3 + Math.floor(rng() * 6)); // seats and a pallet in the boot
    if (rng() < 0.05) add('gold', 1);
    const ammo = (kind, n) => { if (p.reserve[kind] === undefined) return; const before = p.reserve[kind]; p.addAmmo(kind, n); if (p.reserve[kind] > before) found.push([kind, p.reserve[kind] - before]); };
    if (rng() < 0.55) ammo('fuel', 20 + Math.floor(rng() * 30));
    if (rng() < 0.45) ammo('pistol', 10 + Math.floor(rng() * 12));
    if (rng() < 0.2) ammo(rng() < 0.5 ? 'shell' : 'rifle', 8 + Math.floor(rng() * 10));
    let item = null;
    const roll = rng();
    if (roll < 0.06) gear('antidote');
    else if (roll < 0.2 && p.health < p.maxHealth) { p.health = Math.min(p.maxHealth, p.health + 30); item = 'medkit'; }
    else if (roll < 0.2 + (room.rules.weaponLoot ?? 0.03)) item = this._gun(p, ammo);
    room.addXp(p, XP.wreck);
    room.fx('loot', c.o.x, c.o.y, { p: p.id, rare: !!item || found.some(([r]) => r === 'gold' || r === 'antidote'), item, found, wreck: 1 });
    p.dirty = true;
    return { ok: true, found, item };
  }

  /** One of the guns that lie on the map, with ammo. Whoever has it already gets only the ammo. Returns the new gun. */
  _gun(p, ammo) {
    if (!Object.values(this.guns).some(Boolean)) this.guns = { ...FOUND_GUNS }; // (the next hundred)
    const id = foundGun(this.guns, this.room.rng()), { ammo: kind } = WEAPONS[id], isNew = p.giveWeapon(id);
    this.guns[id]--;
    ammo(kind, AMMO[kind].pack);
    return isNew ? id : null;
  }

  /** Ids of crates this player searched and the seconds until each refills (for (re)joining clients). */
  searchedBy(p) {
    const out = [];
    for (const c of this.crates.values()) {
      const t = (c.searched.get(p.id) ?? 0) - this.room.time;
      if (t > 0) out.push([c.o.id, Math.ceil(t)]);
    }
    return out;
  }

  update() {
    const room = this.room;
    for (const n of this.gone) {
      if (room.time < n.respawnAt) continue;
      if (!room.canRespawnNode(n.o)) { n.respawnAt = room.time + 8; continue; }
      this.gone.delete(n);
      n.alive = true;
      n.hp = n.max;
      room.restoreNodeCollider(n.o);
      room.event({ k: 'n', id: n.o.id, hp: 100 });
    }
  }

  /** Current state for clients that (re)join mid-match: only what deviates from the pristine map. */
  snapshotState() {
    const nodes = [];
    for (const n of this.nodes.values()) if (!n.alive || n.hp < n.max) nodes.push([n.o.id, n.alive ? Math.max(1, Math.round((n.hp / n.max) * 100)) : 0]);
    return { nodes };
  }
}
export { SOLID_KINDS };
