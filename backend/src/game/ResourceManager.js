import { RULES, RES, WEAPONS, SOLID_KINDS } from '@zd/shared';

const NODE_KINDS = new Set(['tree', 'rock', 'iron']);

/** Team resource pool: one per team in co-op ('coop'), one per player in competitive. */
export class ResourcePool {
  constructor(start) {
    this.res = { wood: 0, stone: 0, iron: 0, gold: 0, ...start };
    this.cap = RULES.baseResourceCap;
    this.dirty = true;
  }
  add(r, n) {
    if (n <= 0) return 0;
    const before = this.res[r];
    this.res[r] = r === 'gold' ? before + n : Math.min(this.cap, before + n);
    this.dirty = true;
    return this.res[r] - before;
  }
  can(cost) { return RES.every((r) => this.res[r] >= (cost[r] ?? 0)); }
  spend(cost) { for (const r of RES) this.res[r] -= cost[r] ?? 0; this.dirty = true; }
  refund(cost) { for (const [r, n] of Object.entries(cost)) this.add(r, n); }
}

/**
 * Harvestable map objects (trees / rocks / iron) and loot caches. Server-authoritative:
 * clients only see hp fractions and "gone / back" events.
 */
export class ResourceManager {
  constructor(room) {
    this.room = room;
    this.nodes = new Map(); // id -> node
    this.loot = new Map();
    for (const o of room.map.objects) {
      if (NODE_KINDS.has(o.kind)) this.nodes.set(o.id, { o, kind: o.kind, hp: RULES.nodeHp[o.kind], max: RULES.nodeHp[o.kind], alive: true, respawnAt: 0 });
      else if (o.kind === 'loot') this.loot.set(o.id, { o, alive: true, respawnAt: 0 });
    }
  }

  /** Apply a gathering hit. Returns the amount gained (or 0 if the weapon cannot gather). */
  hit(player, node, weaponId) {
    const g = WEAPONS[weaponId].gather?.[node.kind];
    if (!g || !node.alive) return 0;
    node.hp -= g.dmg;
    const res = node.kind === 'tree' ? 'wood' : node.kind === 'rock' ? 'stone' : 'iron';
    let gain = g.yield;
    const room = this.room;
    if (node.hp <= 0) {
      node.alive = false;
      node.hp = 0;
      node.respawnAt = room.time + room.cfg.nodeRespawnSeconds[node.kind];
      gain += room.cfg.nodeFinalBonus[node.kind];
      room.removeNodeCollider(node.o);
      room.event({ k: 'n', id: node.o.id, hp: 0 });
    } else room.event({ k: 'n', id: node.o.id, hp: Math.max(1, Math.round((node.hp / node.max) * 100)) });
    gain = Math.round(gain * (player.mods?.yield ?? 1));
    const got = room.poolOf(player).add(res, gain);
    player.gathered += got;
    room.addXp(player, 1);
    room.fx('gather', node.o.x, node.o.y, { res, n: gain });
    return got;
  }

  nearestInCone(x, y, aim, range, arc) {
    let best = null, bd = Infinity;
    for (const n of this.nodes.values()) {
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

  nearestLoot(x, y, range) {
    let best = null, bd = range;
    for (const l of this.loot.values()) {
      if (!l.alive) continue;
      const d = Math.hypot(l.o.x - x, l.o.y - y);
      if (d <= bd) { bd = d; best = l; }
    }
    return best;
  }

  /** Open a loot cache. Mostly supplies, occasionally a rare golden cache. */
  openLoot(player, l) {
    const room = this.room;
    l.alive = false;
    l.respawnAt = room.time + room.cfg.nodeRespawnSeconds.loot;
    room.event({ k: 'l', id: l.o.id, alive: false });
    const roll = room.rng();
    const pool = room.poolOf(player);
    let rare = false;
    if (roll < 0.06) {
      rare = true;
      pool.add('gold', 120);
      pool.add('iron', 20);
      player.reserve.pistol = Math.min(240, player.reserve.pistol + 30);
      room.addXp(player, 40);
    } else if (roll < 0.5) { pool.add('wood', 25); pool.add('stone', 15); }
    else if (roll < 0.8) { pool.add('iron', 10); pool.add('gold', 8); }
    else { player.reserve.pistol = Math.min(240, player.reserve.pistol + 18); pool.add('gold', 5); }
    room.addXp(player, 3);
    room.fx('loot', l.o.x, l.o.y, { rare });
    player.dirty = true;
    return { rare };
  }

  update() {
    const room = this.room;
    for (const n of this.nodes.values()) {
      if (n.alive || room.time < n.respawnAt) continue;
      if (!room.canRespawnNode(n.o)) { n.respawnAt = room.time + 8; continue; }
      n.alive = true;
      n.hp = n.max;
      room.restoreNodeCollider(n.o);
      room.event({ k: 'n', id: n.o.id, hp: 100 });
    }
    for (const l of this.loot.values()) {
      if (l.alive || room.time < l.respawnAt) continue;
      l.alive = true;
      room.event({ k: 'l', id: l.o.id, alive: true });
    }
  }

  /** Current state for clients that (re)join mid-match: only what deviates from the pristine map. */
  snapshotState() {
    const nodes = [], loot = [];
    for (const n of this.nodes.values()) if (!n.alive || n.hp < n.max) nodes.push([n.o.id, n.alive ? Math.max(1, Math.round((n.hp / n.max) * 100)) : 0]);
    for (const l of this.loot.values()) if (!l.alive) loot.push(l.o.id);
    return { nodes, loot };
  }
}
export { SOLID_KINDS };
