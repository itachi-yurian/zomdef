import {
  generateMap, mapChecksum, CollisionWorld, stepPlayer, TICK_DT, PLAYER_COLORS, GAME_MODES, WORLD_SIZE, SOLID_KINDS, RULES,
  ZOMBIES, WEAPONS, AMMO, createRng, BUILDINGS, canAfford, MODE_RULES, PLAYER, PERKS, rollPerkOffer, QUICK_CHAT, QUICK_CHAT_COOLDOWN,
  sanitizeLook, DECOR_KINDS, BAG, bagSlots, VEHICLES, VEHICLE_ABSORB, VEHICLE_REGEN, filterChat, RES_NAMES,
} from '@zd/shared';
import { GamePlayer, PSTATE } from './Player.js';
import { GameLoop } from './GameLoop.js';
import { SpatialHash } from './SpatialHash.js';
import { Combat } from './Combat.js';
import { BuildingSystem } from './BuildingSystem.js';
import { ResourceManager, ResourcePool } from './ResourceManager.js';
import { ZombieSystem } from './ZombieSystem.js';
import { Survivors } from './Survivors.js';
import { CoopRules } from './rules/CoopRules.js';
import { CompetitiveRules } from './rules/CompetitiveRules.js';

const BUDGET_CAP = 3; // ticks of movement a player may "bank" to ride out network jitter
const MAX_PER_TICK = 3;
const VIEW_RADIUS = 950; // interest management: entities further than this are not sent
const MAX_FX = 80;
const PROJ_KIND = { bullet: 0, flame: 1, spit: 2, bolt: 3, grenade: 4, rocket: 5 };
const SAY_COOLDOWN = 2.5; // seconds between typed messages
const fail = (error) => ({ ok: false, error });

/**
 * One running match, fully server-authoritative:
 *   clients send intents -> validated & queued -> simulated here -> state out.
 * No socket dependency: `emit` (room broadcast) and `emitTo` (single player) are injected, and
 * tests call `tick()` directly instead of waiting for timers.
 *
 * Mode specific behaviour lives in `rules` (CoopRules / CompetitiveRules).
 */
export class GameRoom {
  constructor({ code, mode, seed, members, emit, emitTo = () => {}, tickRate = 20, config = {}, onEnd = null, onLeave = null, ranked = false }) {
    this.code = code;
    this.mode = mode;
    this.ranked = !!ranked; // ranked matches move rank points; classic ones don't
    this.seed = seed >>> 0;
    this.emit = emit;
    this.emitTo = emitTo;
    this.tickRate = tickRate;
    this.onEnd = onEnd;
    this.onLeave = onLeave; // (resultsForOnePlayer) when someone leaves before the end: their progress is saved
    this.cfg = { ...RULES, ...config };
    this.rng = createRng(this.seed ^ 0x9e3779b9).next;
    this.tick_n = 0;
    this.time = 0;
    this._id = 1;
    this.over = false;
    this.maxWave = 0;
    this.startedAt = Date.now();

    this.map = generateMap(this.seed);
    this.checksum = mapChecksum(this.map);
    // `solid` = map obstacles + live resource nodes (bullets, placement). `move` = solid + buildings (walking).
    // They hold separate collider copies so spatial-hash stamps never interfere.
    this.solid = this._staticWorld();
    this.move = this._staticWorld();
    this.decor = new CollisionWorld(this.map.size);
    for (const o of this.map.objects) if (DECOR_KINDS.has(o.kind)) this.decor.add({ ...o });

    this.players = new Map();
    this.departed = [];
    this.zombies = new Map();
    this.teamCount = new Map();
    this.pools = new Map();
    this.waves = new Map();
    this.zhash = new SpatialHash(64);
    this.out = [];
    this.keyed = new Map();
    this.rv = new Map();
    this._fx = 0;

    this.buildings = new BuildingSystem(this);
    this.combat = new Combat(this);
    this.resources = new ResourceManager(this);
    this.zsys = new ZombieSystem(this);
    this.survivors = new Survivors(this);
    this.rules = mode === GAME_MODES.COMPETITIVE ? new CompetitiveRules(this) : new CoopRules(this);

    members.forEach((m, i) => this._addPlayer(m, i));
    this.rules.setup();
    // place players now that cores exist
    let i = 0;
    for (const p of this.players.values()) {
      const sp = this.rules.spawnPoint(i++, p.id);
      p.x = sp.x; p.y = sp.y;
    }
    this.recomputeCaps();
    this.loop = new GameLoop(() => this.tick(), tickRate);
  }

  _staticWorld() {
    const w = new CollisionWorld(this.map.size);
    for (const o of this.map.objects) if (SOLID_KINDS.has(o.kind)) w.add({ ...o });
    return w;
  }

  nextId() { return this._id++; }
  teamOf(p) { return this.rules.teamOf(p); }
  /** Everyone has their own bag, in every mode. */
  poolOf(p) { return this.pools.get(p.id); }

  /** A player's equipped colour cosmetic (validated hex, unique in the match) or the default palette. */
  _colorFor(m, index) {
    const taken = new Set([...this.players.values()].map((p) => p.color));
    if (typeof m.color === 'string' && /^#[0-9a-f]{6}$/i.test(m.color) && !taken.has(m.color)) return m.color;
    return PLAYER_COLORS[index % PLAYER_COLORS.length];
  }

  _addPlayer(m, index) {
    const team = this.mode === GAME_MODES.COMPETITIVE ? m.id : 'coop';
    const look = sanitizeLook(m.look, 99); // already checked against the player's level by the lobby
    const p = new GamePlayer({ id: m.id, name: m.name, color: this._colorFor(m, index), x: 0, y: 0, team, accountId: m.accountId ?? null, look, xp: m.xp ?? 0 });
    this.players.set(p.id, p);
    this.pools.set(p.id, new ResourcePool(this.cfg.startResources, bagSlots(1)));
    return p;
  }

  start() { this.loop.start(); }
  stop() { this.loop.stop(); }

  // ---- event plumbing --------------------------------------------------------
  event(ev) { this.out.push(ev); }
  eventKeyed(key, ev) { this.keyed.set(key, ev); }
  fx(f, x, y, data) {
    if (this._fx >= MAX_FX) return;
    this._fx++;
    this.out.push({ k: 'fx', f, x: Math.round(x), y: Math.round(y), ...data });
  }
  fxBudget() { return MAX_FX - this._fx; }

  // ---- resource nodes (called by ResourceManager) -----------------------------------
  removeNodeCollider(o) { this.solid.remove(o.id); this.move.remove(o.id); }
  restoreNodeCollider(o) { this.solid.add({ ...o }); this.move.add({ ...o }); }
  canRespawnNode(o) {
    if (this.move.circleBlocked(o.x, o.y, o.r + 2)) return false;
    for (const p of this.players.values()) if (Math.hypot(p.x - o.x, p.y - o.y) < o.r + 16) return false;
    for (const z of this.zombies.values()) if (Math.hypot(z.x - o.x, z.y - o.y) < o.r + z.radius) return false;
    return true;
  }

  /** Bag sizes: own bag level + Pack Rat perks + one slot per Storage level the team owns. Never takes anything away. */
  /** True when nothing solid (map obstacles, walls of houses, live resource nodes) is between the two points. */
  lineClear(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 14);
    for (let i = 1; i < n; i++) { const t = i / n; if (this.solid.circleBlocked(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 2)) return false; }
    return true;
  }

  recomputeCaps() {
    const storage = new Map();
    for (const b of this.buildings.list.values()) if (b.type === 'storage') storage.set(b.team, (storage.get(b.team) ?? 0) + b.level);
    for (const p of [...this.players.values()]) {
      const pool = this.poolOf(p);
      if (!pool) continue;
      const slots = bagSlots(p.bagLv, storage.get(p.team) ?? 0) + (p.mods.slots ?? 0);
      if (slots !== pool.slots) { pool.slots = slots; pool.dirty = true; }
    }
  }

  /** The bag couldn't take everything: tell that player (at most every few seconds per resource). */
  bagFull(p, res) {
    const key = `full:${res}`;
    if ((p[key] ?? -Infinity) > this.time) return;
    p[key] = this.time + 4;
    this.emitTo(p.id, 'match:notice', { k: 'bag_full', res: RES_NAMES[res] });
  }

  upgradeBag(p) {
    const cost = BAG.upgrade[p.bagLv - 1];
    if (!cost) return fail('max_level');
    const pool = this.poolOf(p);
    if (!pool.can(cost)) return fail('cannot_afford');
    pool.spend(cost);
    p.bagLv++;
    this.recomputeCaps();
    p.dirty = true;
    this.fx('upgrade', p.x, p.y, {});
    return { ok: true, lv: p.bagLv };
  }

  addXp(p, n) {
    if (p.state === PSTATE.ELIMINATED) return;
    if (p.grantXp(n)) this.fx('level', p.x, p.y, { p: p.id, l: p.level });
  }

  // ---- zombies ---------------------------------------------------------------------
  removeZombie(z, rewarded) {
    if (!this.zombies.delete(z.id)) return;
    z.dead = true;
    this.teamCount.set(z.team, Math.max(0, (this.teamCount.get(z.team) ?? 1) - 1));
    if (!rewarded) this.event({ k: 'zx', id: z.id });
  }

  removeTeamZombies(team) { for (const z of [...this.zombies.values()]) if (z.team === team) this.removeZombie(z, false); }

  killZombie(z, src) {
    if (z.dead) return;
    const T = ZOMBIES[z.type];
    z.dead = true;
    const gold = T.gold * (1 + (z.dmgMult - 1) * 0.3); // an average: paid out in whole coins as it adds up
    if (src && src.state !== PSTATE.ELIMINATED) {
      this.resources.give(src, 'gold', gold * (src.mods.yield ?? 1));
      if (src.alive && src.mods.vampire > 0 && src.health < src.maxHealth) { src.health = Math.min(src.maxHealth, src.health + src.mods.vampire); src.dirty = true; }
      src.kills++;
      this.addXp(src, Math.round(T.xp * (1 + (z.dmgMult - 1) * 0.5)));
      if (z.type === 'boss') src.bossKills++;
      if (this.rng() < src.mods.ammoDrop) this._dropAmmo(src);
    }
    this.fx('zdie', z.x, z.y, { t: T.id, z: z.id });
    this.removeZombie(z, true);
    this.event({ k: 'zx', id: z.id });
    if (T.split) this._split(z, T.split);
  }

  /** Ammo pickup from a kill: some pistol ammo, plus ammo for the weapon in hand. */
  _dropAmmo(p) {
    const give = (kind, n) => { if (p.reserve[kind] !== undefined) p.reserve[kind] = Math.min(AMMO[kind].max, p.reserve[kind] + n); };
    give('pistol', 6);
    const w = p.weapon;
    if (w.ammo && w.ammo !== 'pistol') give(w.ammo, Math.max(1, Math.round(AMMO[w.ammo].pack / 5)));
    p.dirty = true;
  }

  /** Splitter death: a few weaker crawlers burst out (they count towards the wave). */
  _split(z, sp) {
    const T = ZOMBIES[z.type];
    const hpMult = (z.maxHp / T.hp) * sp.hpMult;
    for (let i = 0; i < sp.count; i++) {
      if (this.zombies.size >= this.cfg.maxZombies + 30) break;
      const a = (i / sp.count) * Math.PI * 2 + this.rng();
      this.zsys.spawn(sp.into, z.team, z.x + Math.cos(a) * 18, z.y + Math.sin(a) * 18, { hpMult, dmgMult: z.dmgMult });
    }
    this.fx('split', z.x, z.y, { z: z.id });
  }

  // ---- perks -----------------------------------------------------------------------------
  /** One more perk pick for `p` (after a cleared wave). Picks queue up if the player is busy. */
  offerPerk(p) {
    if (!p.perkOffer) p.perkOffer = rollPerkOffer(p.perks, this.rng);
    if (!p.perkOffer.length) { p.perkOffer = null; return; } // everything maxed
    p.perkPending++;
    p.dirty = true;
  }

  choosePerk(p, id) {
    if (!p.perkOffer || !p.perkOffer.includes(id) || !PERKS[id]) return fail('not_offered');
    p.addPerk(id);
    if (id === 'packrat') this.recomputeCaps();
    p.perkPending = Math.max(0, p.perkPending - 1);
    p.perkOffer = p.perkPending > 0 ? rollPerkOffer(p.perks, this.rng) : null;
    if (p.perkOffer && !p.perkOffer.length) { p.perkOffer = null; p.perkPending = 0; }
    p.dirty = true;
    this.fx('perk', p.x, p.y, { p: p.id });
    return { ok: true };
  }

  // ---- vehicles ---------------------------------------------------------------------------
  vehicleAction(p, { what, item }) {
    if (what === 'buy') {
      const v = VEHICLES[item];
      if (!v) return fail('not_for_sale');
      if (item in p.vehicles) return fail('already_owned');
      if (!this.craftingNear(p)) return fail('need_crafting_station');
      const pool = this.poolOf(p);
      if (!pool.can(v.cost)) return fail('cannot_afford');
      pool.spend(v.cost);
      p.vehicles[item] = v.hp;
      p.dirty = true;
      this.fx('build', p.x, p.y, {});
      return { ok: true };
    }
    // ride: get on the given vehicle (or the best one you own), or off if riding
    if (!p.alive) return fail('not_alive');
    if (p.riding) { p.ride(null); this.fx('vehicle', p.x, p.y, { p: p.id, on: 0 }); return { ok: true, riding: null }; }
    const id = item && item in p.vehicles ? item : Object.keys(p.vehicles).sort((a, b) => VEHICLES[b].hp - VEHICLES[a].hp)[0];
    if (!id) return fail('no_vehicle');
    if (p.vehicles[id] < VEHICLES[id].hp * 0.15) return fail('vehicle_broken');
    p.ride(id);
    p.reloadLeft = 0;
    this.fx('vehicle', p.x, p.y, { p: p.id, on: 1 });
    return { ok: true, riding: id };
  }

  /** While riding: run over zombies (damage scales with how fast you're going); parked vehicles slowly repair. */
  _vehicleTick(p, dt) {
    for (const id of Object.keys(p.vehicles)) {
      if (id !== p.riding && p.vehicles[id] < VEHICLES[id].hp) {
        const before = Math.floor(p.vehicles[id]);
        p.vehicles[id] = Math.min(VEHICLES[id].hp, p.vehicles[id] + VEHICLE_REGEN * dt);
        if (Math.floor(p.vehicles[id]) !== before && Math.floor(p.vehicles[id]) % 10 === 0) p.dirty = true;
      }
    }
    if (!p.riding || !p.moving || !p.alive) return;
    const V = VEHICLES[p.riding];
    this.zhash.forEachNear(p.x, p.y, 40, (z) => {
      if (z.dead || Math.hypot(z.x - p.x, z.y - p.y) > z.radius + PLAYER.radius + 4) return;
      if ((p.ramCd.get(z.id) ?? 0) > this.time) return;
      p.ramCd.set(z.id, this.time + 0.6);
      this.combat.damageZombie(z, V.ram * p.dmgMult, p.id);
      this.fx('ram', z.x, z.y, { z: z.id });
    });
    if (this.tick_n % 100 === 0) for (const [k, t] of p.ramCd) if (t < this.time) p.ramCd.delete(k);
  }

  /** Damage meant for a rider: the vehicle takes most of it; at 0 it breaks and throws them off. Returns what reaches the rider. */
  absorbForVehicle(p, amount) {
    if (!p.riding) return amount;
    const id = p.riding;
    const taken = amount * VEHICLE_ABSORB;
    p.vehicles[id] = Math.max(0, p.vehicles[id] - taken);
    p.dirty = true;
    if (p.vehicles[id] <= 0) { p.ride(null); this.fx('bdie', p.x, p.y, { w: 1 }); this.emitTo(p.id, 'match:notice', { k: 'vehicle_broken' }); }
    return amount - taken;
  }

  // ---- quick chat ------------------------------------------------------------------------
  chat(playerId, i) {
    const p = this.players.get(playerId);
    if (!p || this.over) return fail('not_in_match');
    if (!Number.isInteger(i) || i < 0 || i >= QUICK_CHAT.length) return fail('invalid_request');
    if (this.time - p.chatAt < QUICK_CHAT_COOLDOWN) return fail('too_fast');
    p.chatAt = this.time;
    // Everyone in the match sees it (a canned phrase gives nothing away, even in competitive).
    this.event({ k: 'chat', p: p.id, i });
    return { ok: true };
  }

  /** Typed chat: filtered here, seen by everyone in the match. */
  say(playerId, text) {
    const p = this.players.get(playerId);
    if (!p || this.over) return fail('not_in_match');
    if (this.time - p.sayAt < SAY_COOLDOWN) return fail('too_fast');
    const clean = filterChat(text);
    if (!clean) return fail('invalid_request');
    p.sayAt = this.time;
    this.event({ k: 'say', p: p.id, text: clean });
    return { ok: true };
  }

  // ---- player intents -----------------------------------------------------------------
  handleInput(playerId, cmd) {
    const p = this.players.get(playerId);
    return p ? p.enqueue(cmd) : false;
  }

  setConnected(playerId, connected) {
    const p = this.players.get(playerId);
    if (!p) return;
    p.connected = connected;
    if (!connected) { p.fire = false; p.use = false; }
  }

  removePlayer(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
    // Leaving early still counts: their stats and xp are saved now (as a leave, before their
    // leaving can end the match), and not again at the end.
    if (!this.over && !p.saved) {
      p.saved = true;
      const results = this._resultsFor([p], 'left', null);
      try { this.onLeave?.(results); } catch (e) { console.error('[game] onLeave failed', e); }
    }
    this.rules.onPlayerRemoved(p);
    this.departed.push(p);
    this.players.delete(playerId);
    this.emit('match:playerLeft', { id: playerId });
    if (!this.over) this.rules.checkAllDown?.();
  }

  craftingNear(p) {
    for (const b of this.buildings.list.values()) {
      if (b.type === 'crafting_station' && b.team === p.team && Math.hypot(b.x - p.x, b.y - p.y) <= this.cfg.craftRange) return true;
    }
    return false;
  }

  /** One-shot requests (build / upgrade / weapons ...). Always returns {ok, error?}. */
  handleAction(playerId, a) {
    const p = this.players.get(playerId);
    if (!p || this.over || p.state === PSTATE.ELIMINATED) return fail('not_in_match');
    switch (a.t) {
      case 'build': return this.buildings.place(p, a);
      case 'upgrade': return this.buildings.upgrade(p, a.id);
      case 'repair': return this.buildings.repair(p, a.id);
      case 'demolish': return this.buildings.demolish(p, a.id);
      case 'gate': return fail('doors_are_automatic');
      case 'bag': return this.upgradeBag(p);
      case 'vehicle': return this.vehicleAction(p, a);
      case 'weapon': {
        if (!p.alive || !p.weapons.has(a.w)) return fail('not_owned');
        if (p.riding) p.ride(null);
        if (p.cur !== a.w) { p.cur = a.w; p.reloadLeft = 0; p.attackCd = Math.max(p.attackCd, 0.2); p.dirty = true; }
        return { ok: true };
      }
      case 'reload': return { ok: p.alive && this.combat.startReload(p) };
      case 'perk': return this.choosePerk(p, a.id);
      case 'buy': {
        if (!p.alive) return fail('not_alive');
        if (!this.craftingNear(p)) return fail('need_crafting_station');
        const pool = this.poolOf(p);
        if (a.what === 'weapon') {
          const w = WEAPONS[a.item];
          if (!w || !w.cost) return fail('not_for_sale');
          if (p.weapons.has(a.item)) return fail('already_owned');
          if (!pool.can(w.cost)) return fail('cannot_afford');
          pool.spend(w.cost);
          p.giveWeapon(a.item);
          if (w.ammo) p.reserve[w.ammo] = Math.min(AMMO[w.ammo].max, p.reserve[w.ammo] + AMMO[w.ammo].pack);
          return { ok: true };
        }
        const am = AMMO[a.item];
        if (!am) return fail('not_for_sale');
        if (p.reserve[a.item] >= am.max) return fail('ammo_full');
        if (!pool.can(am.cost)) return fail('cannot_afford');
        pool.spend(am.cost);
        p.reserve[a.item] = Math.min(am.max, p.reserve[a.item] + am.pack);
        p.dirty = true;
        return { ok: true };
      }
      default: return fail('unknown_action');
    }
  }

  // ---- init / snapshots ----------------------------------------------------------------
  /** Everything a (re)connecting client needs to build the world locally. */
  initPayload(forPlayerId) {
    const me = this.players.get(forPlayerId);
    return {
      ranked: this.ranked,
      // A refreshed/reconnected page restarts its prediction; it must continue numbering
      // after the last command the server saw, otherwise its inputs look like duplicates.
      resumeSeq: me ? me.lastReceivedSeq + 1 : 0,
      code: this.code,
      mode: this.mode,
      seed: this.seed,
      checksum: this.checksum,
      tickRate: this.tickRate,
      worldSize: WORLD_SIZE,
      you: forPlayerId,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, team: p.team, hat: p.hat, skin: p.skin, lv: p.lv })),
      tick: this.tick_n,
      buildings: this.buildings.netList(),
      ...this.resources.snapshotState(),
      searched: me ? this.resources.searchedBy(me) : [],
      youState: me ? me.toYou(this.poolOf(me), this.poolOf(me)?.slots ?? 0) : null,
      over: this.over,
    };
  }

  tick() {
    if (this.over) return;
    this.tick_n++;
    this.time += TICK_DT;
    this._fx = 0;
    this.rv.clear();

    this.zhash.clear();
    for (const z of this.zombies.values()) this.zhash.insert(z);

    for (const p of this.players.values()) this._updatePlayer(p);
    this._separatePlayers();
    this.rules.update(TICK_DT);
    if (this.over) return;
    for (const w of this.waves.values()) w.update(TICK_DT);
    this.zsys.update(TICK_DT);
    this.survivors.update(TICK_DT);
    this.buildings.update(TICK_DT);
    this.combat.update(TICK_DT);
    this.resources.update();

    this._broadcast();
  }

  _updatePlayer(p) {
    p.budget = Math.min(BUDGET_CAP, p.budget + 1);
    p.moving = false;
    p.invuln = Math.max(0, p.invuln - TICK_DT);
    let n = 0;
    while (p.queue.length && p.budget >= 1 && n < MAX_PER_TICK) {
      const cmd = p.queue.shift();
      p.budget -= 1;
      n++;
      p.lastProcessedSeq = cmd.seq;
      if (!p.alive) { p.fire = false; p.use = false; continue; } // downed / dead / eliminated: inputs are acknowledged but ignored
      stepPlayer(this.move, p, cmd, TICK_DT);
      p.aim = cmd.aim;
      p.fire = !!cmd.fire;
      const use = !!cmd.use;
      if (use && !p.use) p.useEdge = true;
      p.use = use;
      if (cmd.mx !== 0 || cmd.my !== 0) p.moving = true;
    }
    if (p.state === PSTATE.ELIMINATED) return;
    if (p.alive && p.mods.regen > 0 && p.health < p.maxHealth && this.time - p.lastHurt >= 3) {
      const before = Math.round(p.health);
      p.health = Math.min(p.maxHealth, p.health + p.mods.regen * TICK_DT);
      if (Math.round(p.health) !== before) p.dirty = true;
    }
    this._vehicleTick(p, TICK_DT);
    if (!p.riding) this.combat.updatePlayer(p, TICK_DT);
    else p.attackCd = Math.max(0, p.attackCd - TICK_DT);
    if (p.useEdge) {
      p.useEdge = false;
      if (p.alive) this._interact(p);
    }
  }

  /**
   * Players are solid to each other: overlapping pairs are pushed apart, each by half the
   * overlap, so walking into someone shoves them along at half speed and nobody passes through.
   * Downed/dead players can be walked over so they can be revived.
   */
  _separatePlayers() {
    const list = [];
    for (const p of this.players.values()) if (p.alive) list.push(p);
    if (list.length < 2) return;
    const min = PLAYER.radius * 2, out = this._sepOut ??= { x: 0, y: 0 };
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        let d = Math.sqrt(d2);
        if (d < 1e-3) { dx = Math.cos(i * 2.4 + j); dy = Math.sin(i * 2.4 + j); d = 1; } // exactly on top: pick a fixed direction
        const push = (min - d) / 2, nx = dx / d, ny = dy / d;
        this.move.resolveCircle(a.x - nx * push, a.y - ny * push, PLAYER.radius, out); a.x = out.x; a.y = out.y;
        this.move.resolveCircle(b.x + nx * push, b.y + ny * push, PLAYER.radius, out); b.x = out.x; b.y = out.y;
      }
    }
  }

  _interact(p) {
    for (const q of this.players.values()) {
      if (q.state === PSTATE.DOWNED && Math.hypot(q.x - p.x, q.y - p.y) <= this.cfg.reviveRange) return; // reviving takes priority
    }
    if (this.survivors.recruitNear(p)) return;
    const crate = this.resources.nearestCrate(p, this.cfg.interactRange);
    if (crate) this.resources.search(p, crate);
  }

  // ---- output --------------------------------------------------------------------------
  _broadcast() {
    // reliable state changes + visual effects, batched once per tick
    if (this.keyed.size) { for (const e of this.keyed.values()) this.out.push(e); this.keyed.clear(); }
    if (this.out.length) { this.emit('match:events', this.out); this.out = []; }

    const rv = this.rv.size ? [...this.rv].map(([id, v]) => [id, Math.round(v * 100)]) : null;
    const rows = [];
    for (const p of this.players.values()) rows.push(p.toNet());
    const acks = {};
    for (const p of this.players.values()) acks[p.id] = p.lastProcessedSeq;

    let any = null;
    for (const p of this.players.values()) if (p.state !== PSTATE.ELIMINATED) { any = p; break; }
    for (const p of this.players.values()) {
      const focus = p.state === PSTATE.ELIMINATED ? any ?? p : p; // spectators see what the first survivor sees
      const fx = focus.x, fy = focus.y, R2 = VIEW_RADIUS * VIEW_RADIUS;
      const z = [];
      for (const zb of this.zombies.values()) {
        const dx = zb.x - fx, dy = zb.y - fy;
        if (dx * dx + dy * dy <= R2) z.push(this.zsys.toNet(zb));
      }
      const pr = [];
      for (const b of this.combat.projectiles) {
        const dx = b.x - fx, dy = b.y - fy;
        if (dx * dx + dy * dy <= R2) pr.push([b.id, PROJ_KIND[b.kind], Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10, Math.round(b.angle * 10) / 10]);
      }
      const wm = this.waves.get(p.team);
      const snap = { t: this.tick_n, p: rows, a: acks, z, pr };
      const h = this.survivors.netRows(fx, fy, R2);
      if (h) snap.h = h;
      if (wm) snap.w = wm.info();
      if (rv) snap.rv = rv;
      this.emitTo(p.id, 'match:snapshot', snap);
    }

    for (const p of this.players.values()) {
      const pool = this.poolOf(p);
      if (p.dirty || pool?.dirty) this.emitTo(p.id, 'match:you', p.toYou(pool ?? { res: {} }, pool?.slots ?? 0));
    }
    for (const p of this.players.values()) p.dirty = false;
    for (const pool of this.pools.values()) pool.dirty = false;
  }

  // ---- end of match -------------------------------------------------------------------
  /** Result rows. `left` marks players whose progress was already saved when they left. */
  _rows(list, winnerId) {
    return list.map((p) => ({
      id: p.id, name: p.name, accountId: p.accountId, kills: p.kills, deaths: p.deaths, gathered: p.gathered,
      built: p.built, revives: p.revives, damage: Math.round(p.damageDealt), level: p.level, xp: p.xpEarned, bossKills: p.bossKills,
      won: p.id === winnerId, left: !!p.saved,
    }));
  }

  _waveReached() { return Math.max(this.maxWave, ...[...this.waves.values()].map((w) => w.wave), 0); }

  /** Results for just these players (someone leaving mid-match). */
  _resultsFor(list, reason, winnerId) {
    const players = this._rows(list, winnerId).map((r) => ({ ...r, left: false, place: 0 }));
    return { mode: this.mode, ranked: this.ranked, size: this.players.size + this.departed.length, reason, winnerId, wave: this._waveReached(), durationSec: Math.round(this.time), players, outcome: 'left' };
  }

  finish({ reason, winnerId }) {
    if (this.over) return;
    this.over = true;
    this.loop.stop();
    const all = [...this.players.values(), ...this.departed];
    const rows = this._rows(all, winnerId);
    let order = rows;
    if (this.mode === GAME_MODES.COMPETITIVE) {
      const elim = this.rules.placement; // first eliminated ... last eliminated
      const rank = (id) => (id === winnerId ? 0 : elim.length - elim.indexOf(id));
      order = [...rows].sort((a, b) => rank(a.id) - rank(b.id));
    } else order = [...rows].sort((a, b) => b.kills - a.kills);
    order.forEach((r, i) => { r.place = i + 1; });
    const results = {
      mode: this.mode, ranked: this.ranked, size: all.length, reason, winnerId, wave: this._waveReached(),
      durationSec: Math.round(this.time), players: order,
      outcome: this.mode === GAME_MODES.COMPETITIVE ? 'versus' : 'defeat',
    };
    this.finalResults = results;
    this.out.push({ k: 'fx', f: 'end', x: 0, y: 0 });
    this._broadcast();
    this.emit('match:end', results);
    try { this.onEnd?.(results); } catch (e) { console.error('[game] onEnd failed', e); }
  }
}
export { MODE_RULES, canAfford };
