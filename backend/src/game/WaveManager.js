import { RULES, waveSpec, ZOMBIES, WAVE_ORDER as ORDER } from '@zd/shared';

/**
 * Wave progression for one team (the whole group in co-op, one per player in competitive).
 * Phases: prep (build/repair/gather) -> active (spawning, then clearing) -> prep ...
 * Difficulty comes from `waveSpec` (a formula), never from per-wave tables.
 */
export class WaveManager {
  constructor(room, team) {
    this.room = room;
    this.team = team;
    this.wave = 0; // last started wave
    this.phase = 'prep';
    this.timer = room.cfg.firstPrepSeconds;
    this.queue = [];
    this.spawnCd = 0;
    this.spec = null;
  }

  playerCount() {
    let n = 0;
    for (const p of this.room.players.values()) if (p.team === this.team) n++;
    return Math.max(1, n);
  }

  update(dt) {
    const room = this.room;
    if (this.phase === 'prep') {
      this.timer -= dt;
      if (this.timer <= 0) this.start();
      return;
    }
    this.spawnCd -= dt;
    while (this.queue.length && this.spawnCd <= 0) {
      if (room.zombies.size >= room.cfg.maxZombies) break; // active-zombie cap: the rest wait in the queue
      this.spawnOne(this.queue.pop());
      this.spawnCd += Math.max(0.2, 1.4 - 0.03 * this.wave);
    }
    if (!this.queue.length && (room.teamCount.get(this.team) ?? 0) === 0) this.end();
  }

  start() {
    this.wave++;
    this.phase = 'active';
    this.spec = waveSpec(this.wave, this.playerCount());
    const list = [];
    for (const t of ORDER) for (let i = 0; i < this.spec.counts[t]; i++) list.push(t);
    // shuffle (seeded by the room rng so matches stay reproducible in tests), bosses last => popped first? keep them mid-wave
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(this.room.rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    this.queue = list;
    this.spawnCd = 0;
    this.room.event({ k: 'wave', team: this.team, n: this.wave, boss: !!this.spec.boss });
    if (this.spec.boss) this.room.fx('boss', 0, 0, { team: this.team });
  }

  spawnOne(type) {
    const room = this.room;
    const nests = room.map.nests;
    const nest = nests[Math.floor(room.rng() * nests.length)];
    const a = room.rng() * Math.PI * 2, r = 40 + room.rng() * 40;
    room.zsys.spawn(type, this.team, nest.x + Math.cos(a) * r, nest.y + Math.sin(a) * r, {
      hpMult: this.spec.hpMult, dmgMult: this.spec.dmgMult, variant: this.spec.boss?.variant ?? 0,
    });
  }

  end() {
    const room = this.room;
    this.phase = 'prep';
    this.timer = room.cfg.prepSeconds;
    this.spec = null;
    const [base, per] = room.cfg.waveClearGold;
    const pool = room.pools.get(this.team);
    pool?.add('gold', base + per * this.wave);
    for (const p of room.players.values()) {
      if (p.team !== this.team || p.state === 3) continue;
      room.addXp(p, 10 + this.wave * 2);
      room.offerPerk(p);
    }
    room.maxWave = Math.max(room.maxWave, this.wave);
    room.event({ k: 'clear', team: this.team, n: this.wave });
    room.rules.onWaveCleared?.(this.team, this.wave);
  }

  /** Public info shown in the HUD. ph: 0 prep, 1 active */
  info() {
    const next = waveSpec(this.wave + 1, this.playerCount());
    const left = this.queue.length + (this.room.teamCount.get(this.team) ?? 0);
    return {
      n: this.phase === 'prep' ? this.wave + 1 : this.wave,
      ph: this.phase === 'prep' ? 0 : 1,
      t: Math.max(0, Math.ceil(this.timer)),
      left,
      total: this.spec?.total ?? 0,
      c: this.phase === 'prep' ? ORDER.map((t) => next.counts[t]) : ORDER.map((t) => this.spec?.counts[t] ?? 0),
      boss: this.phase === 'prep' ? !!next.boss : !!this.spec?.boss,
    };
  }
}
export { ZOMBIES };
