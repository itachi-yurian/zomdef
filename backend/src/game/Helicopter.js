import { HELI, HELI_MODES, gasShare, heliBody, inGas } from '@zd/shared';
import { PSTATE } from './Player.js';

const GAS_EVERY = 0.5; // seconds

/**
 * The helicopter of a match on the big map (see shared/gameConfig/helicopter.js): when it comes, who gets in, and the belt
 * of gas around the place where it lands. The gas is there from the start, so nobody can walk there early and wait.
 */
export class Helicopter {
  constructor(room) {
    this.room = room;
    this.place = HELI_MODES.has(room.mode) ? room.map.landing ?? null : null;
    this.lands = 0; // the tick it stands on its pad (0: not called yet)
    this.here = false;
  }

  /** A team has cleared its `n`th wave in this match: is it time? */
  waveCleared(n) {
    const { room } = this;
    if (!this.place || this.lands || n < HELI.waves) return;
    this.lands = room.tick_n + Math.round(HELI.fly * room.tickRate);
    room.event({ k: 'heli', at: this.lands });
  }

  update(dt) {
    const { room } = this;
    if (!this.place) return;
    if (this.lands && !this.here && room.tick_n >= this.lands) {
      this.here = true;
      for (const c of heliBody(this.place)) { room.solid.add(c); room.move.add(c); }
    }
    for (const p of room.players.values()) {
      if (p.state > PSTATE.DOWNED) { p.gas = p.getIn = 0; continue; }
      this._gas(p, dt);
      if (this.here) this._hold(p, dt);
      if (room.over) return;
    }
  }

  /** Nobody gets through the gas on foot. No armor, shield or roll helps against it; the zombies don't mind it. */
  _gas(p, dt) {
    const { room } = this;
    if (p.riding || p.seatOf || p.zombie || !inGas(this.place, p.x, p.y)) { p.gas = Math.max(0, p.gas - 2 * dt); return; }
    const was = p.gas;
    p.gas += dt;
    if (p.state === PSTATE.DOWNED) { p.downedLeft = 0; return; } // (nobody can help them there)
    if (Math.floor(was / GAS_EVERY) === Math.floor(p.gas / GAS_EVERY)) return;
    const hit = gasShare(was) * GAS_EVERY * p.maxHealth;
    p.health -= hit;
    p.lastHurt = room.time;
    p.dirty = true;
    room.fx('hurt', p.x, p.y, { p: p.id, d: Math.round(hit), gas: 1 });
    if (p.health <= 0) { p.health = 0; room.rules.onPlayerHealthZero(p, null); }
  }

  /** Is it standing here, close enough for `p` to get in? */
  atHand(p) { return this.here && p.alive && !p.zombie && Math.hypot(p.x - this.place.x, p.y - this.place.y) <= HELI.reach; }

  _hold(p, dt) {
    if (!p.use || !this.atHand(p)) { p.getIn = 0; return; }
    p.getIn += dt;
    if (p.getIn >= HELI.hold) this.rescue(p);
  }

  /** `p` is in, and has won. Bots who came along get in as well, unless a person stays there with them. */
  rescue(p) {
    const { room, place } = this;
    const near = [...room.players.values()].filter((q) => q !== p && q.state <= PSTATE.DOWNED && !q.zombie && Math.hypot(q.x - place.x, q.y - place.y) < place.clear);
    const off = near.some((q) => !q.bot) ? [p] : [p, ...near];
    for (const q of off) this._off(q);
    room.rules.checkAllDown();
    if (!room.over) for (const q of off) room.rules.onRescued?.(q);
  }

  /** Out of the match, from now on they can only watch. What they did in it counts right away. */
  _off(p) {
    const { room } = this;
    room.setRide(p, null);
    room.unseat(p);
    room.emotes.stop(p);
    p.rescued = true;
    p.state = PSTATE.ELIMINATED;
    p.fire = p.use = p.moving = false;
    p.infected = p.getIn = 0;
    p.queue.length = 0;
    p.dirty = true;
    room.event({ k: 'rescued', id: p.id });
    if (p.bot || p.saved) return;
    const results = { ...room._resultsFor([p], 'rescued', null), outcome: 'rescued', crew: [...room.players.values()].filter((q) => !q.bot).map(({ id }) => ({ id })) };
    p.saved = true;
    room.emitTo(p.id, 'match:rescued', results);
    try { room.onLeave?.(results); } catch (e) { console.error('[game] could not save a rescue', e); }
  }
}
