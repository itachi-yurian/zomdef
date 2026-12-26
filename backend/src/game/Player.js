import { NET, printedShirt, gunAt, WEAPONS, WEAPON_ORDER, STARTING_WEAPONS, STARTING_RESERVE, AMMO, levelBonuses, levelForXp, xpForLevel, playerMods, moveOf, critOf, skillNumbers, XP, CLASSES, DEFAULT_LOOK, bodyOf, VEHICLES, VEHICLE_ORDER, RULES, CHILL } from '@zd/shared';

export const PSTATE = { ALIVE: 0, DOWNED: 1, DEAD: 2, ELIMINATED: 3 };

/** Server-side player entity. Clients never write to any of these fields. */
export class GamePlayer {
  constructor({ id, name, color, x, y, team, accountId = null, look = DEFAULT_LOOK, xp = 0, tag = null, champ = false, bot = false, cls = null, skills = null, even = false }) {
    this.id = id;
    this.name = name;
    this.bot = bot; // played by the server (see bots/): fills an empty seat
    this.tag = tag; // clan tag, shown before the name
    this.champ = !!champ; // in last week's champion clan (a crown by the tag)
    this.spec = null; // while dead: id of the player they watch
    // One global level: the match starts at your profile level and xp earned here raises it directly.
    this.xpBase = Math.max(0, Math.floor(Number(xp) || 0));
    this.lv = levelForXp(this.xpBase); // shown next to the name; same as this.level
    this.level = this.lv;
    this.even = !!even; // a match where a level alone makes nobody stronger (see isEven)
    this.color = color;
    this.hat = look.hat;
    this.skin = look.skin;
    this.trail = look.trail ?? 'none'; // what they leave behind when they run
    this.nm = look.name ?? 'none'; // the colours their name is written in
    this.shirt = printedShirt(look.color) ? look.color : null; // a shirt with a pattern (`color` alone is one colour)
    this.body = bodyOf(look); // {gender, tone, hair, dye}: only for the eyes
    this.pet = look.pet ?? 'none'; // the dog or drone at your side (see Pets.js)
    this.petCd = 1; // until it can do something again
    this.team = team; // 'coop' or the player's own id (competitive)
    this.accountId = accountId;
    this.x = x;
    this.y = y;
    this.aim = 0;
    this.connected = true;
    this.moving = false;
    this.state = PSTATE.ALIVE;

    // class (see shared/classes and ClassMoves): its special move is ready again after `moveCd` seconds, and works for `moveLeft`
    this.cls = CLASSES[cls] ? cls : null;
    this.moveCd = 0;
    this.moveLeft = 0;
    this.moveMore = 0; // seconds it has been made longer (a Soldier's Blood Rush)
    this.boost = 1; // what your own attacks are multiplied with for `boostLeft` seconds (a Medic's Adrenaline)
    this.boostLeft = 0;

    this.skills = skills; // your skill tree ({id: points}, see shared/skills), or null where it doesn't count
    this.mods = playerMods(this.skills ?? {}, this.cls);
    this.maxHealth = this.health = 0; // (recalc below fills them in)
    this.dmgMult = 1;
    this.lastHurt = -Infinity;
    this.emote = null; // {id, until}: the gesture or dance they are doing (see Emotes)
    this.emoteAt = -Infinity;
    this.chatAt = -Infinity;
    this.sayAt = -Infinity;

    // bag: level (slots come from it + team storage + skills) and fractional gathering left-overs
    this.bagLv = 1;
    this.frac = { wood: 0, stone: 0, iron: 0, gold: 0 };

    // vehicles: owned ones keep their health for the match; `riding` is the one in use (or null)
    this.vehicles = {}; // id -> hp
    this.riding = null;
    this.speedMult = 1;
    this.seatOf = null; // id of the teammate whose vehicle we sit in as a passenger
    this.passengers = []; // ids riding along in our vehicle

    // infection: seconds left before turning (0 = healthy); a turned player is a zombie for a while
    this.infected = 0;
    this.zombie = false;
    this.zombieLeft = 0;
    this.chill = 0; // seconds of cold legs left (Frostbiter)
    this.burn = 0; // seconds until the fire you are in goes out (Cinder, lava)
    this.burnDmg = 0; // what it does every BURN.every seconds
    this.burnNext = 0;
    this.gas = 0; // seconds in the gas around the helicopter's landing place
    this.getIn = 0; // seconds they have been getting into it
    this.rescued = false; // got away with it
    this.gear = { antidote: 0 };
    this.money = 0; // Bomb Defusal
    this.armor = false;
    this.bomb = false; // carrying the bomb
    this.score = 0; // Zombie Brawl points
    this.ramCd = new Map(); // zombie id -> time it may be hit again

    // weapons & ammo
    this.owned = [...STARTING_WEAPONS];
    this.weapons = new Map(STARTING_WEAPONS.map((w) => [w, { mag: WEAPONS[w].magazine ?? 0 }]));
    this.cur = 'pistol';
    this.reserve = Object.fromEntries(Object.entries(STARTING_RESERVE).map(([k, n]) => [k, Math.round(n * this.mods.ammo)]));
    this.attackCd = 0;
    this.reloadLeft = 0;
    // dash (see DASH in shared/movement): ticks left, cooldown ticks, direction
    this.dashT = 0;
    this.dashCd = 0;
    this.dashX = 1;
    this.dashY = 0;
    this.dashStarted = false;
    // kill combos: kills with your own weapon less than COMBO.window seconds apart
    this.combo = 0;
    this.comboAt = -Infinity;
    this.bestCombo = 0;

    // per-state timers
    this.downedLeft = 0;
    this.respawnLeft = 0;
    this.invuln = 0;
    this.reviveTarget = null;
    this.reviveProgress = 0;
    this.fire = false;
    this.use = false;
    this.useEdge = false;

    // stats for results / progression
    this.kills = 0;
    this.deaths = 0;
    this.gathered = 0;
    this.built = 0;
    this.xpOwed = 0; // XP they got for buildings they have taken back
    this.revives = 0;
    this.damageDealt = 0;
    this.bossKills = 0;
    this.bossAssists = 0; // bosses the team brought down while they were playing
    this.xpEarned = 0;
    this.xpPart = 0; // less than a whole point, so far
    this.activeAt = 0; // when they last touched the game (match time)
    this.beaten = new Map(); // player id -> how often they have beaten them in this match

    this.dirty = true; // private state needs re-sending

    // input handling
    this.queue = [];
    this.lastReceivedSeq = -1;
    this.lastProcessedSeq = -1;
    // Movement budget in ticks: refills 1/tick, capped. Caps the long-run command rate at
    // exactly the tick rate, so flooding the socket cannot make a player move faster.
    this.budget = 0;
    this.recalc();
    this.setSpeed();
  }

  /** How many stars one of their guns has (see shared/gunStars). */
  starsOf(id) { return this.weapons.get(id)?.stars ?? 0; }
  /** A weapon the way it is in their hands. */
  gunOf(id) { return gunAt(id, this.starsOf(id)); }
  get weapon() { return this.gunOf(this.cur); }
  /** The special move that is working right now ('tank' behind the shield, 'soldier' in a rage), or null. */
  get move() { return this.moveLeft > 0 ? this.cls : null; }
  /** What the time between two attacks is multiplied with. */
  get pace() { return this.mods.interval * (this.move === 'soldier' ? this.ownMove.interval : 1); }
  /** How hard your own weapons hit right now. */
  get punch() { return this.dmgMult * this.boost; }
  /** What a critical hit is multiplied with. */
  get critMult() { return critOf(this.mods); }
  /** How much ammo of a kind fits in the pockets. */
  ammoMax(kind) { return Math.round(AMMO[kind].max * this.mods.ammo); }
  addAmmo(kind, n) { this.reserve[kind] = Math.max(this.reserve[kind], Math.min(this.ammoMax(kind), this.reserve[kind] + n)); }

  /** Get on (or off, with null) a vehicle this player owns. Use room.setRide so passengers get off too. */
  ride(id) {
    if (id && !(id in this.vehicles)) return false;
    this.riding = id;
    this.setSpeed();
    this.fire = false;
    this.dirty = true;
    return true;
  }
  /** How fast we move right now: on wheels, as a zombie, in heavy armor (Tank), or with cold legs. The client works it out the same way. */
  setSpeed() {
    this.speedMult = this.riding ? VEHICLES[this.riding].speed : (this.zombie ? RULES.zombieSpeed : this.mods.speed) * (this.chill > 0 ? CHILL.mult : 1);
    this.dirty = true;
  }
  get alive() { return this.state === PSTATE.ALIVE; }

  /** Returns false when the command is a duplicate / out of order (ignored). */
  enqueue(cmd) {
    if (cmd.seq <= this.lastReceivedSeq) return false;
    this.lastReceivedSeq = cmd.seq;
    if (this.queue.length >= NET.maxInputQueue) this.queue.shift();
    this.queue.push(cmd);
    return true;
  }

  get totalXp() { return this.xpBase + this.xpEarned; }

  /** Parts of a point add up. Returns whether it was enough for a new level. */
  grantXp(n) {
    this.xpPart += Math.max(0, n);
    const whole = Math.floor(this.xpPart + 1e-9);
    this.xpPart -= whole;
    n = Math.min(whole, XP.match - this.xpEarned);
    if (n <= 0) return false;
    this.xpEarned += n;
    const level = levelForXp(this.totalXp);
    const leveled = level > this.level;
    if (leveled) { this.level = level; this.lv = level; this.recalc(this.even ? 0 : 0.2); }
    this.dirty = true;
    return leveled;
  }

  /** Re-derives max health, damage and the special move from level + skills + class. Any max-HP gain is also healed, plus `healFrac` of max. */
  recalc(healFrac = 0) {
    const b = levelBonuses(this.level, this.even);
    this.mods = playerMods(this.skills ?? {}, this.cls);
    this.ownMove = moveOf(this.cls, this.skills ?? {}); // the move of the class, the way your skills have made it
    const maxHp = Math.round(b.maxHp * this.mods.hp * (this.zombie ? RULES.zombieHpMult : 1));
    const gain = maxHp - this.maxHealth;
    this.maxHealth = maxHp;
    if (this.alive) this.health = Math.min(maxHp, this.health + Math.max(0, gain) + maxHp * healFrac);
    this.dmgMult = b.damageMult * this.mods.dmg;
    this.dirty = true;
  }

  giveWeapon(id, state = { mag: WEAPONS[id].magazine ?? 0 }) {
    if (this.weapons.has(id)) return false;
    this.weapons.set(id, state);
    this.owned = WEAPON_ORDER.filter((w) => this.weapons.has(w));
    this.dirty = true;
    return true;
  }

  /** Hands a weapon over (see Trades): returns it the way it is, with its stars and what is left in its magazine. */
  dropWeapon(id) {
    const state = this.weapons.get(id);
    this.weapons.delete(id);
    this.owned = this.owned.filter((w) => w !== id);
    if (this.cur === id) { this.cur = this.weapons.has('pistol') ? 'pistol' : this.owned[0]; this.reloadLeft = 0; }
    this.dirty = true;
    return state;
  }

  /**
   * Public (network) representation: [id,x,y,aim,hp,flags,weaponIdx,(stars of that gun)]. flags: bit0 connected, bit1 moving,
   * bits2-3 state, bits4-5 vehicle (0 none, else VEHICLE_ORDER index + 1), bit6 turned zombie, bit7 infected,
   * bit8 passenger, bit9 carries the bomb, bit10 armor, bit11 dashing, bit12 chilled, bit13 behind the Tank's shield,
   * bit14 in the Soldier's rage, bit15 the shield covers friends close by, too, bit16 on fire.
   */
  toNet() {
    const row = [
      this.id,
      Math.round(this.x * 10) / 10,
      Math.round(this.y * 10) / 10,
      Math.round(this.aim * 100) / 100,
      Math.max(0, Math.round(this.health)),
      (this.connected ? 1 : 0) | (this.moving ? 2 : 0) | (this.state << 2) | ((this.riding ? VEHICLE_ORDER.indexOf(this.riding) + 1 : 0) << 4)
        | (this.zombie ? 64 : 0) | (this.infected > 0 ? 128 : 0) | (this.seatOf ? 256 : 0) | (this.bomb ? 512 : 0) | (this.armor ? 1024 : 0)
        | (this.dashT > 0 ? 2048 : 0) | (this.chill > 0 ? 4096 : 0) | (this.move === 'tank' ? (this.ownMove.cover ? 40960 : 8192) : this.move === 'soldier' ? 16384 : 0) | (this.burn > 0 ? 65536 : 0),
      WEAPON_ORDER.indexOf(this.cur),
    ], stars = this.starsOf(this.cur);
    if (stars) row.push(stars);
    return row;
  }

  /** Private state, sent only to this player (and spectators of nobody). */
  toYou(pool, slots) {
    const mags = {};
    let stars;
    for (const [id, s] of this.weapons) { mags[id] = s.mag; if (s.stars) (stars ??= {})[id] = s.stars; }
    return {
      res: { ...pool.res },
      bag: { lv: this.bagLv, slots },
      veh: { own: { ...this.vehicles }, ride: this.riding, seat: this.seatOf, pass: this.passengers.length },
      inf: Math.ceil(this.infected),
      zombie: this.zombie,
      zl: Math.ceil(this.zombieLeft),
      cold: this.chill > 0 || undefined,
      hot: this.burn > 0 || undefined,
      cls: this.cls ? { id: this.cls, cd: Math.round(this.moveCd * 10) / 10, on: Math.round(this.moveLeft * 10) / 10 } : undefined,
      gear: { ...this.gear },
      money: this.money,
      armor: this.armor,
      bomb: this.bomb,
      score: this.score,
      owned: this.owned,
      cur: this.cur,
      mags,
      stars,
      reserve: { ...this.reserve },
      hp: Math.max(0, Math.round(this.health)),
      maxHp: this.maxHealth,
      xp: this.totalXp - xpForLevel(this.level), // progress inside the current (global) level
      xpNext: xpForLevel(this.level + 1) - xpForLevel(this.level),
      level: this.level,
      st: this.state,
      away: this.rescued || undefined, // out, but as a winner: the helicopter has got them
      dl: Math.ceil(this.downedLeft),
      rl: Math.ceil(this.respawnLeft),
      rd: Math.round(this.reloadLeft * 100) / 100,
      kills: this.kills,
      sk: this.skills ? skillNumbers(this.skills) : undefined,
    };
  }
}
