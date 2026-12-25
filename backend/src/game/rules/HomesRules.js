import { TILE_SIZE } from '@zd/shared';
import { CoopRules } from './CoopRules.js';
import { PSTATE } from '../Player.js';
import { WaveManager } from '../WaveManager.js';

/**
 * Home Defense (PvE): every player has their own little walled house with a crystal (core) and their
 * own waves, but nobody fights each other: you can run over and help a friend, revive them and shoot
 * their zombies. A crystal that falls is gone for good; that player keeps fighting from a friend's
 * house. The run ends when every crystal is gone or everybody is dead at the same time. The helicopter comes once one of
 * them has cleared enough waves.
 */
export class HomesRules extends CoopRules {
  teamFor(m) { return m.id; }
  teamOf(p) { return p.team; }

  setup() {
    const room = this.room;
    this.zones = new Map();
    let i = 0;
    for (const p of room.players.values()) {
      const zone = room.map.spawnZones[i++ % room.map.spawnZones.length];
      this.zones.set(p.id, zone);
      const core = room.buildings.addCore(p.id, zone.x, zone.y);
      this._starterHouse(p, core);
      room.waves.set(p.id, new WaveManager(room, p.id));
    }
  }

  /** A ring of wooden walls round the crystal with a door at the front: a house to start from. */
  _starterHouse(p, core) {
    const B = this.room.buildings, T = TILE_SIZE;
    const x0 = core.tx - 3, y0 = core.ty - 3, x1 = core.tx + 4, y1 = core.ty + 4;
    const free = (tx, ty) => !B.occupied(tx, ty) && !this.room.solid.circleBlocked((tx + 0.5) * T, (ty + 0.5) * T, 15);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (tx !== x0 && tx !== x1 && ty !== y0 && ty !== y1) continue;
        if (ty === y1 && (tx === core.tx || tx === core.tx + 1)) continue; // the doorway
        if (free(tx, ty)) B._create('wood_wall', p.id, p.id, tx, ty, 0, 1, 1, (tx + 0.5) * T, (ty + 0.5) * T);
      }
    }
    if (free(core.tx, y1) && free(core.tx + 1, y1)) B._create('wood_gate', p.id, p.id, core.tx, y1, 0, 2, 1, (core.tx + 1) * T, (y1 + 0.5) * T);
  }

  spawnPoint(index, playerId) {
    const room = this.room;
    const own = playerId ? room.buildings.coreOf(playerId) : null;
    const core = own ?? this._anyCore(playerId);
    if (!core) return { x: room.map.baseZone.x, y: room.map.baseZone.y };
    return { x: core.x + 64, y: core.y };
  }

  _anyCore(playerId) {
    const room = this.room;
    const me = room.players.get(playerId);
    let best = null, bd = Infinity;
    for (const c of room.buildings.core?.values() ?? []) {
      const d = me ? Math.hypot(c.x - me.x, c.y - me.y) : 0;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  canManage(p, b) { return b.team === p.team; }

  onCoreDestroyed(core) {
    const room = this.room;
    room.removeTeamZombies(core.team);
    room.waves.delete(core.team);
    room.zsys.dropTeamFields(core.team);
    room.buildings.removeTeam(core.team);
    if (!room.players.get(core.team)?.rescued) room.event({ k: 'home_lost', id: core.team });
    if (!room.buildings.core?.size) room.finish({ reason: 'core_destroyed', winnerId: null });
  }

  _respawn(p) {
    const room = this.room;
    const sp = this.spawnPoint(0, p.id);
    p.x = sp.x; p.y = sp.y;
    this.restore(p, room.cfg.respawnHpFraction);
    p.invuln = room.cfg.invulnAfterRespawnSeconds;
    room.poolOf(p)?.take('gold', room.cfg.respawnGoldPenalty);
    room.fx('respawn', p.x, p.y, { p: p.id });
  }

  /** Their house is given up, unless it has the last crystal and others need it to go on. */
  onRescued(p) {
    const { buildings, players } = this.room, core = buildings.coreOf(p.id);
    if (!core || (buildings.core.size === 1 && [...players.values()].some((q) => q.state !== PSTATE.ELIMINATED))) return;
    buildings.remove(core, 'collapse');
  }

  onPlayerRemoved(p) {
    const room = this.room;
    if (p.state === PSTATE.ELIMINATED) return;
    // a player who leaves takes their house with them (their zombies too)
    if (room.buildings.coreOf(p.id)) {
      room.removeTeamZombies(p.id);
      room.waves.delete(p.id);
      room.buildings.removeTeam(p.id);
    }
  }
}
