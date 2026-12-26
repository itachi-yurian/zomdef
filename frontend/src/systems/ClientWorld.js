import { ByPlace, CollisionWorld, DECOR_KINDS, BUILDINGS, TILE_SIZE, checkPlacement, buildingSize, RULES, canAfford, costFor, insideHouse, SEARCH_KINDS, searchDist, wadeOf, inLava } from '@zd/shared';

const NODE_KINDS = new Set(['tree', 'rock', 'iron', 'gold']);

/**
 * Client mirror of the world state the server announces: buildings, harvest nodes, loot.
 * It owns the collision worlds used for prediction and placement previews. It never decides
 * anything — it only applies what the server says (events + init).
 */
export class ClientWorld {
  constructor(map) {
    this.map = map;
    this.n = map.n; // tiles on each side of the map
    this.objects = new Map(map.objects.map((o) => [o.id, o]));
    this.houseById = new Map((map.houses ?? []).map((h) => [h.id, h]));
    this.move = CollisionWorld.fromMap(map); // statics + nodes + blocking buildings (walking, preview)
    this.move.wade = wadeOf(map); // (mud slows you down)
    this.decor = new CollisionWorld(map.size);
    this.crates = new ByPlace(); // what can be searched
    this.nodes = new ByPlace(); // what can be chopped or mined
    this.drums = map.objects.filter((o) => o.kind === 'drum'); // the leaking barrels in the gas
    for (const o of map.objects) {
      if (DECOR_KINDS.has(o.kind)) this.decor.add(o);
      if (SEARCH_KINDS.has(o.kind)) this.crates.add(o);
      if (NODE_KINDS.has(o.kind)) this.nodes.add(o);
    }
    this.nodeHp = new Map(); // id -> 1..100 (absent = untouched), 0 = gone
    this.searched = new Map(); // crate id -> performance.now() when it has loot for you again
    this.buildings = new Map();
    this.occ = new Set();
    this.tile = new Map(); // tile index -> building (for joined walls)
    this.ver = 0; // bumps whenever a building appears or goes, so cached join masks refresh
  }

  /**
   * Which sides of a wall or gate touch another wall/gate (1 N, 2 E, 4 S, 8 W), so the renderer can
   * draw a row of walls as one wall. Gates only join along their long side. Cached until the world changes.
   */
  joinMask(b) {
    if (b._mv === this.ver) return b._mask;
    const N = this.n, joinable = (o) => o.type.endsWith('_wall') || o.type.endsWith('_gate');
    const at = (tx, ty, horizontal) => {
      if (tx < 0 || ty < 0 || tx >= N || ty >= N) return false;
      const o = this.tile.get(ty * N + tx);
      if (!o || o === b || !joinable(o)) return false;
      return !o.type.endsWith('_gate') || (o.w > o.h) === horizontal; // a gate only joins at its ends
    };
    let m = 0;
    const horiz = b.w > b.h, vert = b.h > b.w, single = b.w === b.h;
    if ((single || vert) && at(b.tx, b.ty - 1, false)) m |= 1;
    if ((single || horiz) && at(b.tx + b.w, b.ty, true)) m |= 2;
    if ((single || vert) && at(b.tx, b.ty + b.h, false)) m |= 4;
    if ((single || horiz) && at(b.tx - 1, b.ty, true)) m |= 8;
    b._mv = this.ver; b._mask = m;
    return m;
  }

  applyInit(init) {
    for (const b of this.buildings.values()) this._dropBuilding(b);
    this.buildings.clear();
    this.occ.clear();
    for (const b of init.buildings ?? []) this.addBuilding(b).born = -2; // already standing: no pop-in
    for (const [id, hp] of init.nodes ?? []) this.setNode(id, hp);
    this.searched.clear();
    for (const [id, t] of init.searched ?? []) this.markSearched(id, t);
  }

  isDead(id) { return this.nodeHp.get(id) === 0; }

  /**
   * True if a bullet at (x, y) hits something solid: map obstacles, house walls and live resource
   * nodes, like the server's bullets. Buildings never stop a bullet (shots fly over your own walls).
   */
  shotBlocked(x, y) {
    const r = 2, size = this.map.size;
    if (x < r || y < r || x > size - r || y > size - r) return true;
    let hit = false;
    this.move.query(x - r, y - r, x + r, y + r, (c) => {
      if (hit || typeof c.id === 'string') return; // building colliders have string ids
      if (c.w !== undefined) {
        const nx = Math.max(c.x - c.w / 2, Math.min(x, c.x + c.w / 2)), ny = Math.max(c.y - c.h / 2, Math.min(y, c.y + c.h / 2));
        if ((x - nx) ** 2 + (y - ny) ** 2 < r * r) hit = true;
      } else if ((x - c.x) ** 2 + (y - c.y) ** 2 < (r + c.r) ** 2) hit = true;
    });
    return hit;
  }

  /** What something that stopped at (x, y) has hit: wood, stone or metal (or just earth). */
  stuffAt(x, y) {
    let what = 'dirt', bd = 16;
    this.move.query(x - bd, y - bd, x + bd, y + bd, (c) => {
      const d = c.w !== undefined ? Math.hypot(Math.max(0, Math.abs(x - c.x) - c.w / 2), Math.max(0, Math.abs(y - c.y) - c.h / 2)) : Math.max(0, Math.hypot(x - c.x, y - c.y) - c.r);
      if (d >= bd) return;
      bd = d;
      what = typeof c.id === 'string' ? this.madeOf(c.x, c.y) : c.kind === 'tree' || c.kind === 'hwall' ? 'wood' : c.kind === 'wreck' || c.kind === 'drum' ? 'metal' : 'stone';
    });
    return what;
  }

  markSearched(id, seconds) { this.searched.set(id, performance.now() + seconds * 1000); }
  isSearched(id) {
    const t = this.searched.get(id);
    if (t === undefined) return false;
    if (t > performance.now()) return true;
    this.searched.delete(id);
    return false;
  }

  /** Nearest crate you can search within `r` (for the on-screen hint). */
  crateNear(x, y, r) {
    if (this.noLoot) return null;
    let best = null, bd = r;
    for (const o of this.crates.near(x, y, r + 40)) {
      if (o.house !== undefined && !insideHouse(this.houseById.get(o.house), x, y)) continue; // not through walls
      const d = searchDist(o, x, y);
      if (d <= bd && !this.isSearched(o.id)) { bd = d; best = o; }
    }
    return best;
  }

  /**
   * Mirror of the server's automatic doors for the local player, so walking up to your own door
   * doesn't bump into it while the server's "open" message is on its way. The server still decides.
   */
  autoGates(me, team) {
    if (!me) return;
    for (const b of this.buildings.values()) {
      if (!BUILDINGS[b.type].gate || b.team !== team || b.open) continue;
      const horiz = b.w >= b.h, hw = (b.w * TILE_SIZE) / 2, hh = (b.h * TILE_SIZE) / 2;
      const along = horiz ? hw : hh, across = (horiz ? hh : hw) + 20;
      const da = Math.abs(horiz ? me.x - b.x : me.y - b.y), dc = Math.abs(horiz ? me.y - b.y : me.x - b.x);
      const want = da <= along - 4 && dc <= across;
      if (want && b.collider) { this.move.remove(b.collider.id); b.collider = null; b.predOpen = true; }
      else if (!want && b.predOpen) { b.predOpen = false; this._syncCollider(b); }
    }
  }

  setNode(id, hp) {
    const o = this.objects.get(id);
    if (!o) return;
    const was = this.nodeHp.get(id);
    if (hp >= 100) this.nodeHp.delete(id); else this.nodeHp.set(id, hp);
    if (hp === 0 && was !== 0) this.move.remove(id);
    else if (hp > 0 && was === 0) this.move.add(o);
  }

  addBuilding(nb) {
    const [w, h] = buildingSize(nb.type, nb.rot);
    const b = { ...nb, w, h, x: (nb.tx + w / 2) * TILE_SIZE, y: (nb.ty + h / 2) * TILE_SIZE, collider: null, hpPrev: nb.hp, hit: 0, born: -1 };
    this.buildings.set(b.id, b);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const t = (nb.ty + j) * this.n + nb.tx + i; this.occ.add(t); this.tile.set(t, b); }
    this.ver++;
    this._syncCollider(b);
    return b;
  }

  _syncCollider(b) {
    const blocks = BUILDINGS[b.type].blocks && !b.open;
    if (blocks && !b.collider) { b.collider = { id: `b${b.id}`, x: b.x, y: b.y, w: b.w * TILE_SIZE, h: b.h * TILE_SIZE }; this.move.add(b.collider); }
    else if (!blocks && b.collider) { this.move.remove(b.collider.id); b.collider = null; }
  }

  _dropBuilding(b) {
    if (b.collider) { this.move.remove(b.collider.id); b.collider = null; }
    for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
      const t = (b.ty + j) * this.n + b.tx + i;
      this.occ.delete(t);
      if (this.tile.get(t) === b) this.tile.delete(t);
    }
    this.ver++;
  }

  updateBuilding(u) {
    const b = this.buildings.get(u.id);
    if (!b) return;
    if (u.hp < b.hp) b.hit = 0.15;
    b.hp = u.hp; b.mx = u.mx; b.lv = u.lv;
    if (u.open !== b.open) { b.open = u.open; this._syncCollider(b); }
  }

  removeBuilding(id) {
    const b = this.buildings.get(id);
    if (!b) return;
    this._dropBuilding(b);
    this.buildings.delete(id);
    this.gone = b;
  }

  /** What a building at (x, y) is or was made of, for its rubble: wood, stone or metal. */
  madeOf(x, y) {
    const b = this.buildingAt(x, y) ?? (this.gone && Math.hypot(this.gone.x - x, this.gone.y - y) < 4 ? this.gone : null);
    if (!b) return 'metal'; // a vehicle
    return b.type.startsWith('wood') || b.type === 'storage' || b.type === 'crafting_station' || (b.type === 'spike_trap' && b.lv === 1) ? 'wood'
      : b.type.startsWith('stone') || b.type === 'core' || b.type === 'frost_tower' ? 'stone' : 'metal';
  }

  buildingAt(wx, wy) {
    for (const b of this.buildings.values()) {
      if (Math.abs(wx - b.x) <= (b.w * TILE_SIZE) / 2 && Math.abs(wy - b.y) <= (b.h * TILE_SIZE) / 2) return b;
    }
    return null;
  }

  /**
   * Same rules as the server uses, so the preview colour is trustworthy. The server still decides.
   * @returns {{ok:boolean, reason?:string, x?:number, y?:number, w?:number, h?:number}}
   */
  previewPlacement(type, tx, ty, rot, me, pool, thrift = 1) {
    const r = checkPlacement({ type, tx, ty, rot }, {
      solid: this.move, decor: this.decor,
      occupied: (x, y) => this.occ.has(y * this.n + x),
      restricted: (x0, y0, x1, y1) => {
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        for (const n of this.map.nests) if (Math.hypot(cx - n.x, cy - n.y) < RULES.nestNoBuildRadius) return 'near_zombie_nest';
        if (inLava(this.map, x0, y0, x1, y1)) return 'in_lava';
        const l = this.map.heli ? this.map.landing : null;
        if (l && (l.x - Math.max(x0, Math.min(l.x, x1))) ** 2 + (l.y - Math.max(y0, Math.min(l.y, y1))) ** 2 < l.clear * l.clear) return 'landing_place';
        return this.zoneRestriction?.(x0, y0, x1, y1) ?? null;
      },
    });
    if (!r.ok) return r;
    if (me && Math.hypot(r.x - me.x, r.y - me.y) > RULES.buildRange) return { ok: false, reason: 'too_far' };
    if (pool && !canAfford(pool, costFor(BUILDINGS[type].build, thrift))) return { ok: false, reason: 'cannot_afford' };
    return r;
  }
}

export const REASON_TEXT = {
  overlap_building: 'Something is already built there',
  blocked: 'Blocked by an obstacle',
  blocked_by_resource: 'Blocked by a resource / plant',
  out_of_bounds: 'Outside the map',
  near_zombie_nest: 'Too close to a zombie nest',
  in_lava: 'Not in the lava',
  landing_place: 'The helicopter needs this place',
  protected_spawn_zone: "Another player's protected zone",
  too_far: 'Too far away',
  cannot_afford: 'Not enough resources',
  player_in_the_way: 'Someone is standing there',
  zombie_in_the_way: 'A zombie is in the way',
  not_alive: 'You are down',
  not_yours: "That isn't yours",
  max_level: 'Already max level',
  full_health: 'Already at full health',
  need_crafting_station: 'Build a Crafting Station nearby first',
  station_too_low: 'Upgrade the Crafting Station first: tap on it',
  all_stars: 'This gun has all its stars',
  not_owned: 'You no longer have that gun',
  too_late: 'Too late to take that back',
  doors_are_automatic: 'Doors open by themselves when you walk up to them',
  no_vehicle: 'Build a vehicle at a Crafting Station first',
  vehicle_broken: 'Your vehicle is too damaged — let it repair a bit',
  riding: "Get off your vehicle first",
  not_for_sale: "That can't be bought",
  too_fast: 'Slow down a little',
  already_owned: 'You already own that',
  something_in_the_way: 'Something is in the doorway',
  ammo_full: 'Ammo is full',
  not_demolishable: "The core can't be demolished",
  not_upgradable: "The core can't be upgraded",
  not_in_match: 'You are not in the match',
  you_are_a_zombie: "You're a zombie — you can only bite!",
  no_building_in_this_mode: 'No building in this mode',
  shop_closed: 'Buying is only in your spawn at the start of a round',
  not_infected: "You aren't infected",
  no_antidote: 'You have no antidote — search houses and wrecks',
  gear_full: "You can't carry more of those",
  no_class: 'You play without a class',
  not_ready: 'Not ready yet',
  no_trading: 'No trading in this mode',
  cannot_trade: "They can't trade right now",
  trading: 'You are trading already',
  they_are_trading: 'They are trading with somebody else',
  trade_impossible: "That doesn't fit",
};
