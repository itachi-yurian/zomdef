import { gunAt, ZOMBIES, ZOMBIE_BY_ID, PLAYER, TICK_DT, ATTACKS_PER_TICK, moveOf, playerMods, readSkillNumbers } from '@zd/shared';
import { LIFT, muzzleAt } from '../core/art/looks.js';

// Projectiles the client draws itself for its own shots (the server's copies are hidden).
// Grenades and rockets are not: where they blow up is the server's call, so they are drawn from snapshots.
const KIND_ID = { bullet: 0, flame: 1, bolt: 3 };
const SHOT_MEMORY = 0.7; // seconds a predicted shot waits for the server's matching one

/**
 * Your own attacks, shown the moment you press fire instead of a round trip later.
 * Mirrors the server's fire timing (cooldown, magazine, reload) closely enough that what you see
 * almost always matches what the server does; the server still decides every hit and every bit
 * of damage. When the two disagree the server's version is shown (`serverAttack`).
 */
export class LocalCombat {
  constructor(game) {
    this.game = game;
    this.cd = 0; // attack cooldown, counted down per input step like the server's
    this.due = []; // shots of this step that are to be seen a little later, so a fast gun has an even rhythm
    this.mag = new Map(); // weapon -> rounds we think are loaded
    this.srvMag = new Map(); // weapon -> what the server last said
    this.shots = []; // times of predicted shots not yet matched by the server's 'shot'
    this.swings = []; // same for melee swings
    this.tracers = []; // our bullets in flight
    this.block = 0; // no predicting until this time (weapon switch / reload asked, answer on its way)
    this.wantWeapon = null;
    this.reloading = false;
    this._n = 0;
    this._emptyAt = -9;
    this._lastShot = -9;
  }

  /** Called with every private state update from the server (match:you). */
  sync(you) {
    const g = this.game;
    for (const [id, n] of Object.entries(you.mags ?? {})) {
      const before = this.srvMag.get(id), mine = this.mag.get(id);
      this.srvMag.set(id, n);
      // the server's count lags ours while we fire: only follow it when it went up (reloaded) or is below ours
      if (mine === undefined || before === undefined || n > before || n < mine) this.mag.set(id, n);
      if (before !== undefined && n > before && id === you.cur) g.audio.play('reloaded');
    }
    const rl = you.rd > 0;
    if (rl && !this.reloading) g.audio.play('reload');
    this.reloading = rl;
    if (this.wantWeapon && you.cur === this.wantWeapon) { this.wantWeapon = null; this.block = 0; this.cd = Math.max(this.cd, 0.2); }
  }

  switching(id) { this.wantWeapon = id; this.block = this.game.time + 0.6; }
  reloadAsked() { this.block = Math.max(this.block, this.game.time + 0.5); }

  /** What your class and your skill tree make of you: {skills, mods, move}, see shared/skills. */
  get own() {
    const you = this.game.you;
    if (you !== this._ownOf || !this._own) {
      const cls = you?.cls?.id ?? null, key = `${cls} ${Object.values(you?.sk ?? {})}`;
      if (key !== this._ownKey) {
        const skills = readSkillNumbers(you?.sk);
        this._own = { skills, mods: playerMods(skills, cls), move: moveOf(cls, skills) };
      }
      this._ownOf = you;
      this._ownKey = key;
    }
    return this._own;
  }
  get mods() { return this.own.mods; }

  /** A weapon the way it is in your hands, with its stars. */
  gun(id) { return gunAt(id, this.game.you?.stars?.[id]); }

  /** Seconds between two attacks with `w`: a Soldier in a rage is twice as fast. */
  _pace(w) { return w.interval * this.mods.interval * (this.game.moveOn > 0 && this.game.you?.cls?.id === 'soldier' ? this.own.move.interval : 1); }

  /**
   * One input step (20 per second, like the server's ticks). `fire`: the fire button is held this step.
   * `x, y`: where the local player is drawn; `aim`: the angle sent with this step's command.
   */
  step(fire, x, y, aim) {
    if (this.wantWeapon && this.game.time >= this.block) this.wantWeapon = null; // the switch was refused
    for (let n = 0; n < ATTACKS_PER_TICK && this.cd < TICK_DT - 1e-6; n++) if (!this._attack(fire, x, y, aim)) break; // (as on the server)
    this.cd = Math.max(0, this.cd - TICK_DT);
  }

  _attack(fire, x, y, aim) {
    const g = this.game, you = g.you;
    if (!fire || !you || you.st !== 0) return false;
    if (you.veh?.ride || g.time < this.block || this.wantWeapon || this.reloading) return false; // drivers can't attack
    const id = you.cur, w = this.gun(id);
    if (!w) return false;
    // between bursts (a pause longer than the gun's rhythm, and long enough for the server to have
    // reported our last shot) its count is the truth: a shot it never fired, a pickup, a refill
    const quiet = Math.max(this._pace(w) + 0.25, ((g.socket?.rtt ?? 0) / 1000) * 1.5 + 0.1);
    if (g.time - this._lastShot > quiet && this.srvMag.has(id)) this.mag.set(id, this.srvMag.get(id));
    if (w.type === 'melee') {
      this.cd += this._pace(w);
      this.swings.push(g.time);
      g.localSwing(aim);
      return true;
    }
    const mag = this.mag.get(id) ?? 0;
    if (mag <= 0) {
      if ((you.reserve?.[w.ammo] ?? 0) <= 0 && g.time - this._emptyAt > 0.4) { this._emptyAt = g.time; g.noAmmo(); }
      return false;
    }
    const late = this.cd;
    this.mag.set(id, mag - 1);
    this.cd += this._pace(w);
    this.shots.push(g.time);
    this._lastShot = g.time;
    if (late < 0.004) this.launch(id, x, y, aim, true); else this.due.push({ at: g.time + late, id, x, y, aim });
    return true;
  }

  /** The shots whose moment has come, from where you are now. */
  _launchDue() {
    while (this.due.length && this.due[0].at <= this.game.time) {
      const s = this.due.shift(), me = this.game.entities?.get(this.game.me) ?? s;
      this.launch(s.id, me.x, me.y, s.aim, true);
    }
  }

  /** Fire `id` from (x, y): the local copies of its bullets plus the flash, sound and kick. */
  launch(id, x, y, aim, spread) {
    const w = this.gun(id), kind = w.proj ?? 'bullet', kid = KIND_ID[kind];
    if (kid !== undefined) {
      const m = muzzleAt(id, aim), d = Math.hypot(m.x, m.y + LIFT); // it shows from the tip of the barrel on
      for (let i = 0; i < w.pellets; i++) {
        const a = aim + (spread ? (Math.random() - 0.5) * 2 * w.spread : 0);
        this._tracer(kid, id, x + Math.cos(aim) * 16, y + Math.sin(aim) * 16, a, w, x + Math.cos(aim) * d, y + Math.sin(aim) * d);
      }
    }
    this.game.localShot(id, aim);
  }

  _tracer(kid, wid, x, y, a, w, x0, y0) {
    if (this.tracers.length > 90) this.tracers.shift();
    const pierce = w.pierce === true ? Infinity : (w.pierce | 0) + this.mods.pierce;
    this.tracers.push({
      id: `L${this._n++}`, x, y, x0, y0, aim: a, vx: Math.cos(a), vy: Math.sin(a), speed: w.speed, left: w.range,
      w: wid, stars: this.game.you?.stars?.[wid] ?? 0, row: [this._n, kid], t0: this.game.time, pierce, hits: null, dead: false, fade: 0,
    });
  }

  /**
   * The server announced one of our own attacks. Returns true if we already showed it
   * (a predicted shot is waiting for it), false if the caller should show it now.
   */
  serverAttack(melee) {
    const list = melee ? this.swings : this.shots, now = this.game.time;
    while (list.length && now - list[0] > SHOT_MEMORY) list.shift();
    if (!list.length) return false;
    list.shift();
    return true;
  }

  /** Move our bullets; they stop on the first zombie / wall / enemy the player can see them hit. */
  update(dt) {
    const g = this.game, list = this.tracers;
    if (this.due.length) this._launchDue();
    if (!list.length) return;
    const zs = g.zombies, cw = g.cw;
    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i];
      if (t.dead) { // linger a moment (flames fade out, bullet streaks shrink into the hit)
        t.fade += dt;
        if (t.fade > 0.06) list.splice(i, 1);
        continue;
      }
      const step = Math.min(t.left, t.speed * dt), n = Math.max(1, Math.ceil(step / 8)), sx = t.vx * (step / n), sy = t.vy * (step / n);
      for (let s = 0; s < n && !t.dead; s++) {
        t.x += sx; t.y += sy;
        if (cw.shotBlocked(t.x, t.y)) { t.dead = true; g.tracerHit(t, null); break; }
        if (t.row[1] === 1 && t.hits && t.hits.size > 6) continue; // flames: enough sparks
        for (const z of zs.values()) {
          if (z.dead || (t.hits && t.hits.has(z))) continue;
          const r = (ZOMBIES[ZOMBIE_BY_ID[z.row[1]]]?.radius ?? 12) + 3;
          const dx = z.x - t.x, dy = z.y - t.y;
          if (dx * dx + dy * dy >= r * r) continue;
          (t.hits ??= new Set()).add(z);
          g.tracerHit(t, z);
          if (t.pierce > 0) t.pierce--; else { t.dead = true; break; }
        }
        if (t.dead) break;
        for (const p of g.drawPlayers) { // enemies in PvP
          if (!g._hostile(p) || (t.hits && t.hits.has(p))) continue;
          const dx = p.x - t.x, dy = p.y - t.y, r = PLAYER.radius + 3;
          if (dx * dx + dy * dy >= r * r) continue;
          (t.hits ??= new Set()).add(p);
          g.tracerHit(t, p);
          if (t.pierce > 0) t.pierce--; else { t.dead = true; break; }
        }
      }
      t.left -= step;
      if (t.left <= 0.01) t.dead = true;
    }
  }
}
