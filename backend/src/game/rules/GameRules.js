import { RULES, inLava } from '@zd/shared';
import { PSTATE } from '../Player.js';

/**
 * Mode-specific rules. Co-op and Competitive are separate classes implementing this
 * interface, so GameRoom contains no `if (mode === ...)` branches.
 */
export class GameRules {
  constructor(room) { this.room = room; }
  get pvp() { return false; }

  /** Called once after the room created players. Create teams, pools, cores and wave managers. */
  setup() { throw new Error('not implemented'); }
  spawnPoint() { throw new Error('not implemented'); }
  teamOf(p) { return p.team; }
  /** Team for a new player (called before setup): one shared team by default. */
  teamFor() { return 'coop'; }
  canManage() { return false; }
  onPlayerHealthZero() {}
  onCoreDestroyed() {}
  onPlayerRemoved() {}
  /** Is there still anybody in it? (Where all of them can be out at the same time.) */
  checkAllDown() {}
  update() {}

  /** Shared restrictions (nests) + whatever the mode adds. */
  restricted(player, x0, y0, x1, y1) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (const n of this.room.map.nests) if (Math.hypot(cx - n.x, cy - n.y) < RULES.nestNoBuildRadius) return 'near_zombie_nest';
    if (inLava(this.room.map, x0, y0, x1, y1)) return 'in_lava';
    const heli = this.room.heli.place;
    if (heli && this._rectNearCircle(x0, y0, x1, y1, heli, heli.clear)) return 'landing_place';
    return this.modeRestriction(player, x0, y0, x1, y1);
  }
  modeRestriction() { return null; }

  _rectNearCircle(x0, y0, x1, y1, c, r) {
    const nx = Math.max(x0, Math.min(c.x, x1)), ny = Math.max(y0, Math.min(c.y, y1));
    return (c.x - nx) ** 2 + (c.y - ny) ** 2 < r * r;
  }

  /** Player respawn / revive helpers shared by both modes. */
  restore(p, frac) {
    p.state = PSTATE.ALIVE;
    p.health = Math.max(1, p.maxHealth * frac);
    p.downedLeft = 0;
    p.respawnLeft = 0;
    p.dirty = true;
  }
}
