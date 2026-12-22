import { AMMO, WEAPONS } from '@zd/shared';
import { dist } from './Brain.js';
import { SurvivalBrain } from './SurvivalBrain.js';

/** Zombie Brawl: search houses for guns, hunt zombies and people for points, back off when hurt. */
export class BrawlBrain extends SurvivalBrain {
  constructor(sys, p, skill, index, rng) {
    super(sys, p, skill, index, rng);
    this.bold = 0.35 + rng() * 0.5; // some look for trouble, some for loot
    this.roamAt = 0;
  }

  heard() { return false; } // everybody for themselves

  decide(now) {
    const p = this.p, f = this.foe;
    this.work = null; this.tool = null; this.mode = 'job'; this.face = null; this.tether = null;
    if (p.zombie) return this._hunt();
    const weak = p.health < p.maxHealth * 0.35;
    if (f && (f.kind === 'z' ? f.d < 380 : f.d < (weak ? 170 : 420))) { this.mode = 'fight'; this.job = null; return undefined; }
    const armed = p.owned.some((id) => WEAPONS[id].cost && WEAPONS[id].type === 'ranged' && this.ammoFor(id) > 0);
    const dry = p.reserve.pistol < AMMO.pistol.pack;
    if ((weak || !armed || dry || this.rng() > this.bold || this.job?.type === 'loot') && this._loot(now, p, 1100)) return undefined;
    if (now >= this.roamAt || this.there || this.failed) { // go where the others are, more or less
      this.roamAt = now + 9 + this.rng() * 6;
      let best = null, bd = Infinity;
      for (const q of this.room.players.values()) { if (q === p || !q.alive || q.zombie) continue; const d = dist(q, p) * (0.7 + this.rng() * 0.6); if (d < bd) { bd = d; best = q; } }
      const spot = best && this.rng() < this.bold ? best : this._wild();
      this.goTo(spot.x + (this.rng() - 0.5) * 260, spot.y + (this.rng() - 0.5) * 260, 60, `roam${Math.floor(now)}`);
    }
    return undefined;
  }

  _wild() {
    const zones = this.room.map.houses ?? [];
    const near = zones.filter((h) => { const d = dist(h, this.p); return d > 200 && d < 1500; });
    return near.length ? near[Math.floor(this.rng() * near.length)] : this.room.map.baseZone;
  }
}
