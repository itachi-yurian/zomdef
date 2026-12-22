import { TUTORIAL, BUILDINGS, TILE_SIZE } from '@zd/shared';
import { CoopRules } from './CoopRules.js';
import { WaveManager } from '../WaveManager.js';

const WELL_DONE = 1.7; // seconds between two steps
const AFTER_WAVE = 2.8;
const COMES_FROM = 700; // how far from the crystal the practice wave comes in
const TURRET = 'basic_turret';

/** The practice wave: the walkers of wave 1, weaker, one after the other and all from one side. */
class PracticeWave extends WaveManager {
  constructor(room, team, at) {
    super(room, team);
    this.timer = TUTORIAL.waveIn;
    this.at = at;
  }

  start() {
    super.start();
    this.spec.hpMult = 0.8;
    this.spec.dmgMult = 0.4;
  }

  spawnOne(next) { super.spawnOne({ ...next, at: this.at }); }
}

/**
 * The training match: co-op survival for one, cut into steps (see TUTORIAL). Each step says where to go
 * (`mark`) and is checked here; after the last one the match ends. Nobody can lose it, and nothing in it
 * counts for xp, records or challenges.
 */
export class TutorialRules extends CoopRules {
  constructor(room) {
    super(room);
    this.startResources = TUTORIAL.start;
    this.outcome = 'trained';
    this.step = 0;
    this.v = 0; // how far this step is
    this.wait = 0; // > 0: the step is done and the next one starts after this many seconds
    this.mark = null; // {x, y}: where to go
    this.node = null; // the tree or rock to work on
  }

  setup() {
    const { room } = this, zone = room.map.baseZone;
    const core = room.buildings.addCore('coop', zone.x, zone.y);
    core.maxHp *= 20; core.hp = core.maxHp; // the practice zombies can't break it
    // the first walk leads to the nearest tree, the wave comes from the side facing away from it
    const tree = this._nearest('tree', core, 170);
    const a = tree ? Math.atan2(tree.y - core.y, tree.x - core.x) : 0;
    this.node = tree;
    this.mark = tree ? this._beside(tree, a + Math.PI) : { x: core.x + 220, y: core.y };
    const from = a + Math.PI;
    this.from = { x: core.x + Math.cos(from) * COMES_FROM, y: core.y + Math.sin(from) * COMES_FROM };
    this.side = from;
  }

  /** A free spot next to a tree or rock, on its side `a` (or the closest side to that with room to stand). */
  _beside(o, a) {
    for (const d of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
      const x = o.x + Math.cos(a + d) * (o.r + 30), y = o.y + Math.sin(a + d) * (o.r + 30);
      if (!this.room.move.circleBlocked(x, y, 16)) return { x, y };
    }
    return { x: o.x, y: o.y };
  }

  _nearest(kind, from, min = 0) {
    let best = null, bd = Infinity;
    for (const n of this.room.resources.nodes.values()) {
      if (!n.alive || n.kind !== kind) continue;
      const d = Math.hypot(n.o.x - from.x, n.o.y - from.y);
      if (d >= min && d < bd) { bd = d; best = n.o; }
    }
    return best;
  }

  onGather(p, res, n) { if ({ chop: 'wood', mine: 'stone' }[TUTORIAL.steps[this.step]?.id] === res) this.v += n; }

  /** A good place for the turret: between the crystal and where the wave comes from. */
  _turretSpot(p) {
    const core = this.room.buildings.coreOf('coop'), [w, h] = BUILDINGS[TURRET].size;
    for (const r of [112, 144, 176]) for (const d of [0, 0.4, -0.4, 0.8, -0.8]) {
      const x = core.x + Math.cos(this.side + d) * r, y = core.y + Math.sin(this.side + d) * r;
      const spot = { type: TURRET, tx: Math.round(x / TILE_SIZE - w / 2), ty: Math.round(y / TILE_SIZE - h / 2), rot: 0 };
      if (this.room.buildings.check(p, spot).ok) return { x: (spot.tx + w / 2) * TILE_SIZE, y: (spot.ty + h / 2) * TILE_SIZE };
    }
    return null;
  }

  update(dt) {
    super.update(dt);
    const { room } = this, p = room.players.values().next().value;
    if (!p || room.over || this.step >= TUTORIAL.steps.length) return;
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait <= 0) this._next(p);
      return;
    }
    const s = TUTORIAL.steps[this.step];
    if (s.id === 'move') {
      if (Math.hypot(p.x - this.mark.x, p.y - this.mark.y) < 44) this.v = 1;
    } else if (s.id === 'chop' || s.id === 'mine') {
      const kind = s.id === 'chop' ? 'tree' : 'rock';
      if (!this.node || this.node.kind !== kind || !room.resources.nodes.get(this.node.id)?.alive) this.node = this._nearest(kind, p);
      this.mark = this.node;
    } else if (s.id === 'build') {
      const pool = room.poolOf(p), cost = BUILDINGS[TURRET].build;
      for (const [r, n] of Object.entries(cost)) if ((pool.res[r] ?? 0) < n) { pool.res[r] = n; pool.dirty = true; } // spent it on something else: here is more
      if (room.tick_n % 10 === 0 || !this.mark) this.mark = this._turretSpot(p);
      for (const b of room.buildings.list.values()) if (BUILDINGS[b.type].turret) this.v = 1;
    } else if (s.id === 'fight') {
      const wm = room.waves.get('coop');
      if (wm.phase === 'active') this.v = Math.max(this.v, Math.min(s.need - 1, wm.spec.total - wm.queue.length - (room.teamCount.get('coop') ?? 0)));
      if (p.reserve.pistol < 12) { p.reserve.pistol = 36; p.dirty = true; }
    }
    if (this.v >= (s.need ?? 1)) this._done();
  }

  onWaveCleared() { this.v = TUTORIAL.steps[this.step]?.need ?? 1; this._done(); }

  _done() {
    if (this.wait > 0) return;
    this.wait = this.step === TUTORIAL.steps.length - 1 ? AFTER_WAVE : WELL_DONE;
    this.mark = null;
    this.room.event({ k: 'tut', s: this.step });
  }

  _next(p) {
    this.step++;
    this.v = 0;
    const s = TUTORIAL.steps[this.step];
    if (!s) this.room.finish({ reason: 'trained', winnerId: p.id });
    else if (s.id === 'fight') this.room.waves.set('coop', new PracticeWave(this.room, 'coop', this.from));
  }

  /** Nobody fails the training: back on your feet at once. */
  onPlayerHealthZero(p) {
    this.restore(p, 0.7);
    p.invuln = 3;
    this.room.fx('revive', p.x, p.y, { p: p.id });
    this.room.emitTo(p.id, 'match:notice', { k: 'tut_up' });
  }

  onCoreDestroyed() {}

  hud() {
    const s = TUTORIAL.steps[Math.min(this.step, TUTORIAL.steps.length - 1)], out = { k: 'tut', s: this.step, v: Math.floor(this.v), of: s.need ?? 1, ok: this.wait > 0 || this.step >= TUTORIAL.steps.length ? 1 : 0 };
    if (this.mark) { out.x = Math.round(this.mark.x); out.y = Math.round(this.mark.y); }
    return out;
  }
}
