import { RULES } from '@zd/shared';
import { GameRules } from './GameRules.js';
import { PSTATE } from '../Player.js';
import { ResourcePool } from '../ResourceManager.js';
import { WaveManager } from '../WaveManager.js';

/** Cooperative survival: one shared base, pool and wave track. The team loses when the core falls. */
export class CoopRules extends GameRules {
  setup() {
    const room = this.room;
    room.pools.set('coop', new ResourcePool(room.cfg.startResources));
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
          room.fx('die', p.x, p.y, { p: p.id });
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
    // configurable respawn penalty: some of the team's gold
    const pool = room.pools.get('coop');
    pool.res.gold = Math.max(0, pool.res.gold - room.cfg.respawnGoldPenalty);
    pool.dirty = true;
    room.fx('respawn', p.x, p.y, { p: p.id });
  }

  /** Holding `use` next to a downed teammate for `reviveSeconds` revives them. */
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
      p.reviveProgress += dt;
      room.rv.set(target.id, p.reviveProgress / RULES.reviveSeconds);
      if (p.reviveProgress >= RULES.reviveSeconds) {
        this.restore(target, RULES.reviveHpFraction);
        target.invuln = 1.5;
        p.revives++;
        room.addXp(p, 30);
        p.reviveTarget = null; p.reviveProgress = 0;
        room.fx('revive', target.x, target.y, { p: target.id });
      }
    }
  }
}
