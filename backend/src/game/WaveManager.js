import {
  RULES, EVEN_RELIEF, waveSpec, ZOMBIES, WAVE_ORDER as ORDER, compassName, compassIndex, raidSize, bossHpScale, waveXp,
} from '@zd/shared';

const EDGE = 70; // hordes and raiders walk in from just inside the edge of the middle (all there is of a small map)
const STRAGGLERS = 3; // this many zombies left or fewer...
const STRAGGLER_AFTER = 12; // ...for this many seconds: they are revealed and hunt the players
// Nobody has met the last zombies of a wave for this long: they turn up right next to somebody (and again every so
// often), and if even that leads nowhere they collapse. A wave always ends.
const QUIET = { near: 40, again: 20, end: 90, boss: 240 };

/**
 * Wave progression for one team (the whole group in co-op, one per player in competitive).
 * Phases: prep (build/repair/gather) -> active (spawning, then clearing) -> prep ...
 * Difficulty comes from `waveSpec` (a formula), never from per-wave tables. On top of that:
 *   - hordes (every second wave from wave 7) all come from one compass direction,
 *   - raids (a random chance from wave 6) add a band of armed humans from another direction,
 *   - now and then a stranded survivor appears somewhere on the map.
 * Where the next horde and raiders will come from is decided when the build phase starts and shown
 * to the team (`info().hd / .rd`), so building is about reading the threat, not guessing.
 */
export class WaveManager {
  constructor(room, team) {
    this.room = room;
    this.team = team;
    this.wave = Math.max(0, (room.stage ?? 1) - 1); // last started wave (a later stage skips the ones before)
    this.done = 0; // waves cleared in this match
    this.phase = 'prep';
    this.timer = this.wave ? room.cfg.latePrepSeconds : room.cfg.firstPrepSeconds;
    this.queue = []; // [{t: type, at: {x,y}|null}] — popped from the end
    this.spawnCd = 0;
    this.spec = null;
    this.raid = 0;
    this.stragT = 0; // how long only a few zombies have been left
    this.quiet = { t: 0, hp: 0 }; // how long nobody has fought with what is left of the wave
    this.plan = null; // the next wave's horde / raid directions, once decided
    this.early = new Set(); // who has tapped "Start now" in this build phase
  }

  /** The people who decide about starting early. Bots don't mind, and who lost the connection holds nobody up. */
  _voters() { return [...this.room.players.values()].filter((p) => p.team === this.team && !p.bot && p.connected && p.state !== 3); }

  /** "Start now" (or, tapped again, not yet). */
  vote(p, on) {
    if (this.phase !== 'prep' || this.room.tutorial) return { ok: false, error: 'wave_running' };
    if (on) this.early.add(p.id); else this.early.delete(p.id);
    return { ok: true };
  }

  /** Once all agree, only a short countdown is left of the break. */
  _early() {
    const all = this._voters(), soon = this.room.cfg.earlySeconds;
    if (this.timer > soon && all.length && all.every((p) => this.early.has(p.id))) this.timer = soon;
  }

  /** Decide (once per build phase) where the next wave's horde and raiders come from. */
  _planNext() {
    const n = this.wave + 1;
    if (this.plan?.wave === n) return this.plan;
    const room = this.room, spec = this.specOf(n);
    const plan = { wave: n, horde: null, raid: null, hd: null, rd: null };
    if (spec.horde) {
      plan.horde = room.rng() * Math.PI * 2;
      const at = this.edgePoint(plan.horde);
      plan.hd = [Math.round(at.x), Math.round(at.y), compassIndex(plan.horde)];
    }
    if (n >= room.cfg.raidFirstWave && !spec.boss && room.rng() < room.cfg.raidChance) {
      plan.raid = room.rng() * Math.PI * 2;
      const at = this.edgePoint(plan.raid);
      plan.rd = [Math.round(at.x), Math.round(at.y), compassIndex(plan.raid), raidSize(n)];
    }
    this.plan = plan;
    return plan;
  }

  /** What wave `n` is made of: by its number, the team's size, this week's event and the world we are in. */
  specOf(n) { return waveSpec(n, this.playerCount(), this.room.special?.bossEvery, this.room.native, this.room.ease, this.room.even ? EVEN_RELIEF : 0); }

  /** What the build phase shows of the next wave. That is asked for all the time, for everybody, and hardly ever changes. */
  _ahead() {
    const n = this.wave + 1, players = this.playerCount();
    if (this.ahead?.n !== n || this.ahead.players !== players) {
      const spec = this.specOf(n);
      this.ahead = { n, players, c: ORDER.map((t) => spec.counts[t]), boss: !!spec.boss, horde: !!spec.horde };
    }
    return this.ahead;
  }

  playerCount() {
    let n = 0;
    for (const p of this.room.players.values()) if (p.team === this.team && p.state !== 3) n++;
    return Math.max(1, n);
  }

  update(dt) {
    const room = this.room;
    if (this.phase === 'prep') {
      if (this.early.size) this._early();
      this.timer -= dt;
      if (room.tick_n % 20 === 0) this._mendCore(20 * dt);
      if (this.timer <= 0) this.start();
      return;
    }
    this.spawnCd -= dt;
    while (this.queue.length && this.spawnCd <= 0) {
      if (room.zombies.size >= room.cfg.maxZombies) break; // active-zombie cap: the rest wait in the queue
      const next = this.queue.pop();
      this.spawnOne(next);
      // groups (hordes / raiders) arrive in a quick stream; the rest trickle in
      this.spawnCd += next.at ? 0.12 : Math.max(0.18, 1.3 - 0.035 * this.wave);
    }
    const alive = room.teamCount.get(this.team) ?? 0;
    if (!this.queue.length && alive === 0) { this.end(); return; }
    if (!this.queue.length && room.tick_n % 20 === 0) this._watchQuiet();
    // The last few zombies: after a short while they hunt the players from anywhere and are shown
    // on everyone's map, so a wave never hangs on one zombie nobody can find.
    if (!this.queue.length && alive <= STRAGGLERS) {
      const was = this.stragT;
      this.stragT += dt;
      if (this.stragT >= STRAGGLER_AFTER) {
        for (const z of room.zombies.values()) if (z.team === this.team) z.hunt = true;
        if (was < STRAGGLER_AFTER) room.event({ k: 'strag', team: this.team, n: alive });
      }
    } else this.stragT = 0;
  }

  /** Once a second: is anybody still fighting with the last zombies? (See QUIET.) */
  _watchQuiet() {
    const room = this.room, q = this.quiet;
    let hp = 0, busy = false, boss = false;
    for (const z of room.zombies.values()) {
      if (z.team !== this.team) continue;
      hp += z.hp;
      busy ||= room.time - z.busyAt < 1.5;
      boss ||= z.type === 'boss';
    }
    if (busy || hp !== q.hp) { q.hp = hp; q.t = 0; return; }
    if (++q.t >= (boss ? QUIET.boss : QUIET.end)) { room.removeTeamZombies(this.team); return; }
    if (q.t < QUIET.near || (q.t - QUIET.near) % QUIET.again) return;
    for (const z of room.zombies.values()) if (z.team === this.team) { z.hunt = true; room.zsys.unstick(z, true); }
  }

  /** Between two waves the crystal recovers by itself. */
  _mendCore(seconds) {
    const B = this.room.buildings, core = B.coreOf(this.team), mend = this.room.ease.mend;
    if (!mend || !core || core.hp >= core.maxHp) return;
    core.hp = Math.min(core.maxHp, core.hp + core.maxHp * mend * seconds);
    B._emitUpdate(core);
  }

  /** Positions of the last zombies once they are revealed (for the HUD), else null. */
  stragglers() {
    if (this.phase !== 'active' || this.stragT < STRAGGLER_AFTER) return null;
    const out = [];
    for (const z of this.room.zombies.values()) if (z.team === this.team) out.push([Math.round(z.x), Math.round(z.y)]);
    return out;
  }

  /** A point just inside the edge of the middle (`mid` of the map) in direction `angle` from the team's base. */
  edgePoint(angle) {
    const { mid, baseZone } = this.room.map, core = this.room.buildings.coreOf(this.team) ?? baseZone;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    let t = Infinity;
    if (dx > 1e-6) t = Math.min(t, (mid.x1 - EDGE - core.x) / dx);
    if (dx < -1e-6) t = Math.min(t, (mid.x0 + EDGE - core.x) / dx);
    if (dy > 1e-6) t = Math.min(t, (mid.y1 - EDGE - core.y) / dy);
    if (dy < -1e-6) t = Math.min(t, (mid.y0 + EDGE - core.y) / dy);
    return { x: core.x + dx * t, y: core.y + dy * t };
  }

  start() {
    const room = this.room;
    const plan = this._planNext(); // decided when the build phase began (or now, if nobody looked)
    this.plan = null;
    this.wave++;
    this.phase = 'active';
    this.early.clear();
    this.stragT = 0;
    this.quiet = { t: 0, hp: 0 };
    this.spec = this.specOf(this.wave);
    const list = [];
    const horde = this.spec.horde ?? {};
    for (const t of ORDER) for (let i = 0; i < this.spec.counts[t] - (horde[t] ?? 0); i++) list.push({ t, at: null });
    // shuffle (seeded by the room rng so matches stay reproducible in tests)
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(room.rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const ev = { k: 'wave', team: this.team, n: this.wave, boss: !!this.spec.boss };

    // Horde: arrives in the middle of the wave, all from one direction.
    if (this.spec.horde) {
      const a = plan.horde ?? room.rng() * Math.PI * 2;
      const at = this.edgePoint(a);
      const group = [];
      for (const [t, n] of Object.entries(horde)) for (let i = 0; i < n; i++) group.push({ t, at });
      list.splice(Math.floor(list.length / 2), 0, ...group);
      ev.horde = { n: group.length, dir: compassName(a), x: Math.round(at.x), y: Math.round(at.y) };
    }
    // Raid: armed humans from another direction, first thing in the wave.
    this.raid = 0;
    if (plan.raid !== null && !this.spec.boss) {
      const a = plan.raid;
      const at = this.edgePoint(a);
      this.raid = raidSize(this.wave);
      for (let i = 0; i < this.raid; i++) list.push({ t: 'raider', at });
      this.spec.counts.raider += this.raid;
      this.spec.total += this.raid;
      ev.raid = { n: this.raid, dir: compassName(a), x: Math.round(at.x), y: Math.round(at.y) };
    }
    this.queue = list;
    this.spawnCd = 0;
    room.event(ev);
    if (this.spec.boss) room.fx('boss', 0, 0, { team: this.team, v: this.spec.boss.variant });
    if (this.team === 'coop' || room.waves.size <= 1 || this.team === [...room.waves.keys()][0]) {
      if (room.rng() < room.cfg.survivorChance) room.survivors.spawnStranded(this.team, this.wave, this.spec);
    }
  }

  spawnOne({ t: type, at }) {
    const room = this.room;
    let x, y;
    if (at) {
      for (let i = 0; i < 8; i++) { // (not into a wood or a house that stands there)
        const a = room.rng() * Math.PI * 2, r = room.rng() * 70 + i * 14;
        x = at.x + Math.cos(a) * r; y = at.y + Math.sin(a) * r;
        if (!room.zsys.pockets.inside(x, y)) break;
      }
    } else {
      const nests = room.map.nests;
      const nest = nests[Math.floor(room.rng() * nests.length)];
      const a = room.rng() * Math.PI * 2, r = 40 + room.rng() * 40;
      x = nest.x + Math.cos(a) * r; y = nest.y + Math.sin(a) * r;
    }
    const boss = type === 'boss';
    room.zsys.spawn(type, this.team, x, y, {
      hpMult: this.spec.hpMult * (boss ? bossHpScale(this.playerCount()) * (this.spec.boss?.hp ?? 1) : 1), dmgMult: this.spec.dmgMult * (boss ? this.spec.boss?.dmg ?? 1 : 1), variant: this.spec.boss?.variant ?? 0,
    });
  }

  end() {
    const room = this.room;
    this.phase = 'prep';
    this.timer = room.cfg.prepSeconds;
    this.spec = null;
    const [base, per] = room.cfg.waveClearGold;
    for (const p of room.players.values()) {
      if (p.team !== this.team || p.state === 3) continue;
      room.resources.give(p, 'gold', Math.floor(base + per * this.wave));
      room.addXp(p, waveXp(this.wave, room.mode));
    }
    room.maxWave = Math.max(room.maxWave, this.wave);
    room.cleared = Math.max(room.cleared ?? 0, this.wave);
    room.event({ k: 'clear', team: this.team, n: this.wave });
    room.heli.waveCleared(++this.done);
    room.bots?.cheer(this.team);
    room.rules.onWaveCleared?.(this.team, this.wave);
  }

  /** Public info shown in the HUD (of `me`). ph: 0 prep, 1 active */
  info(me = null) {
    const next = this.phase === 'prep' ? this._ahead() : null;
    const left = this.queue.length + (this.room.teamCount.get(this.team) ?? 0);
    const out = {
      n: next ? next.n : this.wave,
      ph: next ? 0 : 1,
      t: Math.max(0, Math.ceil(this.timer)),
      left,
      total: this.spec?.total ?? 0,
      c: next ? next.c : ORDER.map((t) => this.spec?.counts[t] ?? 0),
      boss: next ? next.boss : !!this.spec?.boss,
      horde: next ? next.horde : !!this.spec?.horde,
      s: this.stragglers(),
    };
    if (next) { // intel for the build phase: where the next horde / raiders will come from
      const plan = this._planNext();
      if (plan.hd) out.hd = plan.hd;
      if (plan.rd) out.rd = plan.rd;
      if (me && !this.room.tutorial && this.timer > this.room.cfg.earlySeconds) { // "Start now": how many have tapped it, of how many, and have you
        const all = this._voters();
        out.go = [all.filter((p) => this.early.has(p.id)).length, all.length, this.early.has(me.id) ? 1 : 0];
      }
    }
    return out;
  }
}
export { ZOMBIES, RULES };
