import { RULES, XP } from '@zd/shared';
import { GameRules } from './GameRules.js';
import { PSTATE } from '../Player.js';
import { WaveManager } from '../WaveManager.js';

/**
 * Cooperative survival: one shared base and wave track; everyone keeps their own bag.
 * The team loses when the core falls, or when every player is dead at the same time. Whoever gets away with the
 * helicopter wins, and is out of it (state ELIMINATED); the others play on.
 */
export class CoopRules extends GameRules {
  setup() {
    const room = this.room;
    room.buildings.addCore('coop', room.map.baseZone.x, room.map.baseZone.y);
    room.waves.set('coop', new WaveManager(room, 'coop'));
  }

  teamOf() { return 'coop'; }

  spawnPoint(index) {
    const core = this.room.buildings.coreOf('coop');
    const a = (index / 6) * Math.PI * 2 + 0.4;
    return { x: Math.round(core.x + Math.cos(a) * 72), y: Math.round(core.y + Math.sin(a) * 72) };
  }

  canManage(p, b) { return b.team === 'coop'; }

  onPlayerHealthZero(p) {
    p.state = PSTATE.DOWNED;
    p.downedLeft = RULES.downedSeconds;
    p.fire = false;
    p.queue.length = 0;
    p.deaths += 0; // a death is counted when the countdown expires
    p.dirty = true;
    this.room.fx('down', p.x, p.y, { p: p.id });
  }

  won(p, winnerId) { return p.rescued || p.id === winnerId; }

  /** Everybody dead at once (nobody alive or waiting to be revived), or no person left as the helicopter has taken them: the run is over. */
  checkAllDown() {
    const room = this.room;
    if (room.over || room.players.size === 0) return;
    const on = [...room.players.values()].filter((p) => p.state !== PSTATE.ELIMINATED);
    if (on.length < room.players.size && !on.some((p) => !p.bot)) room.finish({ reason: 'rescued', winnerId: null });
    else if (on.every((p) => p.state === PSTATE.DEAD)) room.finish({ reason: 'all_dead', winnerId: null });
  }

  onCoreDestroyed() {
    this.room.finish({ reason: 'core_destroyed', winnerId: null });
  }

  update(dt) {
    const room = this.room;
    for (const p of room.players.values()) {
      if (p.state === PSTATE.DOWNED) {
        p.downedLeft -= dt;
        p.dirty = true;
        if (p.downedLeft <= 0) {
          p.state = PSTATE.DEAD;
          p.deaths++;
          p.respawnLeft = RULES.respawnSeconds;
          if (p.riding) room.setRide(p, null);
          room.fx('die', p.x, p.y, { p: p.id });
          this.checkAllDown();
          if (room.over) return;
        }
      } else if (p.state === PSTATE.DEAD) {
        p.respawnLeft -= dt;
        p.dirty = true;
        if (p.respawnLeft <= 0) this._respawn(p);
      }
    }
    this._revive(dt);
  }

  _respawn(p) {
    const room = this.room;
    const idx = [...room.players.keys()].indexOf(p.id);
    const sp = this.spawnPoint(idx);
    p.x = sp.x; p.y = sp.y;
    this.restore(p, RULES.respawnHpFraction);
    p.invuln = RULES.invulnAfterRespawnSeconds;
    // configurable respawn penalty: a little of your own gold
    room.poolOf(p)?.take('gold', room.cfg.respawnGoldPenalty);
    room.fx('respawn', p.x, p.y, { p: p.id });
  }

  /** Somebody who was knocked down is back on their feet, thanks to `by` (if it was somebody else). */
  raise(p, by) {
    const room = this.room;
    this.restore(p, RULES.reviveHpFraction);
    p.invuln = 1.5;
    if (by) { by.revives++; room.addXp(by, XP.revive); }
    room.fx('revive', p.x, p.y, { p: p.id });
  }

  /** Holding `use` next to a downed teammate for `reviveSeconds` revives them (a Medic is quicker). */
  _revive(dt) {
    const room = this.room;
    for (const p of room.players.values()) {
      if (!p.alive || !p.use) { p.reviveTarget = null; p.reviveProgress = 0; continue; }
      let target = null;
      for (const q of room.players.values()) {
        if (q.state !== PSTATE.DOWNED) continue;
        if (Math.hypot(q.x - p.x, q.y - p.y) <= RULES.reviveRange) { target = q; break; }
      }
      if (!target) { p.reviveTarget = null; p.reviveProgress = 0; continue; }
      if (p.reviveTarget !== target.id) { p.reviveTarget = target.id; p.reviveProgress = 0; }
      p.reviveProgress += dt * p.mods.revive;
      room.rv.set(target.id, p.reviveProgress / RULES.reviveSeconds);
      if (p.reviveProgress >= RULES.reviveSeconds) {
        this.raise(target, p);
        p.reviveTarget = null; p.reviveProgress = 0;
      }
    }
  }
}
