import { RULES, XP } from '@zd/shared';
import { GameRules } from './GameRules.js';
import { PSTATE } from '../Player.js';
import { WaveManager } from '../WaveManager.js';

/**
 * Competitive survival: every player has their own base, pool, wave track and zombies; players
 * can attack and raid each other. Dying or losing your core eliminates you; last one standing wins.
 */
export class CompetitiveRules extends GameRules {
  get pvp() { return true; }

  setup() {
    const room = this.room;
    this.zones = new Map();
    let i = 0;
    for (const p of room.players.values()) {
      const zone = room.map.spawnZones[i++ % room.map.spawnZones.length];
      this.zones.set(p.id, zone);
      room.buildings.addCore(p.id, zone.x, zone.y);
      room.waves.set(p.id, new WaveManager(room, p.id));
    }
    this.placement = [];
  }

  teamOf(p) { return p.id; }
  teamFor(m) { return m.id; }
  /** A turned player who is put down is out, like any death in Versus. */
  turnedDown(p, sourceId) { this._eliminate(p, sourceId); }

  spawnPoint(index, playerId) {
    const zone = playerId ? this.zones.get(playerId) : this.room.map.spawnZones[index];
    return { x: zone.x + 72, y: zone.y };
  }

  canManage(p, b) { return b.team === p.id; }

  /** Nobody may build inside another player's protected spawn zone. */
  modeRestriction(p, x0, y0, x1, y1) {
    for (const [owner, zone] of this.zones) {
      if (owner !== p.id && this._rectNearCircle(x0, y0, x1, y1, zone, zone.radius)) return 'protected_spawn_zone';
    }
    return null;
  }

  onPlayerHealthZero(p, sourceId) {
    this._eliminate(p, sourceId);
  }

  onCoreDestroyed(core, source) {
    const p = this.room.players.get(core.team);
    if (p && p.state !== PSTATE.ELIMINATED) this._eliminate(p, source?.id ?? null);
  }

  onPlayerRemoved(p) {
    if (p.state !== PSTATE.ELIMINATED) this._eliminate(p, null);
  }

  _eliminate(p, killerId) {
    const room = this.room;
    if (p.state === PSTATE.ELIMINATED) return;
    p.state = PSTATE.ELIMINATED;
    p.deaths++;
    p.fire = false;
    p.queue.length = 0;
    p.dirty = true;
    const killer = killerId ? room.players.get(killerId) : null;
    if (killer && killer !== p) { killer.kills++; room.prize(killer, p, XP.knockout.competitive * Math.min(1, room.time / XP.full.competitive)); }
    this.placement.push(p.id); // earlier elimination = worse placement
    room.fx('die', p.x, p.y, { p: p.id });
    room.event({ k: 'elim', id: p.id, by: killerId ?? null });
    // their base collapses and their zombies vanish
    room.buildings.removeTeam(p.id);
    room.removeTeamZombies(p.id);
    room.waves.delete(p.id);
    room.zsys.dropTeamFields(p.id);
    this._checkEnd();
  }

  _checkEnd() {
    const room = this.room;
    const alive = [...room.players.values()].filter((p) => p.state !== PSTATE.ELIMINATED);
    if (room.over) return;
    if (alive.length <= 1) { room.finish({ reason: 'last_standing', winnerId: alive[0]?.id ?? null }); return; }
    // only bots are left: no need to watch them fight it out, the one doing best takes it
    if (alive.every((p) => p.bot) && [...room.players.values(), ...room.departed].some((p) => !p.bot)) {
      const best = [...alive].sort((a, b) => b.kills - a.kills || b.level - a.level)[0];
      room.finish({ reason: 'last_standing', winnerId: best.id });
    }
  }

  update() {}
}
export { RULES };
