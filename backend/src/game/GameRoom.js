import {
  atOnce, stepPlayer, TICK_DT, PLAYER_COLORS, GAME_MODES, RULES,
  ZOMBIES, WEAPONS, AMMO, createRng, canAfford, MODE_RULES, PLAYER, QUICK_CHAT, QUICK_CHAT_COOLDOWN,
  sanitizeLook, BOT_SKILLS, DEFAULT_BOT_SKILL, XP, zombieXp, BAG, bagSlots, STAGE_MODES, stageKit, MAX_STAGE, VEHICLES, VEHICLE_ABSORB, VEHICLE_REGEN, filterChat, RES_NAMES, GEAR, BOMB, ZOMBIE_MODES,
  tickDash, DASH, COMBO, comboXp, THEMES, mapHardness, CHILL, BURN, PONDS, pondAt, pondKind, wadeOf, NO_EASE, isEven, hasClasses, EMOTE_ENDS, HELI, GUN_STARS, starPrice,
} from '@zd/shared';
import { GamePlayer, PSTATE } from './Player.js';
import { GameLoop } from './GameLoop.js';
import { SpatialHash } from './SpatialHash.js';
import { landSteps } from './Land.js';
import { Combat } from './Combat.js';
import { BuildingSystem } from './BuildingSystem.js';
import { ResourceManager, ResourcePool } from './ResourceManager.js';
import { ZombieSystem } from './ZombieSystem.js';
import { Survivors } from './Survivors.js';
import { Pets } from './Pets.js';
import { ClassMoves } from './ClassMoves.js';
import { Emotes } from './Emotes.js';
import { Trades } from './Trades.js';
import { Helicopter } from './Helicopter.js';
import { BotSystem } from './bots/BotSystem.js';
import { CoopRules } from './rules/CoopRules.js';
import { CompetitiveRules } from './rules/CompetitiveRules.js';
import { HomesRules } from './rules/HomesRules.js';
import { BrawlRules } from './rules/BrawlRules.js';
import { BombRules } from './rules/BombRules.js';
import { TutorialRules } from './rules/TutorialRules.js';

const RULE_CLASSES = { coop: CoopRules, competitive: CompetitiveRules, homes: HomesRules, brawl: BrawlRules, bomb: BombRules };
// passenger seats in the vehicle's frame (+x = forward); seat 0 is the driver
const SEATS = { motorcycle: [[-2, 0], [-14, 0]], car: [[5, -7], [5, 7], [-12, -7], [-12, 7]] };

const BUDGET_CAP = 3; // ticks of movement a player may "bank" to ride out network jitter
const MAX_PER_TICK = 3;
const VIEW_RADIUS = 950; // interest management: entities further than this are not sent
const MAX_FX = 80;
const PROJ_KIND = { bullet: 0, flame: 1, spit: 2, bolt: 3, grenade: 4, rocket: 5, fireball: 6, sticky: 4 }; // (a sticky bomb is a grenade with one more mark in its row)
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
  constructor({ code, mode, seed, members, emit, emitTo = () => {}, tickRate = 20, config = {}, onEnd = null, onLeave = null, ranked = false, stage = 1, special = null, botSkill = 'normal', tutorial = false, theme = 'forest', big = false, land = null }) {
    this.code = code;
    this.mode = mode;
    this.tutorial = !!tutorial; // the training match: nothing in it counts
    // this week's event (boss rush, night hunt, double xp...); only the wave modes get boss rush / night
    this.special = special && (STAGE_MODES.has(mode) || !(special.bossEvery || special.night)) ? special : null;
    this.ranked = !!ranked; // ranked matches move rank points; classic ones don't
    this.even = isEven(mode, ranked); // a level alone makes nobody stronger
    this.tree = hasClasses(mode) && !this.tutorial; // classes, their special moves and skill trees count
    this.seed = seed >>> 0;
    this.emit = emit;
    this.emitTo = emitTo;
    this.tickRate = tickRate;
    this.botXp = (BOT_SKILLS[botSkill] ?? BOT_SKILLS[DEFAULT_BOT_SKILL]).xp;
    this.onEnd = onEnd;
    this.onLeave = onLeave; // (resultsForOnePlayer) when someone leaves before the end: their progress is saved
    this.cfg = { ...RULES, ...config };
    this.rng = createRng(this.seed ^ 0x9e3779b9).next;
    this.tick_n = 0;
    this.time = 0;
    this._id = 1;
    this.over = false;
    // stage: the wave this match starts at (players pick any wave they have already cleared)
    this.stage = STAGE_MODES.has(mode) ? Math.max(1, Math.min(MAX_STAGE, Math.floor(stage) || 1)) : 1;
    this.maxWave = this.stage - 1;
    this.cleared = 0; // highest wave cleared in this match (what unlocks stages and scores ranked)
    this.startedAt = Date.now();

    // `big`: ten times as much land (bigMap.js). `land`: it is made already, of the same seed, mode and theme (RoomManager)
    this.land = land ?? atOnce(landSteps(this.seed, mode, theme, big && !this.tutorial));
    this.map = this.land.map;
    this.theme = this.map.theme;
    this.big = !!this.map.landing;
    this.zombieMode = ZOMBIE_MODES.has(mode);
    // the harder the map, the more zombies there are, and the tougher (not in the training, and there are none in Bomb)
    this.hard = mapHardness(this.zombieMode && !tutorial ? this.theme : 'forest', this.even);
    const ease = tutorial ? NO_EASE : this.cfg.ease[mode] ?? NO_EASE, H = this.hard;
    this.ease = H.hp > 1 ? { ...ease, count: ease.count * H.count, hp: ease.hp * H.hp, dmg: ease.dmg * H.dmg } : ease;
    this.lava = pondKind(this.map) === 'lava'; // its ponds burn
    this.native = this.zombieMode ? THEMES[this.theme].zombie : null; // the special zombie that lives here
    this.armorMult = BOMB.armor;
    this.checksum = this.land.checksum;
    // `solid` = map obstacles + live resource nodes (bullets, placement). `move` = solid + buildings (walking).
    this.solid = this.land.solid;
    this.move = this.land.move;
    this.move.wade = wadeOf(this.map); // (mud slows you down)
    this.decor = this.land.decor;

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

    this.rules = new (this.tutorial ? TutorialRules : RULE_CLASSES[mode] ?? CoopRules)(this);
    this.buildings = new BuildingSystem(this);
    this.combat = new Combat(this);
    this.resources = new ResourceManager(this);
    this.zsys = new ZombieSystem(this);
    this.survivors = new Survivors(this);
    this.pets = new Pets(this);
    this.classes = new ClassMoves(this);
    this.emotes = new Emotes(this);
    this.trades = new Trades(this);
    this.heli = new Helicopter(this);

    members.forEach((m, i) => this._addPlayer(m, i));
    this.rules.setup();
    // place players now that cores exist
    let i = 0;
    for (const p of this.players.values()) {
      const sp = this.rules.spawnPoint(i++, p.id);
      p.x = sp.x; p.y = sp.y;
    }
    this.recomputeCaps();
    this.bots = members.some((m) => m.bot) ? new BotSystem(this, botSkill) : null;
    this.loop = new GameLoop(() => this.tick(), tickRate);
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
    const team = this.rules.teamFor(m, index);
    const look = sanitizeLook(m.look, 999, 999, true); // already checked against the player's level and waves by the lobby
    const p = new GamePlayer({ id: m.id, name: m.name, color: this._colorFor(m, index), x: 0, y: 0, team, accountId: m.accountId ?? null, look, xp: m.xp ?? 0, tag: typeof m.tag === 'string' ? m.tag : null, champ: !!m.champ, bot: !!m.bot, cls: this.tree ? m.cls : null, skills: this.tree ? m.skills ?? {} : null, even: this.even });
    this.players.set(p.id, p);
    if (this.stage > 1) { // a late start comes with a bigger bag and materials to build with
      const kit = stageKit(this.stage);
      p.bagLv = kit.bagLv;
      this.pools.set(p.id, new ResourcePool(kit.res, bagSlots(kit.bagLv)));
    } else this.pools.set(p.id, new ResourcePool(this.rules.startResources ?? this.cfg.startResources, bagSlots(1)));
    this.rules.loadout?.(p);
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
  restoreNodeCollider(o) { this.solid.add(o); this.move.add(o); }
  canRespawnNode(o) {
    if (this.move.circleBlocked(o.x, o.y, o.r + 2)) return false;
    for (const p of this.players.values()) if (Math.hypot(p.x - o.x, p.y - o.y) < o.r + 16) return false;
    for (const z of this.zombies.values()) if (Math.hypot(z.x - o.x, z.y - o.y) < o.r + z.radius) return false;
    return true;
  }

  /** True when nothing solid (map obstacles, walls of houses, live resource nodes) is between the two points. */
  lineClear(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 14);
    for (let i = 1; i < n; i++) { const t = i / n; if (this.solid.circleBlocked(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 2)) return false; }
    return true;
  }

  /** Bag sizes: own bag level + Pack Rat + one slot per Storage level the team owns. Never takes anything away. */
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

  /** What beating a player is worth: a bot less than a person, and an easy one the least. */
  worth(victim, n) { return victim.bot ? n * this.botXp : n; }

  /** `p` has beaten another player. The same one again and again pays less and less. */
  prize(p, victim, n) {
    const times = p.beaten.get(victim.id) ?? 0;
    p.beaten.set(victim.id, times + 1);
    this.addXp(p, this.worth(victim, n) * Math.max(XP.againLeast, XP.again ** times));
  }

  addXp(p, n) {
    if (p.state === PSTATE.ELIMINATED || this.tutorial) return;
    if (p.xpOwed > 0 && n > 0) { const back = Math.min(p.xpOwed, n); p.xpOwed -= back; n -= back; } // (for something they took down again)
    if (p.grantXp(n)) this.fx('level', p.x, p.y, { p: p.id, l: p.level });
  }

  /** Does `q` get something for what `team` does? Not somebody who is gone, asleep, out or turned. */
  shares(q, team) {
    return q.team === team && q.state !== PSTATE.ELIMINATED && !q.zombie && (q.bot || (q.connected && this.time - q.activeAt < XP.idle));
  }

  /** XP for a kill: all of it for `p`, and a share for every teammate who is really playing. */
  addTeamXp(p, n) {
    this.addXp(p, n);
    for (const q of this.players.values()) if (q !== p && this.shares(q, p.team)) this.addXp(q, n * XP.share);
  }

  /**
   * A boss of `team` is down. Everybody there who is really playing gets all of its XP: a boss kill and some more for
   * whoever brought it down (`p`; nobody, if it was a survivor or the turret of somebody who left), a boss assist for the others.
   */
  bossDown(p, team, n) {
    for (const q of this.players.values()) {
      const kill = q === p;
      if (!kill && !this.shares(q, team)) continue;
      const had = q.xpEarned;
      if (kill) q.bossKills++; else q.bossAssists++;
      this.addXp(q, kill ? n * XP.boss : n);
      if (!q.bot) this.emitTo(q.id, 'match:notice', { k: 'boss', kill, xp: q.xpEarned - had });
    }
  }

  // ---- who can hurt whom -------------------------------------------------------------------
  /** Can player `a` hurt player `b`? Turned players and humans are always enemies; otherwise only in PvP, between teams. */
  hostile(a, b) {
    if (a === b) return false;
    if (a.zombie || b.zombie) return a.zombie !== b.zombie;
    return this.rules.pvp && a.team !== b.team;
  }
  /** Can something fired by `team` (a player's shot, a turret) hurt player `q`? */
  hostileTo(team, q) { return q.zombie || (this.rules.pvp && q.team !== team); }

  // ---- infection -------------------------------------------------------------------------------
  /** A zombie hit may infect: only in zombie modes, with someone else around to turn on. */
  maybeInfect(p) {
    if (!this.zombieMode || p.zombie || p.infected > 0 || p.state > PSTATE.DOWNED || this.players.size < 2) return false;
    if (this.rng() >= this.cfg.infectChance * this.ease.infect) return false;
    p.infected = this.cfg.infectSeconds;
    p.dirty = true;
    this.fx('infect', p.x, p.y, { p: p.id });
    this.emitTo(p.id, 'match:notice', { k: 'infected', t: this.cfg.infectSeconds, have: p.gear.antidote });
    return true;
  }

  /** Use an antidote: cures the bite. */
  cure(p) {
    if (p.infected <= 0) return fail('not_infected');
    if (p.gear.antidote <= 0) return fail('no_antidote');
    p.gear.antidote--;
    p.infected = 0;
    p.dirty = true;
    this.fx('cure', p.x, p.y, { p: p.id });
    return { ok: true };
  }

  /** The infection won: the player rises as a zombie that hunts the living (friends too) for a while. */
  turn(p) {
    if (p.zombie || p.state > PSTATE.DOWNED) return;
    this.setRide(p, null);
    this.unseat(p);
    p.infected = 0;
    p.zombie = true;
    p.zombieLeft = this.cfg.zombieSeconds;
    p.state = PSTATE.ALIVE;
    p.downedLeft = 0;
    p.reloadLeft = 0;
    p.cur = 'claws';
    p.chill = 0;
    p.burn = 0;
    p.moveLeft = 0;
    p.speedMult = this.cfg.zombieSpeed;
    p.recalc();
    p.health = p.maxHealth;
    p.invuln = 1;
    p.dirty = true;
    this.fx('turn', p.x, p.y, { p: p.id });
    this.event({ k: 'turned', id: p.id });
  }

  /** Back to human (killed as a zombie, or it wore off): weapons back in hand. */
  _unturn(p) {
    p.zombie = false;
    p.zombieLeft = 0;
    p.setSpeed();
    p.cur = p.weapons.has('pistol') ? 'pistol' : p.owned[0];
    p.recalc();
    p.dirty = true;
  }

  /** A turned player dropped to 0: they collapse and come back as a human (or are knocked out of Versus). */
  turnedDown(p, sourceId) {
    this._unturn(p);
    const killer = sourceId ? this.players.get(sourceId) : null;
    this.event({ k: 'cured', id: p.id, by: killer?.id ?? null });
    if (this.rules.turnedDown) { this.rules.turnedDown(p, sourceId); return; }
    if (killer && killer !== p) { killer.kills++; this.prize(killer, p, XP.turned); }
    this.fx('die', p.x, p.y, { p: p.id });
    p.state = PSTATE.DEAD;
    p.deaths++;
    p.health = 0;
    p.respawnLeft = this.cfg.respawnSeconds;
    p.dirty = true;
  }

  /** Cold legs for a moment (Frostbiter): slower on foot. A dash or a fresh respawn shrugs it off. */
  chill(p, seconds = CHILL.seconds) {
    if (!p.alive || p.zombie || p.riding || p.invuln > 0) return;
    const fresh = p.chill <= 0;
    p.chill = Math.max(p.chill, seconds);
    if (fresh) { p.setSpeed(); this.fx('chilled', p.x, p.y, { p: p.id }); }
  }

  /** On fire (a Cinder, lava): it hurts until it goes out. A dash puts it out, and nothing burns inside a vehicle. */
  ignite(p, dmg = BURN.dmg, seconds = BURN.seconds) {
    if (!p.alive || p.zombie || p.riding || p.seatOf || p.invuln > 0) return;
    const fresh = p.burn <= 0;
    p.burnDmg = fresh ? dmg : Math.max(p.burnDmg, dmg);
    p.burn = Math.max(p.burn, seconds);
    if (fresh) { p.burnNext = BURN.every; p.dirty = true; this.fx('ignited', p.x, p.y, { p: p.id }); }
  }

  /** The fire on somebody is out (`f`: tell everybody). */
  douse(p, f = false) {
    if (p.burn <= 0) return;
    p.burn = 0;
    p.dirty = true;
    if (f) this.fx('doused', p.x, p.y, { p: p.id });
  }

  /** Fire and lava, for one player. */
  _heatTick(p, dt) {
    if (this.lava && p.alive && !p.seatOf && p.invuln <= 0 && pondAt(this.map, p.x, p.y)) {
      if (this.time >= (p.lavaAt ?? 0)) { p.lavaAt = this.time + PONDS.lava.every; this.combat.damagePlayer(p, PONDS.lava.dmg, null); }
      this.ignite(p);
    }
    if (p.burn <= 0) return;
    if (!p.alive || p.zombie || p.riding || p.seatOf) { this.douse(p); return; }
    if ((p.burnNext -= dt) <= 0) { p.burnNext += BURN.every; this.combat.damagePlayer(p, p.burnDmg, null); }
    if ((p.burn -= dt) <= 0) { p.burn = 0; p.dirty = true; }
  }

  _infectionTick(p, dt) {
    if (p.infected > 0 && p.state <= PSTATE.DOWNED) {
      const before = Math.ceil(p.infected);
      p.infected -= dt;
      if (Math.ceil(p.infected) !== before) p.dirty = true;
      if (p.infected <= 0) this.turn(p);
    } else if (p.state > PSTATE.DOWNED) p.infected = 0; // dying clears the bite
    if (p.zombie) {
      const before = Math.ceil(p.zombieLeft);
      p.zombieLeft -= dt;
      if (Math.ceil(p.zombieLeft) !== before) p.dirty = true;
      if (p.zombieLeft <= 0) { p.health = 0; this.turnedDown(p, null); }
    }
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
    if (src?.state === PSTATE.ELIMINATED) src = null; // (what they have built fights on)
    const T = ZOMBIES[z.type];
    if (T.rise && !z.risen && this.zsys.fall(z, T.rise)) return; // it isn't over yet
    const tough = z.dmgMult / this.hard.dmg; // by the wave alone: what a map adds pays at the end (THEMES: xp)
    const xp = zombieXp(T.xp, tough, this.mode);
    z.dead = true;
    const fxData = { t: T.id, z: z.id, a: Math.round((z.lastHitA ?? 0) * 100) / 100 };
    const gold = T.gold * (1 + (tough - 1) * 0.3); // an average: paid out in whole coins as it adds up
    if (z.type === 'boss') this.bossDown(src, src?.team ?? z.team, xp);
    if (src) {
      this.rules.onZombieKilled?.(src, z);
      this.resources.give(src, 'gold', gold * (src.mods.yield ?? 1));
      if (src.alive && src.mods.vampire > 0 && src.health < src.maxHealth) { src.health = Math.min(src.maxHealth, src.health + src.mods.vampire); src.dirty = true; }
      src.kills++;
      if (z.type !== 'boss') this.addTeamXp(src, xp);
      this.pets.left(z);
      if (this.rng() < src.mods.ammoDrop) this._dropAmmo(src);
      if (src.mods.bombDrop && this.rng() < src.mods.bombDrop) this._dropBomb(src);
      this.classes.kill(src);
      if (z.lastHand === src.id) { // a kill with your own weapon: chain them into a combo
        src.combo = this.time - src.comboAt <= COMBO.window ? src.combo + 1 : 1;
        src.comboAt = this.time;
        src.bestCombo = Math.max(src.bestCombo, src.combo);
        const bonus = comboXp(src.combo);
        if (bonus) this.addXp(src, bonus);
        fxData.s = src.id;
        if (src.combo > 1) fxData.n = src.combo;
      }
    }
    this.fx('zdie', z.x, z.y, fxData);
    this.removeZombie(z, true);
    this.event({ k: 'zx', id: z.id });
    if (T.split) this._split(z, T.split);
    this.zsys.lastBreath(z, T);
  }

  /** Ammo pickup from a kill: some pistol ammo, plus ammo for the weapon in hand. */
  _dropAmmo(p) {
    p.addAmmo('pistol', 6);
    const w = p.weapon;
    if (w.ammo && w.ammo !== 'pistol') p.addAmmo(w.ammo, Math.max(1, Math.round(AMMO[w.ammo].pack / 5)));
    p.dirty = true;
  }

  /** Lucky Finds: a grenade (also for somebody who had no idea they needed one), or a rocket for the launcher. */
  _dropBomb(p) {
    if (p.weapons.has('rocket_launcher') && this.rng() < 0.5) p.addAmmo('rocket', 1);
    else if (!p.giveWeapon('grenade')) p.addAmmo('grenade', 1); // (a new one is ready to throw)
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

  // ---- skills -----------------------------------------------------------------------------
  /** Somebody has put a point into their tree in the middle of the match: it counts from now on. */
  setSkills(playerId, skills) {
    const p = this.players.get(playerId);
    if (!p || !this.tree) return;
    p.skills = skills;
    p.recalc();
    p.setSpeed();
    this.recomputeCaps();
    this.buildings.ownerLearns(p);
    this.fx('skill', p.x, p.y, { p: p.id });
  }

  // ---- vehicles ---------------------------------------------------------------------------
  vehicleAction(p, { what, item }) {
    if (what === 'buy') {
      const v = VEHICLES[item];
      if (!v) return fail('not_for_sale');
      if (item in p.vehicles) return fail('already_owned');
      const shop = this.craftingNear(p), pool = this.poolOf(p);
      if (!shop) return fail('need_crafting_station');
      if (!pool.can(v.cost)) return fail('cannot_afford');
      pool.spend(v.cost);
      this.buildings.used(shop);
      p.vehicles[item] = v.hp;
      p.dirty = true;
      this.fx('build', p.x, p.y, {});
      return { ok: true };
    }
    // ride: get off if riding (or sitting in someone's), else hop into a teammate's vehicle next to you,
    // else get on the given vehicle (or the best one you own)
    if (!p.alive) return fail('not_alive');
    if (p.zombie) return fail('you_are_a_zombie');
    if (p.seatOf) { this.unseat(p); return { ok: true, riding: null }; }
    if (p.riding) { this.setRide(p, null); this.fx('vehicle', p.x, p.y, { p: p.id, on: 0 }); return { ok: true, riding: null }; }
    const driver = this._freeSeatNear(p);
    if (driver) return this.board(p, driver);
    const id = item && item in p.vehicles ? item : Object.keys(p.vehicles).sort((a, b) => VEHICLES[b].hp - VEHICLES[a].hp)[0];
    if (!id) return fail('no_vehicle');
    if (p.vehicles[id] < VEHICLES[id].hp * 0.15) return fail('vehicle_broken');
    p.ride(id);
    p.reloadLeft = 0;
    this.fx('vehicle', p.x, p.y, { p: p.id, on: 1 });
    return { ok: true, riding: id };
  }

  /** Get on/off your own vehicle. Getting off (or it breaking) drops every passenger too. */
  setRide(p, id) {
    if (!id) for (const pid of [...p.passengers]) { const q = this.players.get(pid); if (q) this.unseat(q); }
    if (!id) p.passengers.length = 0;
    return p.ride(id);
  }

  /** A teammate driving right next to `p` with a free seat. */
  _freeSeatNear(p) {
    let best = null, bd = 70;
    for (const q of this.players.values()) {
      if (q === p || !q.riding || !q.alive || q.zombie || q.team !== p.team) continue;
      if (q.passengers.length + 1 >= VEHICLES[q.riding].seats) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  board(p, driver) {
    if (p.riding) this.setRide(p, null);
    p.seatOf = driver.id;
    driver.passengers.push(p.id);
    p.reloadLeft = 0;
    p.dirty = driver.dirty = true;
    this._placeSeated(driver);
    this.fx('vehicle', p.x, p.y, { p: p.id, on: 1 });
    return { ok: true, seat: driver.id };
  }

  /** Off the vehicle: placed on free ground beside it. */
  unseat(p) {
    if (!p.seatOf) return;
    const driver = this.players.get(p.seatOf);
    if (driver) driver.passengers = driver.passengers.filter((id) => id !== p.id);
    p.seatOf = null;
    p.dirty = true;
    const out = { x: 0, y: 0 };
    for (let i = 0; i < 8; i++) {
      const a = p.aim + Math.PI / 2 + (i * Math.PI) / 4;
      const x = p.x + Math.cos(a) * 34, y = p.y + Math.sin(a) * 34;
      if (!this.move.circleBlocked(x, y, PLAYER.radius + 1)) { p.x = x; p.y = y; break; }
    }
    this.move.resolveCircle(p.x, p.y, PLAYER.radius, out); p.x = out.x; p.y = out.y;
    this.fx('vehicle', p.x, p.y, { p: p.id, on: 0 });
  }

  /** Passengers sit at fixed seats of the driver's vehicle, turned the way it faces. */
  _placeSeated(driver) {
    const seats = SEATS[driver.riding] ?? [];
    const c = Math.cos(driver.aim), sn = Math.sin(driver.aim);
    driver.passengers.forEach((id, i) => {
      const q = this.players.get(id);
      const st = seats[i + 1];
      if (!q || !st) return;
      q.x = driver.x + st[0] * c - st[1] * sn;
      q.y = driver.y + st[0] * sn + st[1] * c;
      q.moving = driver.moving;
    });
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
      this.combat.damageZombie(z, V.ram * p.dmgMult, p.id, null, { kb: 46, dir: Math.atan2(z.y - p.y, z.x - p.x), hand: true });
      this.fx('ram', z.x, z.y, { z: z.id });
    });
    if (this.tick_n % 100 === 0) for (const [k, t] of p.ramCd) if (t < this.time) p.ramCd.delete(k);
  }

  /** Damage meant for a rider: the vehicle takes most of it; at 0 it breaks and throws them off. Returns what reaches the rider. */
  absorbForVehicle(p, amount) {
    const d = p.seatOf ? this.players.get(p.seatOf) : p; // passengers are shielded by the driver's vehicle
    if (!d?.riding) return amount;
    const id = d.riding;
    const taken = amount * VEHICLE_ABSORB;
    d.vehicles[id] = Math.max(0, d.vehicles[id] - taken);
    d.dirty = true;
    if (d.vehicles[id] <= 0) { this.setRide(d, null); this.fx('bdie', d.x, d.y, { w: 1 }); this.emitTo(d.id, 'match:notice', { k: 'vehicle_broken' }); }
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
    this.bots?.heard(p, i);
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

  /** A gesture or a dance (null: stop). `owned`: what this player was given or has bought. */
  emote(playerId, id, owned) {
    const p = this.players.get(playerId);
    return !p || this.over ? fail('not_in_match') : this.emotes.play(p, id, owned);
  }

  trade(playerId, d) {
    const p = this.players.get(playerId);
    if (!p || this.over || p.state === PSTATE.ELIMINATED) return fail('not_in_match');
    p.activeAt = this.time;
    return this.trades.handle(p, d);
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
    this.setRide(p, null);
    this.unseat(p);
    if (!this.over && !p.saved && !this.tutorial) {
      p.saved = true;
      const results = this._resultsFor([p], 'left', null);
      try { this.onLeave?.(results); } catch (e) { console.error('[game] onLeave failed', e); }
    }
    this.buildings.ownerLeaves(p);
    this.rules.onPlayerRemoved(p);
    this.departed.push(p);
    this.players.delete(playerId);
    this.emit('match:playerLeft', { id: playerId });
    if (!this.over) this.rules.checkAllDown?.();
  }

  /** The Crafting Station of theirs that is close enough to buy something (the best one), or false. (Where there is a shop: is it open?) */
  craftingNear(p) {
    if (this.rules.shopOpen) return this.rules.shopOpen(p);
    let best = false;
    for (const b of this.buildings.list.values()) {
      if (b.type === 'crafting_station' && b.team === p.team && Math.hypot(b.x - p.x, b.y - p.y) <= this.cfg.craftRange && !(best.level >= b.level)) best = b;
    }
    return best;
  }

  /** Players a dead or knocked-out player can watch: living teammates first, then anyone alive. */
  watchable(p) {
    const alive = [...this.players.values()].filter((q) => q !== p && (q.state === PSTATE.ALIVE || q.state === PSTATE.DOWNED));
    const mates = alive.filter((q) => q.team === p.team);
    return mates.length ? mates : alive;
  }

  /** Whose view a player sees: their own while alive, otherwise the one they chose to watch. */
  focusOf(p) {
    if (p.state !== PSTATE.DEAD && p.state !== PSTATE.ELIMINATED) return p;
    const list = this.watchable(p);
    return list.find((q) => q.id === p.spec) ?? list[0] ?? p;
  }

  spectate(p, id) {
    if (p.state !== PSTATE.DEAD && p.state !== PSTATE.ELIMINATED) return fail('not_dead');
    if (!this.watchable(p).some((q) => q.id === id)) return fail('cannot_watch');
    p.spec = id;
    return { ok: true };
  }

  /** One-shot requests (build / upgrade / weapons ...). Always returns {ok, error?}. */
  handleAction(playerId, a) {
    const p = this.players.get(playerId);
    if (p && !this.over && a.t === 'spectate') return this.spectate(p, a.p);
    if (!p || this.over || p.state === PSTATE.ELIMINATED) return fail('not_in_match');
    p.activeAt = this.time;
    if (p.zombie && a.t !== 'start') return fail('you_are_a_zombie');
    if (EMOTE_ENDS.has(a.t)) this.emotes.stop(p);
    switch (a.t) {
      case 'cure': return this.cure(p);
      case 'special': return this.classes.use(p, a);
      case 'build': return this.buildings.place(p, a);
      case 'row': return this.buildings.row(p, a);
      case 'undo': return this.buildings.undo(p, a.ids);
      case 'mend': return this.buildings.repairAll(p);
      case 'upgrade': return this.buildings.upgrade(p, a.id);
      case 'repair': return this.buildings.repair(p, a.id);
      case 'demolish': return this.buildings.demolish(p, a.id);
      case 'gate': return fail('doors_are_automatic');
      case 'bag': return this.upgradeBag(p);
      case 'vehicle': return this.vehicleAction(p, a);
      case 'weapon': {
        if (!p.alive || !p.weapons.has(a.w)) return fail('not_owned');
        if (p.riding) this.setRide(p, null);
        if (p.cur !== a.w) { p.cur = a.w; p.reloadLeft = 0; p.attackCd = Math.max(p.attackCd, 0.2); p.dirty = true; }
        return { ok: true };
      }
      case 'reload': return { ok: p.alive && this.combat.startReload(p) };
      case 'start': return this.waves.get(p.team)?.vote(p, a.on) ?? fail('no_waves');
      case 'star': return this.addStar(p, a.w);
      case 'buy': {
        if (!p.alive) return fail('not_alive');
        const shop = this.craftingNear(p);
        if (!shop) return fail(this.rules.shopOpen ? 'shop_closed' : 'need_crafting_station');
        const r = this.rules.buy ? this.rules.buy(p, a) : this._buy(p, a);
        if (r.ok) this.buildings.used(shop);
        return r;
      }
      default: return fail('unknown_action');
    }
  }

  /** One more star for a gun, at a Crafting Station that is good enough for it. It comes back loaded. */
  addStar(p, id) {
    if (!p.alive) return fail('not_alive');
    const gun = p.weapons.get(id), pool = this.poolOf(p);
    if (!gun) return fail('not_owned');
    if (!GUN_STARS[id] || this.rules.buy) return fail('not_for_sale'); // (Bomb Defusal: guns are bought for a round)
    const n = p.starsOf(id) + 1, cost = starPrice(id, n - 1);
    if (!cost) return fail('all_stars');
    const shop = this.craftingNear(p);
    if (!shop) return fail('need_crafting_station');
    if (shop.level < n) return fail('station_too_low');
    if (!pool.can(cost)) return fail('cannot_afford');
    pool.spend(cost);
    gun.stars = n;
    gun.mag = p.gunOf(id).magazine;
    if (p.cur === id) p.reloadLeft = 0;
    p.dirty = true;
    this.buildings.used(shop);
    this.fx('star', p.x, p.y, { p: p.id, w: id, n });
    return { ok: true, stars: n };
  }

  /** Weapons, ammo and gear at a Crafting Station. */
  _buy(p, a) {
    const pool = this.poolOf(p);
    if (a.what === 'gear') {
      const g = GEAR[a.item];
      if (!g) return fail('not_for_sale');
      if (p.gear[a.item] >= g.max) return fail('gear_full');
      if (!pool.can(g.cost)) return fail('cannot_afford');
      pool.spend(g.cost);
      p.gear[a.item]++;
      p.dirty = true;
      return { ok: true };
    }
    if (a.what === 'weapon') {
      const w = WEAPONS[a.item];
      if (!w || !w.cost) return fail('not_for_sale');
      if (p.weapons.has(a.item)) return fail('already_owned');
      if (!pool.can(w.cost)) return fail('cannot_afford');
      pool.spend(w.cost);
      p.giveWeapon(a.item);
      if (w.ammo) p.addAmmo(w.ammo, AMMO[w.ammo].pack);
      return { ok: true };
    }
    const am = AMMO[a.item];
    if (!am) return fail('not_for_sale');
    if (p.reserve[a.item] >= p.ammoMax(a.item)) return fail('ammo_full');
    if (!pool.can(am.cost)) return fail('cannot_afford');
    pool.spend(am.cost);
    p.addAmmo(a.item, am.pack);
    p.dirty = true;
    return { ok: true };
  }

  // ---- init / snapshots ----------------------------------------------------------------
  /** Everything a (re)connecting client needs to build the world locally. */
  initPayload(forPlayerId) {
    const me = this.players.get(forPlayerId);
    return {
      ranked: this.ranked,
      tutorial: this.tutorial || undefined,
      stage: this.stage,
      special: this.special && { id: this.special.id, name: this.special.name, night: !!this.special.night },
      teams: this.rules.teamNames?.() ?? null,
      // A refreshed/reconnected page restarts its prediction; it must continue numbering
      // after the last command the server saw, otherwise its inputs look like duplicates.
      resumeSeq: me ? me.lastReceivedSeq + 1 : 0,
      code: this.code,
      mode: this.mode,
      seed: this.seed,
      theme: this.theme,
      big: this.big || undefined,
      checksum: this.checksum,
      tickRate: this.tickRate,
      worldSize: this.map.size,
      you: forPlayerId,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, team: p.team, hat: p.hat, skin: p.skin, pet: p.pet, trail: p.trail, nm: p.nm, sh: p.shirt ?? undefined, ...p.body, lv: p.lv, tag: p.tag, champ: p.champ || undefined, bot: p.bot || undefined, cls: p.cls || undefined })),
      tick: this.tick_n,
      buildings: this.buildings.netList(),
      ...this.resources.snapshotState(),
      searched: me ? this.resources.searchedBy(me) : [],
      heli: this.heli.lands || undefined, // the tick it lands, or has landed
      drops: this.pets.netDrops(),
      stays: this.classes.netList(),
      emotes: this.emotes.netState(), // (that this is here at all tells the client that there are emotes...)
      trade: this.trades.on, // (...and this, that people can trade here)
      stars: !this.rules.buy, // (...and this, that guns can get stars)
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
    for (const z of this.zombies.values()) if (!z.under) this.zhash.insert(z); // a burrowed boss can't be hit

    this.bots?.update();
    for (const p of this.players.values()) this._updatePlayer(p);
    this._separatePlayers();
    for (const p of this.players.values()) if (p.riding && p.passengers.length) this._placeSeated(p);
    this.rules.update(TICK_DT);
    if (!this.over) this.heli.update(TICK_DT);
    if (this.over) return;
    for (const w of this.waves.values()) w.update(TICK_DT);
    this.zsys.update(TICK_DT);
    this.survivors.update(TICK_DT);
    this.buildings.update(TICK_DT);
    this.combat.update(TICK_DT);
    this.pets.update(TICK_DT);
    this.classes.update(TICK_DT);
    this.resources.update();
    this.emotes.update();
    this.trades.update();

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
      if (cmd.mx || cmd.my || cmd.fire || cmd.use || cmd.aim !== p.aim) p.activeAt = this.time;
      tickDash(p); // every command, like the client's prediction, so both agree on when a dash is ready
      if (!p.alive) { p.fire = false; p.use = false; p.dashT = 0; continue; } // downed / dead / eliminated: inputs are acknowledged but ignored
      if (!p.seatOf && !this.rules.frozen?.(p)) stepPlayer(this.move, p, cmd, TICK_DT); // passengers ride along
      if (p.dashStarted) {
        p.dashStarted = false;
        p.invuln = Math.max(p.invuln, DASH.iframes);
        this.douse(p, true); // stop, drop and roll
        this.fx('dash', p.x, p.y, { p: p.id, a: Math.round(Math.atan2(p.dashY, p.dashX) * 100) / 100 });
      }
      p.aim = cmd.aim;
      p.fire = !!cmd.fire;
      const use = !!cmd.use;
      if (use && !p.use) p.useEdge = true;
      p.use = use;
      if ((cmd.mx !== 0 || cmd.my !== 0) && !p.seatOf) p.moving = true;
    }
    if (p.state === PSTATE.ELIMINATED) return;
    this._infectionTick(p, TICK_DT);
    if (p.cls) this.classes.tick(p, TICK_DT);
    if (p.chill > 0 && ((p.chill -= TICK_DT) <= 0 || !p.alive)) { p.chill = 0; p.setSpeed(); }
    if (p.burn > 0 || this.lava) this._heatTick(p, TICK_DT);
    if (p.seatOf && (!p.alive || !this.players.get(p.seatOf)?.riding)) this.unseat(p);
    if (p.riding && !p.alive) this.setRide(p, null);
    const regen = p.mods.regen + (this.ease.heal && this.waves.get(p.team)?.phase === 'prep' ? this.ease.heal * p.maxHealth : 0); // (a breather between two waves)
    if (p.alive && regen > 0 && p.health < p.maxHealth && this.time - p.lastHurt >= 3) {
      const before = Math.round(p.health);
      p.health = Math.min(p.maxHealth, p.health + regen * TICK_DT);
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
    for (const p of this.players.values()) if (p.alive && !p.seatOf && !p.passengers.length) list.push(p);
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
    if (p.zombie || this.heli.atHand(p)) return; // (there, Use is for getting in)
    if (this.rules.interact?.(p)) return;
    for (const q of this.players.values()) {
      if (q.state === PSTATE.DOWNED && Math.hypot(q.x - p.x, q.y - p.y) <= this.cfg.reviveRange) return; // reviving takes priority
    }
    if (this.survivors.recruitNear(p)) return;
    if (!p.riding && !p.seatOf) { const d = this._freeSeatNear(p); if (d) { this.board(p, d); return; } }
    const crate = this.resources.nearestCrate(p, this.cfg.interactRange);
    if (crate) this.resources.search(p, crate);
  }

  // ---- output --------------------------------------------------------------------------
  _broadcast() {
    // reliable state changes + visual effects, batched once per tick
    if (this.keyed.size) { for (const e of this.keyed.values()) this.out.push(e); this.keyed.clear(); }
    const events = this.out.length ? this.out : null;
    if (events) { this.emit('match:events', events); this.out = []; }

    const rv = this.rv.size ? [...this.rv].map(([id, v]) => [id, Math.round(v * 100)]) : null;
    const rows = [];
    for (const p of this.players.values()) rows.push(p.toNet());
    const acks = {};
    for (const p of this.players.values()) if (!p.bot) acks[p.id] = p.lastProcessedSeq;

    for (const p of this.players.values()) {
      if (p.bot) continue; // nobody is watching
      const focus = this.focusOf(p); // dead / knocked-out players see what the teammate they watch sees
      const fx = focus.x, fy = focus.y, R2 = VIEW_RADIUS * VIEW_RADIUS;
      const z = [];
      for (const zb of this.zombies.values()) {
        const dx = zb.x - fx, dy = zb.y - fy;
        if (dx * dx + dy * dy <= R2) z.push(this.zsys.toNet(zb));
      }
      const pr = [];
      for (const b of this.combat.projectiles) {
        const dx = b.x - fx, dy = b.y - fy;
        if (dx * dx + dy * dy > R2) continue;
        const row = [b.id, PROJ_KIND[b.kind], Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10, Math.round(b.angle * 10) / 10];
        if (b.kind === 'sticky') row.push(0, Math.round(b.air * 100) || 1); else if (b.hand && b.ownerId === p.id) row.push(1); // yours: your client shows its own copy of it
        pr.push(row);
      }
      const wm = this.waves.get(p.team);
      const snap = { t: this.tick_n, p: rows, a: acks, z, pr };
      const h = this.survivors.netRows(fx, fy, R2);
      if (h) snap.h = h;
      if (wm) snap.w = wm.info(p);
      const m = this.rules.hud?.(p);
      if (m) snap.m = m;
      if (rv) snap.rv = rv;
      if (p.getIn > 0) snap.gi = Math.min(100, Math.round((p.getIn / HELI.hold) * 100));
      this.emitTo(p.id, 'match:snapshot', snap, events); // (with the events: they may go in one message, see RoomManager._tell)
    }

    for (const p of this.players.values()) {
      if (p.bot) continue;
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
      id: p.id, name: p.name, nm: p.nm === 'none' ? undefined : p.nm, accountId: p.accountId, kills: p.kills, deaths: p.deaths, gathered: p.gathered,
      built: p.built, revives: p.revives, damage: Math.round(p.damageDealt), level: p.level, xp: p.xpEarned, bossKills: p.bossKills, bossAssists: p.bossAssists, combo: p.bestCombo,
      won: this.rules.won ? this.rules.won(p, winnerId) : p.id === winnerId, left: !!p.saved, rescued: p.rescued || undefined, score: p.score, team: p.team, bot: p.bot || undefined,
    }));
  }

  /** How many people took part (bots don't count: beating only them is not a win for the records). */
  _people() { return [...this.players.values(), ...this.departed].filter((p) => !p.bot).length; }

  _waveReached() { return Math.max(this.maxWave, ...[...this.waves.values()].map((w) => w.wave), 0); }

  /** Results for just these players (someone leaving mid-match, or getting away with the helicopter). Whoever is knocked out already has a place, and keeps it. */
  _resultsFor(list, reason, winnerId) {
    const size = this.players.size + this.departed.length, out = this.rules.placement ?? [];
    const players = this._rows(list, winnerId).map((r) => ({ ...r, left: false, place: out.includes(r.id) ? size - out.indexOf(r.id) : 0 }));
    return { mode: this.mode, ranked: this.ranked, size, people: this._people(), reason, winnerId, wave: this._waveReached(), durationSec: Math.round(this.time), players, outcome: 'left', stage: this.stage, cleared: this.cleared, theme: this.theme, special: this.special?.id ?? null, xpMult: this.special?.xp ?? 1 };
  }

  finish({ reason, winnerId }) {
    if (this.over) return;
    this.over = true;
    this.loop.stop();
    const all = [...this.players.values(), ...this.departed];
    const rows = this._rows(all, winnerId);
    let order = rows;
    if (this.rules.order) order = this.rules.order(rows, winnerId);
    else if (this.mode === GAME_MODES.COMPETITIVE) {
      const elim = this.rules.placement; // first eliminated ... last eliminated
      const rank = (id) => (id === winnerId ? 0 : elim.includes(id) ? elim.length - elim.indexOf(id) : 0.5); // (0.5: still standing)
      order = [...rows].sort((a, b) => rank(a.id) - rank(b.id));
    } else order = [...rows].sort((a, b) => b.kills - a.kills);
    order.forEach((r, i) => { r.place = i + 1; });
    const results = {
      mode: this.mode, ranked: this.ranked, size: all.length, people: this._people(), reason, winnerId, wave: this._waveReached(),
      durationSec: Math.round(this.time), players: order, stage: this.stage, cleared: this.cleared, theme: this.theme,
      special: this.special?.id ?? null, xpMult: this.special?.xp ?? 1,
      outcome: reason === 'rescued' ? reason : this.rules.outcome ?? (this.mode === GAME_MODES.COMPETITIVE ? 'versus' : 'defeat'),
      winnerTeam: this.rules.winnerTeam ?? null,
      tutorial: this.tutorial || undefined,
      teams: this.rules.teamNames?.() ?? null,
    };
    this.finalResults = results;
    this.out.push({ k: 'fx', f: 'end', x: 0, y: 0 });
    this._broadcast();
    this.emit('match:end', results);
    try { this.onEnd?.(results); } catch (e) { console.error('[game] onEnd failed', e); }
  }
}
export { MODE_RULES, canAfford };
