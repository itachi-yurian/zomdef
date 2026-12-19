import { NET, WEAPONS, WEAPON_ORDER, STARTING_WEAPONS, STARTING_RESERVE, levelBonuses, xpToNext } from '@zd/shared';

export const PSTATE = { ALIVE: 0, DOWNED: 1, DEAD: 2, ELIMINATED: 3 };

/** Server-side player entity. Clients never write to any of these fields. */
export class GamePlayer {
  constructor({ id, name, color, x, y, team, accountId = null }) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.team = team; // 'coop' or the player's own id (competitive)
    this.accountId = accountId;
    this.x = x;
    this.y = y;
    this.aim = 0;
    this.connected = true;
    this.moving = false;
    this.state = PSTATE.ALIVE;

    this.level = 1;
    this.xp = 0;
    this.maxHealth = levelBonuses(1).maxHp;
    this.health = this.maxHealth;
    this.dmgMult = 1;

    // weapons & ammo
    this.owned = [...STARTING_WEAPONS];
    this.weapons = new Map(STARTING_WEAPONS.map((w) => [w, { mag: WEAPONS[w].magazine ?? 0 }]));
    this.cur = 'pistol';
    this.reserve = { ...STARTING_RESERVE };
    this.attackCd = 0;
    this.reloadLeft = 0;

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
    this.revives = 0;
    this.damageDealt = 0;
    this.bossKills = 0;
    this.xpEarned = 0;

    this.dirty = true; // private state needs re-sending

    // input handling
    this.queue = [];
    this.lastReceivedSeq = -1;
    this.lastProcessedSeq = -1;
    // Movement budget in ticks: refills 1/tick, capped. Caps the long-run command rate at
    // exactly the tick rate, so flooding the socket cannot make a player move faster.
    this.budget = 0;
  }

  get weapon() { return WEAPONS[this.cur]; }
  get alive() { return this.state === PSTATE.ALIVE; }

  /** Returns false when the command is a duplicate / out of order (ignored). */
  enqueue(cmd) {
    if (cmd.seq <= this.lastReceivedSeq) return false;
    this.lastReceivedSeq = cmd.seq;
    if (this.queue.length >= NET.maxInputQueue) this.queue.shift();
    this.queue.push(cmd);
    return true;
  }

  grantXp(n) {
    this.xp += n;
    this.xpEarned += n;
    let leveled = false;
    while (this.xp >= xpToNext(this.level) && this.level < 30) {
      this.xp -= xpToNext(this.level);
      this.level++;
      leveled = true;
    }
    if (leveled) {
      const b = levelBonuses(this.level);
      const gain = b.maxHp - this.maxHealth;
      this.maxHealth = b.maxHp;
      this.health = Math.min(this.maxHealth, this.health + gain + this.maxHealth * 0.2);
      this.dmgMult = b.damageMult;
    }
    this.dirty = true;
    return leveled;
  }

  giveWeapon(id) {
    if (this.weapons.has(id)) return false;
    this.weapons.set(id, { mag: WEAPONS[id].magazine ?? 0 });
    this.owned = WEAPON_ORDER.filter((w) => this.weapons.has(w));
    this.dirty = true;
    return true;
  }

  /** Public (network) representation: [id,x,y,aim,hp,flags,weaponIdx]. flags: bit0 connected, bit1 moving, bits2-3 state */
  toNet() {
    return [
      this.id,
      Math.round(this.x * 10) / 10,
      Math.round(this.y * 10) / 10,
      Math.round(this.aim * 100) / 100,
      Math.max(0, Math.round(this.health)),
      (this.connected ? 1 : 0) | (this.moving ? 2 : 0) | (this.state << 2),
      WEAPON_ORDER.indexOf(this.cur),
    ];
  }

  /** Private state, sent only to this player (and spectators of nobody). */
  toYou(pool, cap) {
    const mags = {};
    for (const [id, s] of this.weapons) mags[id] = s.mag;
    return {
      res: { ...pool.res },
      cap,
      owned: this.owned,
      cur: this.cur,
      mags,
      reserve: { ...this.reserve },
      hp: Math.max(0, Math.round(this.health)),
      maxHp: this.maxHealth,
      xp: this.xp,
      xpNext: xpToNext(this.level),
      level: this.level,
      st: this.state,
      dl: Math.ceil(this.downedLeft),
      rl: Math.ceil(this.respawnLeft),
      rd: Math.round(this.reloadLeft * 100) / 100,
      kills: this.kills,
    };
  }
}
