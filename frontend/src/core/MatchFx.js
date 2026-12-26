import { BUILDINGS, MAX_STARS, WEAPONS, ZOMBIES, ZOMBIE_BY_ID, CLASSES, isBigBossWave } from '@zd/shared';
import { BIG, FLASH, LIFT, SEEN_DEPTH, TURRET_BARREL, muzzleAt } from './art/looks.js';
import { BOSS, bossAura, bossDies, bossEnters, bossStep } from './fx/bosses.js';
import { Weather } from './fx/Weather.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const wrap = (a) => a - Math.round(a / TAU) * TAU;

const GOLD = '#ffd34d', GREEN = '#7bd957', RED = '#ff5a5f', VIOLET = '#b27bff', ICE = '#9fe6ff', VOLT = '#7be8ff', WARN = '#ff3b3b';
const FIRE = ['#ffe27a', '#ffb02e', '#ff7a1a'], STARRY = ['#fff6c8', '#ffe27a', '#ffc21f'];
const RES_COLOR = { wood: '#e8b36a', stone: '#dfe6ee', iron: '#ffb067', gold: GOLD };
const RES_CHIPS = { wood: 'wood', stone: 'stone', iron: 'metal', gold: 'stone' };
const RES_SOUND = { wood: 'chop', stone: 'mine', iron: 'mine_metal', gold: 'mine_metal' };
/**
 * What each gun does besides its flash. kick: jolt of the view (world units); shell: what flies out of it [sprite, size,
 * seconds later]; smoke: size of the wisp at the muzzle; zoom: how much the view leans in.
 */
const GUN = {
  pistol: { kick: 3, shell: ['casing', 0.85, 0], smoke: 0.26 }, smg: { kick: 1.6, shell: ['casing', 0.85, 0], smoke: 0.2 },
  assault_rifle: { kick: 2.2, shell: ['casing', 1, 0], smoke: 0.24 }, shotgun: { kick: 7, shell: ['shell', 1.1, 0.34], smoke: 0.5, zoom: 0.01 },
  sniper_rifle: { kick: 9, shell: ['casing', 1.3, 0.46], smoke: 0.46, zoom: 0.014 }, crossbow: { kick: 3 }, flamethrower: { kick: 0.5 },
  rocket_launcher: { kick: 10, zoom: 0.018 }, grenade: { kick: 1.5 }, raider: { kick: 1.6, shell: ['casing', 0.85, 0], smoke: 0.2 },
};
const overName = (p) => p._up ?? 49; // how high the name stands over somebody's feet
const BLADES = { axe: '#9fd8ff', machete: '#9fd8ff', pickaxe: '#cfe6ff', claws: '#b6ff6a' }; // these leave cuts
const COMBO_TIER = ['#ffffff', GOLD, '#ff9a3c', RED, '#c77dff'];
const CALLOUT = { 5: 'RAMPAGE!', 10: 'UNSTOPPABLE!', 15: 'MASSACRE!', 20: 'GODLIKE!', 30: 'LEGENDARY!', 50: 'ZOMBIE BANE!' };
const FIREWORKS = ['#ff5a5f', GOLD, GREEN, '#4fc3ff', '#c77dff', '#ff9a3c'];
const MUD = '#6a6a3a';
const TECH = new Set(['generator', 'repair_station', 'electric_trap', 'frost_tower', 'landmine']);

/**
 * What every moment of a match looks, sounds and feels like. The server sends short messages (`on`), your own
 * attacks are shown the moment you make them (`shot`, `swing`, `bullet`); each becomes effects, a sound, light, marks
 * on the ground and a movement of the camera. `frame` keeps the small things going: trails, sparks on a burning
 * fuse, dust behind a car, the steps of a boss, the weather. Nothing here decides anything about the game.
 */
export class MatchFx {
  constructor(game) {
    this.g = game;
    this.fx = game.effects;
    this.a = game.audio;
    this.r = game.renderer;
    this.style = this.r.style; // the look of this world
    this.fx.soil = this.style.soil ?? 'dust';
    this.fx.nature = `w_nature${this.style.suffix}`;
    this.weather = new Weather(this.style.weather);
    this.queue = []; // things that come a moment later: {t, fn}
    this.rocks = []; // boulders in the air: {x, y, t}
    this.nums = new Map(); // zombie id -> its latest damage number (hits landing together add up)
    this.kills = 0; // your kills in the messages being read right now
    this.mine = []; // where bullets of yours have just hit something solid: {x, y, t}
    this.combo = { n: 0, at: -9, num: null };
    this.met = new Set(); // bosses that have made their entrance
    this.beat = 0; this._beatT = 0; // slow things happen eight times a second
    // how the view moves: shake 0..1, recoil, leaning in; and what lies over it: red edges, a flash, a coloured rim
    this.shake = 0; this.kx = 0; this.ky = 0; this.lean = 0;
    this.dx = 0; this.dy = 0; this.scale = 1;
    this.look = { hurt: 0, hurtA: undefined, flash: 0, flashColor: '#ffffff', rim: 0, rimColor: RED, cold: 0, heat: 0, gas: 0, weather: this.weather };
    this.calm = !!game._calm; // the player prefers less motion
    this._seed = (game.init.seed ?? 0) % 7;
  }

  get rain() { return this.fx.low ? 0 : this.weather.rain; }
  get me() { return this.g.entities.get(this.g.me); }
  get moves() { return !this.calm && this.g.settings.shake !== false; }

  // ---- the feel of the camera -------------------------------------------------------------------------------
  near(x, y, r = 700) { return Math.abs(x - this.g.camera.x) < r && Math.abs(y - this.g.camera.y) < r; }

  /** Shake the view, more when (x, y) is close. Off with reduced motion or in Settings. */
  shakeAt(x, y, k) {
    if (!this.moves) return;
    const v = k * Math.max(0, 1 - Math.hypot(x - this.g.camera.x, y - this.g.camera.y) / 700);
    if (v > this.shake) this.shake = Math.min(1, v);
  }

  /** Recoil: the view jolts away from where you aim. */
  kick(aim, k) {
    if (!this.moves || !k) return;
    this.kx -= Math.cos(aim) * k; this.ky -= Math.sin(aim) * k;
    const m = Math.hypot(this.kx, this.ky);
    if (m > 14) { this.kx *= 14 / m; this.ky *= 14 / m; }
  }

  /** The view leans in for a moment. */
  zoom(k) { if (this.moves && k > this.lean) this.lean = k; }

  /** The whole screen lights up. Never twice in quick succession: flicker is unpleasant, for some people dangerous. */
  flash(color, a) {
    const t = this.g.time;
    if (this.calm || this.g.settings.particles === false || t - (this._flashT ?? -9) < 0.45) return;
    this._flashT = t;
    this.look.flash = Math.min(0.6, a); this.look.flashColor = color;
  }

  /** The edge of the screen glows. */
  rim(color, a) { if (a > this.look.rim) { this.look.rim = a; this.look.rimColor = color; } }

  /** Light falling on the scene at night. */
  light(x, y, r, color, ttl) { this.r.addFlashLight(x, y, r, color, ttl); }

  /** In `s` seconds. */
  later(s, fn) { this.queue.push({ t: this.g.time + s, fn }); }

  // ---- who and what is there -----------------------------------------------------------------------------------
  /** The player an event at (x, y) came from (events carry a position, not always an id). */
  playerAt(x, y, r = 30) {
    let best = null, bd = r * r;
    for (const p of this.g.drawPlayers) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p; } }
    return best;
  }

  /** The closest zombie within `r` (of one type, if given). */
  zombieAt(x, y, r, type = -1) {
    let best = null, bd = r * r;
    for (const z of this.g.zombies.values()) { if (z.dead || (type >= 0 && z.row[1] !== type)) continue; const d = (z.x - x) ** 2 + (z.y - y) ** 2; if (d < bd) { bd = d; best = z; } }
    return best;
  }

  /** The closest shot of this kind within `r`. */
  shotAt(x, y, r, ok) {
    for (const p of this.g.projectiles.values()) if (ok(p.row[1]) && (p.x - x) ** 2 + (p.y - y) ** 2 < r * r) return p;
    return null;
  }

  /** `fn` for every zombie within `r`. */
  around(x, y, r, fn) { for (const z of this.g.zombies.values()) if (!z.dead && (z.x - x) ** 2 + (z.y - y) ** 2 < r * r) fn(z); }

  // ---- guns and blades -------------------------------------------------------------------------------------------
  /** A gun goes off at (x, y): flash, smoke, a shell. One with all its stars throws golden sparks. */
  muzzle(id, x, y, aim, who, own = false) {
    const fx = this.fx, gun = GUN[id] ?? GUN.pistol, c = Math.cos(aim), s = Math.sin(aim);
    if (FLASH[id]) fx.add('flash', x, y, 0.09, { a: aim, w: id, ent: who });
    if (fx.low) return;
    if (who?.stars === MAX_STARS && !(this.g.time - (who._gold ?? -9) < 0.1)) { who._gold = this.g.time; const q = muzzleAt(id, aim); fx.sparks(x + q.x, y + q.y + LIFT, own ? 4 : 2.5, STARRY, { a: aim, fan: 0.9, v: 210, up: 70, life: 0.4 }); }
    if (gun.smoke && (own || Math.random() < 0.5)) {
      const q = muzzleAt(id, aim);
      fx.puff(x + q.x, y + q.y + LIFT, { kind: 'smoke', s: gun.smoke, vx: c * 38, vy: s * 38, vz: 10, life: 0.5, a: 0.5 });
    }
    if (id === 'rocket_launcher') { // it blows out behind you too
      for (let i = 0; i < 3; i++) { const d = aim + Math.PI + rnd(-0.35, 0.35), v = rnd(90, 210); fx.puff(x - c * 34, y - s * 34, { kind: 'smoke', s: rnd(0.45, 0.7), z: LIFT, vx: Math.cos(d) * v, vy: Math.sin(d) * v, vz: 12, life: rnd(0.35, 0.55), a: 0.75 }); }
      fx.sparks(x - c * 26, y - s * 26, 9, FIRE, { a: aim + Math.PI, fan: 0.5, v: 260, up: 50 });
    }
    if (gun.shell && (own || Math.random() < fx.q * 0.6)) {
      const [an, size, wait] = gun.shell, a = aim + Math.PI / 2 + rnd(-0.35, 0.35), v = rnd(45, 85);
      fx.parts.add('shell', x + c * 9 * BIG, y + s * 9 * BIG, { an, s: size * 1.1, z: 16 * BIG, vx: Math.cos(a) * v, vy: Math.sin(a) * v * SEEN_DEPTH, vz: rnd(95, 145), rot: rnd(0, 6), vr: rnd(14, 24), wait });
    }
  }

  /** A shot of yours. */
  shot(id, aim) {
    const me = this.me, gun = GUN[id] ?? GUN.pistol;
    if (!me) return;
    me.attacked(false);
    this.muzzle(id, me.x, me.y, aim, me, true);
    this.a.myShot(id);
    this.kick(aim, gun.kick);
    if (gun.zoom) this.zoom(gun.zoom);
  }

  /** You swing: the arc, its whoosh, and the blow right away if it visibly connects. */
  swing(aim) {
    const g = this.g, me = this.me, fx = this.fx;
    if (!me) return;
    me.attacked(true);
    const id = g.you?.cur ?? 'bat', w = WEAPONS[id] ?? WEAPONS.bat, reach = w.range ?? 50, claws = !!g.you?.zombie, blade = claws ? BLADES.claws : BLADES[id];
    fx.add('swing', me.x, me.y, 0.24, { a: aim, ent: me, r: 31 + reach * 0.18, color: blade ?? '#ffdca8' });
    this.a.swing(claws ? 'claws' : id, me.x, me.y);
    // the same cone as the server's
    let hit = null;
    const inCone = (x, y, r) => {
      const dx = x - me.x, dy = y - me.y;
      return Math.hypot(dx, dy) - r <= reach && Math.abs(wrap(Math.atan2(dy, dx) - aim)) <= (w.arc ?? 1.4) / 2 + 0.2;
    };
    if (!claws) for (const z of g.zombies.values()) if (!z.dead && inCone(z.x, z.y, ZOMBIES[ZOMBIE_BY_ID[z.row[1]]]?.radius ?? 12)) { hit = z; break; }
    if (!hit) for (const p of g.drawPlayers) if (g._hostile(p) && inCone(p.x, p.y, 12)) { hit = p; break; }
    if (!hit) return;
    const color = this.goo(hit), to = Math.atan2(hit.y - me.y, hit.x - me.x);
    this.a.thwack(claws ? 'claws' : id, hit.x, hit.y);
    fx.add('hit', hit.x, hit.y, 0.2, { size: 0.85, color: '#fff3c8' });
    if (blade) fx.add('slash', hit.x, hit.y, 0.2, { a: to + 1.2, r: 17, color, ent: hit }); else fx.add('pow', hit.x, hit.y - LIFT, 0.1, { r: 13, color: '#fff3a8', n: 8 });
    fx.drops(hit.x, hit.y, 7, color, { a: to, v: 140 });
    this.kick(aim + Math.PI, 1.8); // a small lunge into the blow
  }

  /** One of your bullets reaches something (as you see it). The damage comes from the server. */
  bullet(t, target) {
    const fx = this.fx, kind = t.row[1];
    if (kind === 1) { if (target?.row) this.ignite(target, 1); return; } // flames
    if (!target) {
      const mat = this.g.cw.stuffAt(t.x, t.y);
      fx.impact(mat, t.x, t.y, t.aim);
      this.a.impact(mat, t.x, t.y, 0.8);
      if (this.mine.push({ x: t.x, y: t.y, t: this.g.time }) > 20) this.mine.shift();
      return;
    }
    fx.drops(t.x, t.y, 3, this.goo(target), { a: t.aim, v: 170, s: 1.7 });
    this.a.impact('flesh', t.x, t.y, 0.55);
  }

  /** What comes out of someone: goo of a zombie's colour, red of a human. */
  goo(who) { return who.row ? this.r.goo(who.row[1], who.row) : who.zombie ? '#8fdc5a' : '#ff5a5f'; }

  /** A shot has appeared that a turret fired: turrets announce nothing, so whoever stands right behind it did it. */
  launched(pr) {
    const kind = pr.row[1], g = this.g;
    if (kind === 2) { const b = this.zombieAt(pr.x, pr.y, 90, 4); if (b) this.a.at('shot_spit', pr.x, pr.y, 1, { rate: 0.75 }); return; } // a boss spits
    if (kind > 1) return;
    const c = Math.cos(pr.aim), s = Math.sin(pr.aim), mini = kind ? null : g.stays?.shooter(pr.x, pr.y, pr.aim);
    if (mini) {
      pr.x0 = mini.x + c * 19; pr.y0 = mini.y + s * 19;
      this.a.at('shot_turret', mini.x, mini.y, 0.5, { cat: 'turret', prio: 3, rate: 1.22 });
      if (this.near(mini.x, mini.y)) this.fx.add('flash', mini.x, mini.y, 0.07, { a: pr.aim, w: 'basic_turret', k: 0.72 });
      return;
    }
    let best = null, along = 1e9;
    for (const b of g.cw.buildings.values()) {
      if (!BUILDINGS[b.type].turret) continue;
      const dx = pr.x - b.x, dy = pr.y - b.y, d = dx * c + dy * s;
      if (d < 8 || d > 120 || d >= along || Math.abs(dy * c - dx * s) > 9) continue;
      best = b; along = d;
    }
    if (!best) return;
    for (const p of g.drawPlayers) { // a player's bullet that merely lines up with a turret
      const dx = pr.x - p.x, dy = pr.y - p.y, d = dx * c + dy * s;
      if (d > 0 && d < along && Math.abs(dy * c - dx * s) < 10) return;
    }
    best.fired = g.time; best.aim = best.aimT = pr.aim;
    const barrel = TURRET_BARREL[best.type][0];
    pr.x0 = best.x + c * barrel; pr.y0 = best.y + s * barrel;
    if (best.type === 'sniper_turret') pr.w = 'sniper_rifle';
    if (kind) return;
    this.a.turret(best.type, best.x, best.y);
    if (!this.near(best.x, best.y)) return;
    this.fx.add('flash', best.x, best.y, 0.08, { a: pr.aim, w: best.type });
    if (this.fx.low) return;
    if (best.type === 'sniper_turret') this.fx.puff(pr.x0, pr.y0, { kind: 'smoke', s: 0.45, z: 20, vx: c * 40, vy: s * 40, a: 0.6 });
    if (Math.random() < this.fx.q * 0.7) this.fx.parts.add('shell', best.x, best.y, { an: 'casing', s: 0.9, z: 24, vx: -s * 60 + rnd(-15, 15), vy: c * 45, vz: rnd(70, 120), rot: rnd(0, 6), vr: rnd(14, 24) });
  }

  // ---- hits and kills -----------------------------------------------------------------------------------------------
  /** A zombie is hit: it flinches, goo flies, a number; yours also get a marker and a tick. */
  _hit(e, near) {
    const g = this.g, fx = this.fx, z = g.zombies.get(e.z), mine = e.s === g.me, x = z ? z.x : e.x, y = z ? z.y : e.y; // on the zombie as you see it
    if (z) {
      z._hit = z._hitFx = g.time;
      if (e.a !== undefined) { z._ka = e.a; z._kick = Math.min(9, 2.5 + e.d / 14 + (e.c ? 3 : 0)); }
    }
    if (!near && !mine) return;
    this._number(e, x, y, mine);
    if (z && !e.b) {
      const goo = this.goo(z);
      fx.drops(x, y, (mine ? 3.4 : z._boss ? 0.8 : 1.8) + Math.min(4, e.d / 30), goo, { a: e.a, v: 130, s: 1.9 });
      if (e.c && (mine || !z._boss)) { fx.gore(x, y, goo, { a: e.a, size: 0.95, power: 0.8 }); fx.add('pow', x, y - LIFT, 0.12, { r: 19, color: GOLD, n: 9 }); fx.sparks(x, y, 5, ['#fff3c8', GOLD], { v: 220 }); } else if (mine && e.d > 45) fx.add('goo', x, y, 0.32, { color: goo, size: 0.7, row: e.z & 1, lift: LIFT });
      if (mine && e.a !== undefined) this.r.addSplat(x, y, goo, 10 + Math.min(14, e.d / 6), e.a);
      if (Math.random() < (mine ? 0.3 : 0.12)) this.a.at('z_hurt', x, y, 0.7);
    }
    if (mine) {
      fx.add('hitmark', x, y, 0.2, { color: e.c ? GOLD : '#ffffff', big: !!e.c });
      this.a.play(e.c ? 'crit' : 'hitme', { vol: e.c ? 1 : 0.8 });
      if (e.c) this.shakeAt(x, y, 0.13);
    } else this.a.at('imp_flesh', x, y, 0.5);
  }

  /**
   * Damage numbers: bigger for bigger hits, gold for crits. Your hits on one zombie in the same instant add up (shotgun
   * pellets); what everyone else does to it runs up in one small number, so a boss under fire is not buried in them.
   */
  _number(e, x, y, mine) {
    const z = this.g.zombies.get(e.z), crit = mine && !!e.c, key = mine ? e.z : -1 - e.z, now = this.g.time;
    const was = this.nums.get(key), size = (d) => (mine ? 13 : 10.5) + Math.min(9, d / (mine ? 15 : 30)) + (crit ? 5 : 0);
    if (z?._boss) y -= (z._tall ?? 60) * 0.6; // over its head, not in front of it
    if (was && was.kind === 'num' && was.data?.zid === e.z && was.data.mine === mine && now - was.data.born < (mine ? 0.1 : 0.45) && was.data.crit === crit) {
      const d = was.data;
      d.dmg += e.d;
      d.text = d.crit ? `${d.dmg}!` : String(d.dmg);
      d.size = size(d.dmg);
      d.w1 = undefined;
      was.age = mine ? 0 : Math.min(was.age, 0.15); was.x = x; was.y = y - 10;
      return;
    }
    if (this.nums.size > 300) this.nums.clear();
    const side = (this._side = -(this._side ?? 1)); // left, right, left …
    const n = this.fx.add('num', x, y - 10, crit ? 0.85 : 0.6, {
      text: crit ? `${e.d}!` : String(e.d), color: crit ? GOLD : mine ? '#ffffff' : '#cfd8e2', under: crit ? '#ff9a2e' : undefined, size: size(e.d),
      pop: crit ? 0.5 : 0.18, dx: mine ? side * rnd(7, 24) : 0, rise: mine ? 34 : 20, tilt: crit ? 0.14 : 0, zid: e.z, mine, dmg: e.d, crit, born: now,
    });
    if (n) this.nums.set(key, n);
  }

  /** A zombie dies, in the way it was killed: burst, frozen to pieces, burned or fried. */
  _dies(e, near) {
    const g = this.g, fx = this.fx, r = this.r, z = g.zombies.get(e.z), mine = e.s === g.me, type = ZOMBIE_BY_ID[e.t] ?? 'walker', x = z?.x ?? e.x, y = z?.y ?? e.y, t = g.time;
    if (z) z.dead = true; // it is drawn a tenth of a second in the past: hide it now, the corpse takes over
    this.nums.delete(e.z); this.nums.delete(-1 - e.z);
    if (mine) this._ownKill(e, x, y);
    if (type === 'boss') {
      if (z && near) bossDies(this, z, e.a); else this.a.at('boss_die', x, y);
      return;
    }
    if (!near) return;
    const color = r.goo(e.t, z?.row), big = type === 'brute', small = type === 'crawler', size = big ? 1.75 : small ? 0.8 : 1.15;
    const frozen = z && z._ice > t && !big, fried = z && z._volt > t, burnt = z && z._fire > t;
    const fling = e.a !== undefined ? { a: e.a, d: mine ? 26 : 18 } : null;
    if (frozen) { // to pieces, and nothing is left but ice
      for (let i = fx._n(11); i > 0; i--) { const d = rnd(0, TAU), v = rnd(50, 170); fx.parts.add('shard', x, y, { c: ICE, row: i % 3, z: rnd(6, 26), vx: Math.cos(d) * v, vy: Math.sin(d) * v * SEEN_DEPTH, vz: rnd(110, 240), rot: rnd(0, 6), vr: rnd(8, 18), s: rnd(0.8, 1.4) }); }
      fx.puff(x, y, { kind: 'snow', s: 1, life: 0.6 });
      fx.stars(x, y, 4, '#dff7ff', { r: 20, s: 7 });
      fx.add('hit', x, y, 0.2, { size: 1.1, color: '#dff7ff' });
      this.a.at('frost', x, y, 0.9, { rate: 1.3, force: true });
      return;
    }
    r.addRemains(e.x, e.y, e.t, z, fling);
    fx.gore(x, y, color, { a: e.a, size: size * (mine ? 1.15 : 1), power: mine ? 1.1 : 0.7, bones: type === 'raider' ? 0 : big ? 3 : mine ? 1 : 0.4, z: big ? 18 : 10 });
    if (burnt) { fx.embers(x, y, 7, 12, { up: 70, wait: 0.2 }); fx.smoke(x, y, { s: 0.7, z: 12 }); } else if (fried) { fx.sparks(x, y, 7, ['#ffffff', VOLT], { v: 210, up: 150 }); fx.puff(x, y, { kind: 'smoke', s: 0.6, life: 0.8 }); } else if (type !== 'raider' && !small) fx.wisps(x, y, 0.8, color, { r: 5 });
    if (type === 'exploder') { fx.splash(x, y, 34, color); fx.embers(x, y, 5, 16); }
    if (big) { fx.dust(x, y, 40, { ttl: 0.8 }); this.shakeAt(x, y, 0.32); }
    if (type === 'raider') this.a.at('hurt', x, y, 0.8, { rate: 0.82, cat: 'die', prio: 4 });
    else this.a.at(big ? 'z_die_big' : small ? 'z_die_small' : 'z_die', x, y, mine ? 1 : 0.8);
    if (mine || big) this.a.at('gore', x, y, 0.8);
  }

  /** A kill with your own weapon: red marker, crunch, a nudge of the view, and the combo counter. */
  _ownKill(e, x, y) {
    this.fx.add('hitmark', x, y, 0.32, { color: RED, big: true });
    this.a.play('kill');
    this.shakeAt(x, y, 0.15);
    this.kills++;
    const me = this.me;
    if (me && !this.fx.low) this.fx.motes(x, y, 2.4, me, '#ffe27a');
    if (e.n >= 2) this._combo(e.n);
  }

  _combo(n) {
    const me = this.me, fx = this.fx, c = this.combo;
    if (!me) return;
    const tier = n >= 20 ? 4 : n >= 15 ? 3 : n >= 10 ? 2 : n >= 5 ? 1 : 0, color = COMBO_TIER[tier];
    if (c.num?.data?.combo) c.num.age = c.num.ttl; // the new count replaces the old one
    c.n = n; c.at = this.g.time; c.color = color;
    c.num = fx.add('num', me.x, me.y - overName(me) - 15, 0.9, { text: `COMBO ×${n}`, color, size: 14 + tier * 2.5, pop: 0.55, rise: 10, combo: true }); // above the name tag
    this.a.play('combo', { take: Math.min(5, n - 2), vol: 0.8 });
    if (!CALLOUT[n]) return;
    fx.add('num', me.x, me.y - overName(me) - 41, 1.7, { text: CALLOUT[n], color, under: '#8a2a4a', size: 22 + tier * 2, pop: 0.7, rise: 16, tilt: 0.1 });
    this.a.play('callout', { take: Math.min(2, tier - 1) });
    fx.pillar(me.x, me.y, color, { h: 130, w: 38, stars: 12, rays: 70, ring: 80 });
    this.rim(color, 0.5);
    this.shakeAt(me.x, me.y, 0.25);
  }

  /** Several kills in one instant. */
  batchEnd() {
    const n = this.kills, me = this.me;
    this.kills = 0;
    if (n < 2 || !me) return;
    const text = n === 2 ? 'DOUBLE KILL!' : n === 3 ? 'TRIPLE KILL!' : `MULTI KILL ×${n}!`;
    this.fx.add('num', me.x, me.y - overName(me) - 67, 1.4, { text, color: VOLT, under: '#2f7fd8', size: 19 + Math.min(6, n), pop: 0.7, rise: 14, tilt: 0.08 });
    this.a.play('callout', { take: Math.min(2, n - 2), vol: 0.8 });
    this.zoom(Math.min(0.03, 0.008 * n));
  }

  // ---- what stays with a zombie for a while (drawn by the renderer) ---------------------------------------------------
  ignite(z, s) { z._fire = Math.max(z._fire ?? 0, this.g.time + s); }
  chill(z, s) { z._ice = Math.max(z._ice ?? 0, this.g.time + s); }
  fry(z, s) { z._volt = Math.max(z._volt ?? 0, this.g.time + s); }
  enrage(z, s) { z._fury = Math.max(z._fury ?? 0, this.g.time + s); }

  // ---- buildings and the land --------------------------------------------------------------------------------------------
  /** A building changes (called before the change is applied): something hits it, it is mended, its door moves. */
  building(b, e) {
    this.a.building(b, e);
    const fx = this.fx, t = this.g.time;
    if (fx.low || e.hp >= b.hp || !this.near(b.x, b.y) || t - (b._fxT ?? -9) < 0.2) return;
    b._fxT = t;
    if (b.type === 'core') {
      for (let i = fx._n(5); i > 0; i--) { const d = rnd(0, TAU), v = rnd(50, 130); fx.parts.add('shard', b.x, b.y, { c: '#7fd0ff', row: i % 3, z: rnd(16, 40), vx: Math.cos(d) * v, vy: Math.sin(d) * v, vz: rnd(80, 180), rot: rnd(0, 6), vr: rnd(8, 16), s: rnd(0.6, 1) }); }
      fx.add('ring', b.x, b.y, 0.5, { color: '#5cb8ff', r: 58 });
      if (b.team === this.g.myTeam) { this.rim('#4aa8ff', 0.35); this.shakeAt(b.x, b.y, 0.2); }
      return;
    }
    const mat = this.g.cw.madeOf(b.x, b.y), d = rnd(0, TAU), rx = b.w * 13, ry = b.h * 13;
    fx.chips(b.x + Math.cos(d) * rx, b.y + Math.sin(d) * ry, mat, 2.4, { v: 80, up: 150, s: 0.85 });
    if (mat === 'metal') fx.sparks(b.x + Math.cos(d) * rx, b.y + Math.sin(d) * ry, 3, FIRE, { v: 150 });
    else fx.puff(b.x + Math.cos(d) * rx, b.y + Math.sin(d) * ry, { s: 0.4, z: 8 });
  }

  /** A tree or rock is worked on (`hp` 0: taken; before the change is applied). */
  node(o, hp) {
    if (this.g.cw.isDead(o.id)) return;
    if (hp > 0) { const p = this.r.propOf(o.id); if (p) p.hitT = this.g.time; return; } // it shakes
    const { x, y } = o, fx = this.fx, near = this.near(x, y);
    if (o.kind === 'tree') {
      this.a.at('tree_fall', x, y);
      if (!near) return;
      const p = this.r.propOf(o.id), by = this.playerAt(x, y, 120), away = by ? x - by.x : rnd(-1, 1), kind = this.style.leaves[p?.tree] ?? [];
      if (p) fx.add('timber', x, y, 1.45, { sheet: p.sheet, frame: p.frame, trunk: p.trunk, side: away < 0 ? -1 : 1 });
      this.later(1.02, () => { // it hits the ground
        const tx = x + (away < 0 ? -46 : 46);
        fx.dust(tx, y, 40, { ttl: 0.8 });
        this._leaves(tx, y, 9, kind, 40);
        this.shakeAt(tx, y, 0.22);
      });
      this._leaves(x, y - 10, 6, kind, 26);
      fx.chips(x, y, 'wood', 5, { v: 70, up: 140 });
      return;
    }
    this.a.at('rock_break', x, y);
    if (!near) return;
    fx.chips(x, y, 'stone', 13, { v: 130, up: 260, s: 1.3 });
    fx.dust(x, y, 34, { ttl: 0.8 });
    if (o.kind !== 'rock') fx.sparks(x, y, 8, o.kind === 'gold' ? GOLD : '#ffb067', { v: 200, up: 180 });
    if (o.kind === 'gold') fx.stars(x, y, 7, GOLD, { r: 24 });
    this.shakeAt(x, y, 0.16);
  }

  _leaves(x, y, n, colors, r) {
    if (!colors.length) return;
    for (let i = this.fx._n(n); i > 0; i--) this.fx.parts.add('leaf', x + rnd(-r, r), y + rnd(-6, 8), { c: colors[(Math.random() * colors.length) | 0], row: i & 1, z: rnd(24, 58), vx: rnd(-20, 26), vz: rnd(-6, 16), sway: rnd(14, 34), rot: rnd(0, 6), flip: (i & 2) > 0, s: rnd(0.8, 1.2), life: rnd(1.5, 2.6) });
  }

  /** A foot is set down on `what` (see MatchAudio). */
  step(p, what) {
    const fx = this.fx;
    if (fx.low || !this.near(p.x, p.y, 620)) return;
    if (what === 'bush') { for (let i = fx._n(3); i > 0; i--) fx.parts.add('leaf', p.x + rnd(-9, 9), p.y + rnd(-4, 6), { c: this.style.bush[i & 1], row: i & 1, z: rnd(6, 20), vx: rnd(-46, 46), vz: rnd(30, 80), g: 150, sway: 12, rot: rnd(0, 6), s: rnd(0.6, 0.9), life: rnd(0.6, 1) }); return; }
    const wet = this.weather.rain > 0.3 && what !== 'step_wood';
    if (what === 'step_water') { fx.drops(p.x, p.y + 2, 3, '#c8f5ee', { z: 0, v: 46, up: 96, s: 1.4 }); fx.add('ring', p.x, p.y + 3, 0.7, { color: '#d8fff6', r: 17, w: 2, flat: true }); return; }
    if (wet) fx.drops(p.x, p.y + 2, 2, '#a9d4ff', { z: 0, v: 40, up: 90, s: 1.3 });
    else if (what === 'step_snow' || what === 'step_sand') { // it leaves a footprint
      const a = p.legA, side = p._foot ? 3.6 : -3.6;
      fx.add('print', p.x - Math.sin(a) * side, p.y + 3 + Math.cos(a) * side * SEEN_DEPTH, 6, { a, color: this.style.prints });
      if (Math.random() < 0.5 * fx.q) fx.puff(p.x - Math.cos(a) * 5, p.y + 2, { s: 0.17, z: 1, vz: 5, life: 0.4, a: 0.6, low: true });
    }
    else if (what === 'step_dirt') fx.puff(p.x - Math.cos(p.legA) * 5, p.y + 2, { s: 0.24, z: 1, vz: 5, life: 0.45, a: 0.55, low: true });
    else if (what === 'step_grass' && Math.random() < 0.35 * fx.q) fx.parts.add('leaf', p.x, p.y, { c: this.style.leaves.leafy?.[1] ?? '#9aa05a', row: 1, z: 2, vx: rnd(-26, 26), vz: rnd(20, 44), g: 120, s: 0.5, life: 0.55 });
  }

  /** Your crystal is about to break. */
  alarm(b) {
    this.fx.add('ring', b.x, b.y, 1.1, { color: WARN, r: 130, w: 9 });
    this.rim(WARN, 0.4);
  }

  /** The heart of a base breaks: everything it held gets out. */
  _coreDies(x, y) {
    const fx = this.fx;
    this.a.at('core_die', x, y);
    this.flash('#cfeaff', 0.6);
    this.zoom(0.05);
    this.shakeAt(x, y, 1);
    this.light(x, y, 620, '#7fd0ff', 1.6);
    fx.pillar(x, y, '#6fc3ff', { h: 420, w: 90, ttl: 2.2, stars: 22, rays: 210, ring: 200 });
    fx.add('nova', x, y, 0.9, { i: 20, r: 260 });
    fx.add('wave', x, y, 0.8, { r: 300, color: '#bfe6ff' });
    fx.explosion(x, y, 110);
    for (let i = fx._n(34); i > 0; i--) { const d = rnd(0, TAU), v = rnd(70, 330); fx.parts.add('shard', x, y, { c: i & 1 ? '#7fd0ff' : '#cfeeff', row: i % 3, z: rnd(10, 50), vx: Math.cos(d) * v, vy: Math.sin(d) * v * SEEN_DEPTH, vz: rnd(140, 420), rot: rnd(0, 6), vr: rnd(8, 20), s: rnd(0.9, 2), life: rnd(1.2, 2.2) }); }
    for (let i = 0; i < 5; i++) this.later(0.12 + i * 0.13, () => this.strike(x + rnd(-90, 90), y + rnd(-70, 70), 1.1));
    this.r.addScorch(x, y, 90);
  }

  /** Lightning from the sky. */
  strike(x, y, w = 1.4, color = VOLT) { this.fx.strike(x, y, { w, color }); this.light(x, y, 260 * w, color, 0.4); }

  // ---- the course of the match ----------------------------------------------------------------------------------------------
  waveStarts(boss, big) {
    this.a.waveStarts(boss, big);
    this.rim(boss ? WARN : '#ff9a3c', boss ? 0.8 : 0.45);
    if (boss) this.shake = this.moves ? Math.max(this.shake, 0.4) : 0;
  }

  /** The wave is over: fireworks over the base (or over you). */
  waveCleared(boss) {
    const g = this.g, fx = this.fx;
    this.a.waveCleared(boss);
    this.rim(GREEN, 0.5);
    if (fx.low) return;
    for (let i = 0, n = Math.round((boss ? 9 : 5) * (0.5 + fx.q * 0.5)); i < n; i++) this.later(0.25 + i * rnd(0.2, 0.32), () => {
      const cam = g.camera, x = cam.x + rnd(-0.36, 0.36) * cam.worldViewW, y = cam.y + rnd(-0.05, 0.4) * cam.worldViewH;
      fx.firework(x, y, FIREWORKS[(Math.random() * 6) | 0], { z: rnd(90, 190), v: rnd(130, 190) });
      this.light(x, y - 60, 260, '#fff0c8', 0.6);
    });
  }

  over(won) { this.a.over(won); if (won) { const me = this.me; for (let i = 0; i < 4 && me; i++) this.later(i * 0.45, () => this.fx.confetti(this.g.camera.x + rnd(-120, 120), this.g.camera.y + rnd(-60, 60), 26, { r: 120, up: 330 })); } }

  // ---- messages from the server ------------------------------------------------------------------------------------------------
  on(e) { ON[e.f]?.(this, e, this.near(e.x, e.y)); }

  /** A dash: dust where it starts and speed lines that follow the dasher. */
  dash(x, y, a, who, own) {
    this.fx.dust(x, y, 22, { ttl: 0.5 });
    this.fx.add('streak', x, y, 0.28, { a, len: 30, ent: who ?? null });
    if (own) { this.a.play('dash'); this.kick(a + Math.PI, 2.5); } else this.a.at('dash', x, y, 0.6);
  }

  // ---- every frame ----------------------------------------------------------------------------------------------------------------
  frame(dt) {
    const g = this.g, t = g.time;
    for (let i = 0; i < this.queue.length; i++) { const q = this.queue[i]; if (t >= q.t) { this.queue.splice(i--, 1); q.fn(); } }
    this._shots(t);
    this._people(dt);
    this._beatT += dt;
    if (this._beatT >= 0.125) { this._beatT %= 0.125; this.beat++; this._pulse(t); }
    this._bosses(t);
    const w = g.wave, storm = w?.ph === 1 && !g.ended && !this.fx.low;
    this.weather.want = !storm ? 0 : w.boss ? (isBigBossWave(w.n) ? 1 : 0.7) : (w.n * 3 + this._seed) % 7 === 3 ? 0.5 : 0;
    this.weather.update(dt, !this.calm && g.settings.particles !== false, () => this.a.later(rnd(0.3, 1.4), 'thunder', { vol: rnd(0.5, 0.9), pan: rnd(-0.6, 0.6) }));
    const cold = g.you?.cold && !g.ended ? 1 : 0;
    this.look.cold += (cold - this.look.cold) * Math.min(1, dt * (cold ? 9 : 3));
    const hot = g.you?.hot && !g.ended ? 1 : 0;
    this.look.heat += (hot - this.look.heat) * Math.min(1, dt * (hot ? 9 : 5));
    this._feel(dt, t);
  }

  /** Trails of what flies. */
  _shots(t) {
    const fx = this.fx;
    for (const s of this.g.lc.tracers) if (s.w === 'sniper_rifle') this._trail(s);
    for (const p of this.g.projectiles.values()) {
      const k = p.row[1], c = Math.cos(p.aim), s = Math.sin(p.aim);
      if (k === 4 && !p.row[6] && !p._hop && t - (p.t0 ?? t) > 0.72) { p._hop = true; this.a.at('bounce', p.x, p.y, 1); fx.puff(p.x, p.y, { s: 0.3, z: 1, life: 0.45, a: 0.7 }); } // the grenade lands
      if (fx.low) continue;
      if (p.w === 'sniper_rifle') this._trail(p);
      if (k < 2 || k === 3 || p._stuck !== undefined || t - (p._fxT ?? -9) < (k === 5 ? 0.028 : k === 4 ? 0.07 : 0.05)) continue;
      p._fxT = t;
      if (k === 5) { fx.smoke(p.x - c * 16, p.y - s * 16, { s: rnd(0.34, 0.46), z: LIFT, vx: -c * 26, vy: -s * 26, vz: 10, life: 0.75, a: 0.85 }); fx.sparks(p.x - c * 14, p.y - s * 14, 0.7, FIRE, { a: p.aim + Math.PI, v: 120, up: 20 }); } else if (k === 4) fx.sparks(p.x, p.y, 1, FIRE, { z: 18, v: 50, up: 70, life: 0.3, s: 0.7 });
      else if (k === 2) fx.drops(p.x, p.y, 0.8, '#9be04a', { v: 20, up: 20, s: 1.7 });
      else { fx.embers(p.x, p.y, 1.3, 7, { z: LIFT, life: 0.6, up: 30, wait: 0.05 }); if (Math.random() < 0.3) fx.puff(p.x - c * 10, p.y - s * 10, { kind: 'smoke', s: 0.4, a: 0.5 }); }
    }
  }

  /** The line a sniper's bullet draws through the air: it grows with the bullet, then fades. */
  _trail(s) {
    if (s.x0 === undefined || s.dead) return;
    if (!s._line) { const e = this.fx.add('trail', s.x0, s.y0, 0.4, { x2: s.x, y2: s.y, w: 6, color: '#ffe9ae', a: 0.75 }); if (!e) return; s._line = e; s._data = e.data; }
    if (s._line.data !== s._data) return; // it is long gone
    s._data.x2 = s.x; s._data.y2 = s.y; s._line.age = 0;
  }

  /** What people leave behind when they run, and dust and tyre marks behind whoever drives. */
  _people() {
    const fx = this.fx, g = this.g;
    for (const p of g.drawPlayers) fx.trails.follow(p, p.moving && p.state === 0 && !p.vehicle && !p.seated && !p.zombie && this.near(p.x, p.y, 760));
    if (fx.low) return;
    for (const p of g.drawPlayers) {
      if (!p.vehicle || p.seated || p.state !== 0) { p._tx = undefined; continue; }
      if (p._tx === undefined) { p._tx = p.x; p._ty = p.y; continue; }
      const d = Math.hypot(p.x - p._tx, p.y - p._ty);
      if (d < 9) continue;
      if (d < 90) {
        const car = p.vehicle === 2, c = Math.cos(p.aim), s = Math.sin(p.aim), back = car ? 17 : 11, wet = this.weather.rain > 0.3;
        for (const q of car ? [-11, 11] : [0]) { const ox = -c * back - s * q, oy = -s * back + c * q; fx.track(p._tx + ox, p._ty + oy, p.x + ox, p.y + oy); }
        if (Math.random() < 0.55) {
          if (wet) fx.drops(p.x - c * (back + 6), p.y - s * (back + 6), 3, '#a9d4ff', { z: 2, a: p.aim + Math.PI, v: 110, up: 120, s: 1.5 });
          else fx.puff(p.x - c * (back + 8) + rnd(-8, 8), p.y - s * (back + 8) + rnd(-6, 6), { s: car ? rnd(0.5, 0.75) : rnd(0.35, 0.5), z: 3, vx: -c * 30, vy: -s * 30, life: 0.7, a: 0.75 });
        }
      }
      p._tx = p.x; p._ty = p.y;
    }
  }

  /** A little note rises from somebody who dances. */
  _note(p) {
    const side = Math.random() < 0.5 ? -1 : 1;
    this.fx.parts.add('bit', p.x + side * rnd(11, 20), p.y - 2, { an: Math.random() < 0.6 ? 'note' : 'notes', row: (Math.random() * 4) | 0, z: rnd(29, 45), vx: side * rnd(4, 12), vz: rnd(16, 26), sway: 14, life: rnd(1, 1.5), fade: 0.6, pop: 0.18, s: rnd(0.75, 1) });
  }

  /** Slow things, eight times a second. */
  _pulse(t) {
    const g = this.g, fx = this.fx, n = this.beat;
    // whoever stands in flames burns
    const flames = [];
    for (const f of g.lc.tracers) if (f.row[1] === 1 && !f.dead) flames.push(f);
    for (const f of g.projectiles.values()) if (f.row[1] === 1) flames.push(f);
    for (const f of flames) this.around(f.x, f.y, 24, (z) => this.ignite(z, 1.1));
    if (!fx.low) for (const p of g.drawPlayers) { // a gun with all its stars glitters now and then
      if (p.stars !== MAX_STARS || p.state !== 0 || p.zombie || p.vehicle || Math.random() > 0.12 || !this.near(p.x, p.y, 620)) continue;
      const q = muzzleAt(p.weapon, p.aim), k = rnd(0.45, 0.95);
      fx.parts.add('star', p.x + q.x * k, p.y + (q.y + LIFT) * k, { z: LIFT, vz: 6, c: '#ffe58a', s: rnd(4.5, 7), life: rnd(0.35, 0.55) });
    }
    for (const p of g.drawPlayers) { // a Tank's shield, a Soldier's rage
      const on = p.state === 0 ? (p.shield ? 1 : p.rage ? 2 : 0) : 0;
      if (!on && p._moving && this.near(p.x, p.y)) fx.add('ring', p.x, p.y - 16, 0.35, { color: p._moving === 1 ? '#9fd6ff' : '#ff8a5a', r: 50 });
      p._moving = on;
      if (p.move?.e.beats && Math.random() < 0.17 * fx.q && this.near(p.x, p.y, 620)) this._note(p); // music is in the air
      if (on === 2 && this.near(p.x, p.y, 620)) { fx.embers(p.x, p.y, 2.4, 14, { color: '#ff5a2a', up: 96, life: 0.6, z: 4, wait: 0 }); if (n % 3 === 0) fx.puff(p.x + rnd(-9, 9), p.y, { kind: 'smoke', s: 0.3, z: 41, vz: 46, life: 0.4, a: 0.5 }); }
    }
    if (fx.low) return;
    for (const z of g.zombies.values()) {
      if (z.dead || !this.near(z.x, z.y, 620)) continue;
      const tall = z._tall ?? 34;
      if (z.row[5] === 2) { fx.sparks(z.x, z.y, 3.4, FIRE, { z: tall, v: 80, up: 130, life: 0.34 }); fx.embers(z.x, z.y, 0.8, 8, { z: tall - 6, up: 60, wait: 0 }); } // a burning fuse
      if (z._fire > t) { fx.embers(z.x, z.y, 0.7, 9, { z: rnd(6, tall), up: 66, wait: 0.05, life: 0.8 }); if ((n + z.row[0]) % 4 === 0) fx.puff(z.x, z.y, { kind: 'smoke', s: 0.4, z: tall, vz: 34, a: 0.55 }); }
      if (z._fury > t && (n + z.row[0]) % 5 === 0) fx.puff(z.x, z.y, { kind: 'snow', s: 0.26, z: tall, vz: 40, vx: rnd(-16, 16), life: 0.4, a: 0.75 }); // steaming with rage
      if (z._volt > t && (n + z.row[0]) % 2 === 0) { const a = rnd(0, TAU); fx.add('bolt', z.x, z.y - rnd(6, tall), 0.12, { x2: z.x + Math.cos(a) * 17, y2: z.y - rnd(4, tall), color: VOLT, w: 0.42, arms: 0 }); }
    }
    const c = this.combo, me = this.me;
    if (c.n >= 5 && t - c.at < 2.5 && me?.state === 0) fx.embers(me.x, me.y, 1.6 + c.n * 0.06, 15, { color: c.color, up: 78, life: 0.75, z: 0, wait: 0.1 });
    if (n % 4 === 0) for (const b of g.cw.buildings.values()) { // close to falling: it burns
      if (b.hp > b.mx * 0.33 || !BUILDINGS[b.type].blocks || !this.near(b.x, b.y, 620)) continue;
      fx.embers(b.x, b.y, 1.2, 14, { z: 14, up: 60 });
      if (TECH.has(b.type) || BUILDINGS[b.type].turret) fx.sparks(b.x + rnd(-10, 10), b.y, 2, ['#ffffff', VOLT], { z: 18, v: 120, up: 120, life: 0.3 });
    }
    if (n % 6 === 0 && Math.random() < fx.q) { // a leaf comes down somewhere
      const l = this.r.drawList, it = l[(Math.random() * l.length) | 0];
      const falls = it?._k === 4 ? this.style.falls[it.tree] : null;
      if (falls === 'snow') fx.puff(it.x + rnd(-20, 20), it.y + 4, { kind: 'snow', s: rnd(0.2, 0.34), z: rnd(30, 52), vz: -34, life: 0.9, a: 0.9 }); // a branch lets go of its snow
      else if (falls) this._leaves(it.x, it.y - 20, 1.2, this.style.leaves[it.tree], 26);
    }
  }

  _bosses(t) {
    const g = this.g;
    for (const z of g.zombies.values()) {
      if (z.row[1] !== 4 || z.dead) continue;
      const v = (z.row[7] ?? 0) % BOSS.length, st = z.row[5], seen = g.camera.sees(z.x, z.y, 0), id = z.row[0];
      if (z._fxSt !== st) { // it starts something new
        if (st === 4) { this.a.at('charge', z.x, z.y); if (seen) { this.fx.add('streak', z.x, z.y, 0.8, { a: z.aim, len: 60, ent: z }); this.fx.dust(z.x, z.y, 50); } }
        z._fxSt = st;
      }
      if (!seen) continue;
      if (!this.met.has(id)) { this.met.add(id); bossEnters(this, z, v); }
      const moved = Math.hypot(z.x - (z._bx ?? z.x), z.y - (z._by ?? z.y));
      if (z._bx === undefined || moved > 0) { z._bx = z.x; z._by = z.y; }
      z._speed = (z._speed ?? 0) * 0.9 + moved * 0.1; // smoothed
      z._walks = st !== 6 && z._speed > 0.15;
      const foot = (z._g ?? 0) > 0.5;
      if (z._walks && foot !== z._foot && st !== 5) { z._foot = foot; bossStep(this, z, v); }
      if (st === 4 && !this.fx.low && t - (z._dustT ?? 0) > 0.05) { z._dustT = t; this.fx.puff(z.x + rnd(-18, 18), z.y + rnd(-6, 8), { s: rnd(0.8, 1.2), z: 3, life: 0.7 }); }
      if (z._pulse === this.beat) continue;
      z._pulse = this.beat;
      bossAura(this, z, v);
      if (st === 7) for (let i = 0; i < 2; i++) { const a = rnd(0, TAU), r = rnd(70, 130); this.fx.add('bolt', z.x + Math.cos(a) * r, z.y + Math.sin(a) * r * SEEN_DEPTH, 0.16, { x2: z.x + rnd(-8, 8), y2: z.y - rnd(30, 60), color: VOLT, w: 0.8, arms: 1 }); } // gathering lightning
    }
  }

  /** Everything that moves or covers the view calms down again. */
  _feel(dt, t) {
    const L = this.look;
    let dx = 0, dy = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.9);
      const m = this.shake * this.shake * 10.5;
      dx = (Math.sin(t * 53.1) + 0.45 * Math.sin(t * 97.3 + 1)) * m; dy = (Math.cos(t * 41.7) + 0.45 * Math.cos(t * 83.9 + 2)) * m;
    }
    if (this.kx || this.ky) { // recoil springs back quickly
      const k = Math.exp(-dt * 16);
      this.kx *= k; this.ky *= k;
      if (Math.abs(this.kx) + Math.abs(this.ky) < 0.05) this.kx = this.ky = 0;
      dx += this.kx; dy += this.ky;
    }
    this.lean = this.lean > 0.0008 ? this.lean * Math.exp(-dt * 8) : 0;
    this.dx = dx; this.dy = dy; this.scale = 1 + this.lean;
    L.hurt = Math.max(0, L.hurt - dt * 2.2);
    L.flash = L.flash > 0.01 ? L.flash * Math.exp(-dt * 9) : 0;
    L.rim = L.rim > 0.01 ? L.rim * Math.exp(-dt * 2.6) : 0;
  }
}

/** Is it built of wood, stone, metal, or full of electronics? */
const soundOf = (b, mat) => (BUILDINGS[b.type].turret ? 'build_gun' : TECH.has(b.type) ? 'build_tech' : `build_${mat}`);

/** How each special move looks where it is used (a mini turret comes down in front of its owner: that is enough). */
const MOVE_SOUND = { medic: 'mv_heal', engineer: 'mv_turret', tank: 'mv_shield', soldier: 'mv_rage', demolisher: 'throw' };
const MOVES = {
  medic(m, x, y, who) {
    m.fx.pillar(x, y, '#8dffb0', { h: 170, w: 44, ttl: 1.1, stars: 12, rays: 70, ring: 0 });
    m.fx.add('wave', x, y, 0.55, { r: (m.g.stays.reach(who?.id) || CLASSES.medic.move.radius) * 1.05, color: '#c9ffdc' });
    m.light(x, y, 260, '#7dffa8', 1);
  },
  tank(m, x, y, who, { r }) { // r: it starts with a shockwave that goes this far
    m.fx.add('wave', x, y, r ? 0.5 : 0.45, { r: r ? r * 1.15 : 110, color: '#cfe8ff' });
    if (r) { m.fx.add('wave', x, y, 0.7, { r, color: '#8fd0ff' }); m.fx.dust(x, y, 80, { ttl: 0.9 }); m.shakeAt(x, y, 0.5); }
    m.fx.add('ring', x, y, 0.6, { color: '#4aa3ff', r: CLASSES.tank.move.taunt * 0.75, w: 9 });
    m.fx.dust(x, y, 40, { ttl: 0.7 });
    m.fx.sparks(x, y, 10, ['#ffffff', '#8fd0ff'], { v: 210, up: 150 });
    m.light(x, y, 240, '#8fd0ff', 0.6);
    m.shakeAt(x, y, 0.3);
  },
  soldier(m, x, y) {
    m.fx.add('wave', x, y, 0.4, { r: 86, color: '#ffd0a8' });
    m.fx.add('rays', x, y - 14, 0.8, { color: '#ff5a2a', r: 80 });
    m.fx.add('lamp', x, y, 0.5, { r: 150, color: '#ff4a1f', a: 0.9 });
    m.fx.embers(x, y, 14, 18, { color: '#ff6a2a', up: 110, life: 0.9, wait: 0 });
    m.fx.dust(x, y, 36, { ttl: 0.6 });
    m.light(x, y, 240, '#ff6a3a', 0.6);
    m.shakeAt(x, y, 0.34);
  },
  demolisher(m, x, y, who) { who?.attacked(false); },
};

/** The poison gas hurts: nobody hits you and there is no blood, you gasp for air. */
function choked(m, e, near) {
  const g = m.g, who = g.entities.get(e.p), mine = e.p === g.me, x = who?.x ?? e.x, y = who?.y ?? e.y;
  if (who) who.hurt = 0.14;
  m.fx.add('num', x, y - 12, 0.8, { text: `-${e.d}`, color: '#c6e85a', size: mine ? 17 : 13, tilt: mine ? 0.1 : 0 });
  if (near) m.fx.wisps(x, y - 12, 3, '#d3ec6a', { r: 11, up: 34 });
  if (!mine) return;
  m.look.hurt = Math.min(0.5, m.look.hurt + 0.24); m.look.hurtA = undefined;
  if (g.time - (m._gasp ?? -9) > 0.9) { m._gasp = g.time; m.a.play('hurt', { vol: 0.8 }); if (g.settings.vibrate !== false) navigator.vibrate?.(35); }
}

/** Every message there is, by name: (m, e, near) with e = {x, y, …}; near = close enough to be seen. */
const ON = {
  // ---- fighting ----
  shot(m, e, near) {
    const g = m.g;
    if (e.p === g.me) { // ours: normally on screen since the moment we fired
      if (!g.lc.serverAttack(false)) { const me = m.me; if (me) g.lc.launch(e.w, me.x, me.y, e.a, true); }
      return;
    }
    const who = e.h !== undefined ? g.humanEnts.get(e.h) ?? null : (e.p !== undefined ? g.entities.get(e.p) : null) ?? m.playerAt(e.x, e.y); // (h: a survivor)
    who?.attacked(false);
    m.a.shot(e.w, e.x, e.y);
    if (near) m.muzzle(e.w, e.x, e.y, e.a, who);
  },
  swing(m, e, near) {
    const g = m.g;
    if (e.p === g.me) { if (!g.lc.serverAttack(true)) m.swing(e.a); return; }
    const who = (e.p !== undefined ? g.entities.get(e.p) : null) ?? m.playerAt(e.x, e.y), id = who?.zombie ? 'claws' : who?.weapon ?? 'bat';
    who?.attacked(true);
    m.a.swing(id, e.x, e.y, 0.7);
    if (e.hit) m.a.thwack(id, e.x, e.y, 0.6);
    if (near) m.fx.add('swing', e.x, e.y, 0.24, { a: e.a, ent: who, color: BLADES[id] ?? '#ffdca8' });
  },
  hit: (m, e, near) => m._hit(e, near),
  zdie: (m, e, near) => m._dies(e, near),
  block(m, e, near) { // a shield stopped most of it
    const z = m.g.zombies.get(e.z), a = z ? Math.atan2(e.y - z.y, e.x - z.x) : undefined;
    m.a.at('block', e.x, e.y, 0.9);
    if (!near) return;
    m.fx.add('hit', e.x, e.y, 0.18, { size: 0.9, color: '#e6f0ff' });
    m.fx.sparks(e.x, e.y, 7, ['#ffffff', '#ffe08a'], { a, fan: 1, v: 230 });
    m.fx.add('num', e.x, e.y - 10, 0.5, { text: 'BLOCK', color: '#c7d2de', size: 11 });
  },
  spark(m, e, near) { // someone's shot (or a zombie's) reaches something
    const own = m.mine.findIndex((q) => m.g.time - q.t < 0.5 && Math.hypot(q.x - e.x, q.y - e.y) < 45);
    if (own >= 0) { m.mine.splice(own, 1); return; } // we saw that one the moment it hit
    const acid = m.shotAt(e.x, e.y, 60, (k) => k === 2), ball = !acid && m.shotAt(e.x, e.y, 60, (k) => k > 5), who = m.playerAt(e.x, e.y, 26);
    if (acid) {
      m.a.at('gore', e.x, e.y, 0.5, { rate: 1.2 });
      if (!near) return;
      m.fx.add('goo', e.x, e.y, 0.35, { color: '#9be04a', size: 0.85, row: 0, lift: LIFT });
      m.fx.drops(e.x, e.y, 6, '#9be04a', { v: 90, s: 2 });
      m.fx.add('pool', e.x, e.y + 3, 3.2, { r: 17, color: '#7ed03e', row: e.x & 1 });
      m.light(e.x, e.y, 90, '#7bff5a', 0.4);
    } else if (ball) {
      m.a.at('boom', e.x, e.y, 0.35, { rate: 1.4 });
      if (near) { m.fx.explosion(e.x, e.y, 26); m.light(e.x, e.y, 130, '#ff9a3d', 0.4); }
    } else if (who) {
      m.a.at('imp_flesh', e.x, e.y, 0.6);
      if (near) m.fx.drops(e.x, e.y, 4, m.goo(who), { v: 90, s: 1.7 });
    } else {
      const mat = m.g.cw.stuffAt(e.x, e.y);
      m.a.impact(mat, e.x, e.y, 0.5);
      if (near) m.fx.impact(mat, e.x, e.y);
    }
  },
  boom(m, e, near) { // an exploder, a grenade or rocket, a landmine, or the bomb
    const { x, y, r } = e, fx = m.fx, gone = m.g.cw.gone, z = e.big ? null : m.zombieAt(x, y, 40, 3);
    if (e.big) {
      m.a.at('boom_big', x, y);
      fx.explosion(x, y, r, 'big');
      m.flash('#fff0c8', 0.75);
      m.zoom(0.06);
      if (m.moves) m.shake = 1;
      m.light(x, y, r * 4, '#ffb04a', 1.6);
      m.r.addScorch(x, y, r * 0.75);
      return;
    }
    if (z?.row[5] === 2) { // it was full of goo
      const color = m.goo(z);
      z.dead = true;
      m.a.at('boom_goo', x, y);
      if (!near) return;
      fx.splash(x, y, r, color);
      fx.explosion(x, y, r * 0.55);
      m.r.addRemains(x, y, 3, z);
      for (let i = 0; i < 3; i++) fx.add('pool', x + rnd(-0.6, 0.6) * r, y + rnd(-0.5, 0.5) * r, rnd(3, 5), { r: rnd(12, 20), color, row: i & 1 });
      m.light(x, y, r * 3, '#ff9a3d', 0.5);
    } else {
      const mine = gone?.type === 'landmine' && Math.hypot(gone.x - x, gone.y - y) < 6;
      m.a.at(mine ? 'boom_mine' : 'boom', x, y);
      if (!near) return;
      fx.explosion(x, y, r, mine ? 'mine' : 'fire');
      m.around(x, y, r, (q) => m.ignite(q, 1.8));
      m.light(x, y, r * 3, '#ff9a3d', 0.6);
    }
    m.r.addScorch(x, y, r * 0.75);
    m.shakeAt(x, y, 0.75);
    if (m.near(x, y, 260)) { m.zoom(0.022); m.flash('#ffe6b0', 0.22); }
  },

  // ---- zombies ----
  zatk(m, e, near) {
    const z = m.g.zombies.get(e.z), type = ZOMBIE_BY_ID[z?.row[1]] ?? 'walker', big = type === 'brute' || type === 'boss', a = z?.aim ?? 0, d = ZOMBIES[type].radius + 11;
    const x = e.x + Math.cos(a) * d, y = e.y + Math.sin(a) * d, b = m.g.cw.buildingAt(x, y);
    if (type !== 'raider') m.a.at(big ? 'z_attack_big' : 'z_attack', e.x, e.y, 0.8);
    if (b) m.a.at('z_hit_wall', x, y, big ? 1 : 0.6);
    if (!near) return;
    m.fx.add('slash', x, y, 0.17, { a: a + 1.15, r: big ? 24 : 13, color: '#ffe9c8' });
    if (b && b.type !== 'core') m.fx.impact(m.g.cw.madeOf(b.x, b.y), x, y, a);
    if (big) m.shakeAt(x, y, 0.2);
  },
  zshot(m, e, near) {
    const z = m.g.zombies.get(e.z), c = Math.cos(e.a), s = Math.sin(e.a);
    m.a.at(e.k ? 'shot_spit' : 'shot_rifle', e.x, e.y, e.k ? 0.8 : 0.6, { prio: 4 });
    if (!near) return;
    if (e.k) m.fx.drops(e.x + c * 14, e.y + s * 14, 5, '#9be04a', { a: e.a, v: 130, up: 60, s: 1.9 });
    else m.muzzle('raider', e.x, e.y, e.a, z ?? null);
  },
  scream(m, e, near) {
    const z = m.g.zombies.get(e.z), boss = z?.row[1] === 4, fx = m.fx;
    m.around(e.x, e.y, e.r, (q) => m.enrage(q, 4));
    m.a.at(boss ? 'roar_storm' : 'scream', e.x, e.y);
    for (let i = 0; i < 3; i++) m.later(i * 0.13, () => fx.add('ring', e.x, e.y, 0.7, { color: i & 1 ? '#ff9a9a' : boss ? VOLT : '#fff0d8', r: e.r * (1 - i * 0.16), w: 9 }));
    if (!near) return;
    m.shakeAt(e.x, e.y, boss ? 0.6 : 0.3);
    fx.stars(e.x, e.y - 30, 5, '#fff0d8', { r: 16 });
    if (boss) for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; m.later(0.1 + i * 0.07, () => m.strike(e.x + Math.cos(a) * 60, e.y + Math.sin(a) * 60, 1.2)); } // each brings a runner
  },
  leap(m, e, near) {
    const z = m.g.zombies.get(e.z);
    m.a.at('leap', e.x, e.y);
    if (!near) return;
    m.fx.dust(e.x, e.y, 30, { ttl: 0.6 });
    m.fx.add('streak', e.x, e.y, 0.35, { a: z?.aim ?? 0, len: 34, ent: z ?? null, color: '#d8fff6' });
  },
  fuse(m, e) { m.a.at('fuse', e.x, e.y); m.fx.add('ring', e.x, e.y, 0.8, { color: '#ffb067', r: 46 }); },
  split(m, e, near) {
    m.a.at('gore', e.x, e.y, 1, { rate: 0.85 });
    if (!near) return;
    m.fx.splash(e.x, e.y, 40, '#c765cf');
    m.fx.add('ring', e.x, e.y, 0.5, { color: '#e3a6e8', r: 46 });
  },
  zport(m, e, near) { if (near) m.fx.dust(e.x, e.y, 30, { ttl: 0.6 }); },

  // ---- bosses ----
  boss(m, e) {
    const L = BOSS[(e.v ?? 0) % BOSS.length];
    m.later(1.1, () => { m.a.play(L.roar[0], { take: L.roar[1], vol: 0.8, force: true }); if (m.moves) m.shake = Math.max(m.shake, 0.5); m.rim(L.color, 0.8); });
  },
  windup(m, e) {
    const z = m.g.zombies.get(e.z);
    m.a.at('windup', e.x, e.y);
    if (z) z._marked = m.g.time + 1.05; // the renderer need not draw its own warning
    m.fx.add('mark', e.x, e.y, 1, { r: e.r });
  },
  slam(m, e, near) {
    const { x, y, r } = e, i = m.rocks.findIndex((q) => Math.hypot(q.x - x, q.y - y) < 8), fx = m.fx;
    if (i >= 0) { // a boulder comes down
      m.rocks.splice(i, 1);
      m.a.at('rock_land', x, y);
      if (!near) return;
      fx.add('wave', x, y, 0.4, { r: r * 1.2, color: '#fff0d8' });
      fx.chips(x, y, 'stone', 16, { v: 190, up: 320, s: 1.6 });
      fx.dust(x, y, r, { ttl: 1 });
      m.r.addScorch(x, y, r * 0.7, true);
      m.shakeAt(x, y, 0.6);
      return;
    }
    const z = m.zombieAt(x, y, 70, 4), v = z ? (z.row[7] ?? 0) % BOSS.length : 1, L = BOSS[v];
    m.a.at('slam', x, y);
    if (!near) return;
    fx.add('wave', x, y, 0.5, { r: r * 1.25, color: '#fff0d8' });
    fx.add('ring', x, y, 0.55, { color: L.color, r, w: 13 });
    fx.add('lamp', x, y, 0.6, { r: r * 1.6, color: L.color, a: 0.6 });
    fx.dust(x, y, r, { ttl: 1, from: 0.5 });
    fx.chips(x, y, 'dirt', 18, { v: r * 1.7, up: 320, s: 1.5 });
    if (v === 4 && !fx.low) for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; fx.parts.add('fire', x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.75, { s: rnd(0.45, 0.75), life: rnd(1.2, 2.4), wait: 0.08, low: true, flip: k & 1 }); }
    if (v === 0) fx.wisps(x, y, 6, L.color, { r: r * 0.7 });
    m.light(x, y, r * 2.4, L.light, 0.6);
    m.r.addScorch(x, y, r * 0.8, true);
    m.shakeAt(x, y, 0.9);
    m.zoom(0.03);
  },
  mark(m, e, near) {
    const s = e.t ?? 1, fx = m.fx;
    fx.add('mark', e.x, e.y, s, { r: e.r, b: e.b, color: e.b ? WARN : '#ff7a2e' });
    if (e.b) { // a boulder is thrown
      m.rocks.push({ x: e.x, y: e.y });
      if (m.rocks.length > 12) m.rocks.shift();
      m.a.at('rock_throw', e.sx ?? e.x, e.sy ?? e.y);
      fx.add('boulder', e.x, e.y, s, { sx: e.sx ?? e.x, sy: e.sy ?? e.y });
      return;
    }
    for (let k = 0; k < 6; k++) m.later((k / 6) * s, () => { // the ground trembles where it will come out
      if (!near) return;
      fx.puff(e.x + rnd(-0.5, 0.5) * e.r, e.y + rnd(-0.4, 0.4) * e.r, { s: rnd(0.5, 0.9), z: 2, life: 0.6 });
      fx.chips(e.x + rnd(-0.4, 0.4) * e.r, e.y + rnd(-0.4, 0.4) * e.r, 'dirt', 2, { v: 30, up: 130 });
      m.shakeAt(e.x, e.y, 0.12 + k * 0.05);
    });
  },
  /** A Frostbiter bursts: splinters of ice, and a ring of cold. */
  frostburst(m, e, near) {
    const { x, y, r } = e;
    m.a.at('frostburst', x, y);
    if (!near) return;
    m.fx.ice(x, y, r);
    m.fx.add('wave', x, y, 0.4, { r: r * 1.1, color: '#dff4ff' });
    m.fx.add('ring', x, y, 0.55, { color: ICE, r, w: 10 });
    m.light(x, y, r * 1.8, ICE, 0.7);
    m.shakeAt(x, y, 0.24);
  },
  /** Somebody's legs went cold. */
  chilled(m, e, near) {
    const mine = e.p === m.g.me, who = m.g.entities.get(e.p);
    if (mine) m.a.play('chilled'); else m.a.at('chilled', e.x, e.y, 0.6);
    if (!near) return;
    m.fx.add('ring', e.x, e.y, 0.5, { color: ICE, r: 26, ent: who ?? null });
    m.fx.stars(e.x, e.y, 5, '#dff7ff', { r: 14, up: 34, s: 6 });
    if (mine) m.fx.add('num', e.x, e.y - 24, 1, { text: 'COLD!', color: ICE, under: '#2f6f9a', size: 16, pop: 0.4 });
  },
  /** A Cinder bursts: a ring of fire. (The server sets whoever stands in it on fire.) */
  fireburst(m, e, near) {
    const { x, y, r } = e, fx = m.fx;
    m.a.at('fireburst', x, y);
    if (!near) return;
    fx.add('wave', x, y, 0.4, { r: r * 1.15, color: '#ffd08a' });
    fx.add('ring', x, y, 0.55, { color: '#ff8a2a', r, w: 11 });
    fx.explosion(x, y, r * 0.6);
    fx.embers(x, y, 14, r * 0.7, { up: 90 });
    m.light(x, y, r * 2.4, '#ff8a2a', 0.7);
    m.shakeAt(x, y, 0.3);
  },
  /** Somebody catches fire. A dash puts it out. */
  ignited(m, e, near) {
    const mine = e.p === m.g.me, who = m.g.entities.get(e.p);
    if (mine) m.a.play('ignited'); else m.a.at('ignited', e.x, e.y, 0.6);
    if (!near) return;
    m.fx.add('ring', e.x, e.y, 0.45, { color: '#ff8a2a', r: 28, ent: who ?? null });
    m.fx.embers(e.x, e.y, 9, 12, { up: 70, life: 0.8 });
    m.light(e.x, e.y, 150, '#ff9a3a', 0.4);
    if (mine) m.fx.add('num', e.x, e.y - 24, 1, { text: 'ON FIRE!', color: '#ffb02e', under: '#a8330f', size: 16, pop: 0.4 });
  },
  /** The fire is out: steam. */
  doused(m, e, near) {
    const mine = e.p === m.g.me;
    if (mine) m.a.play('doused'); else m.a.at('doused', e.x, e.y, 0.5);
    if (!near) return;
    for (let i = m.fx._n(4); i > 0; i--) m.fx.puff(e.x + rnd(-12, 12), e.y + rnd(-6, 6), { kind: 'smoke', s: rnd(0.5, 0.8), z: rnd(6, 22), vz: 34, life: rnd(0.6, 0.9), a: 0.8 });
    if (mine) m.fx.add('num', e.x, e.y - 24, 0.9, { text: 'PUT OUT', color: '#dff4ff', under: '#3f6f8a', size: 14 });
  },
  /** A Drowned goes down into the mud. It isn't over yet. */
  fall(m, e, near) {
    m.a.at('mud_fall', e.x, e.y);
    if (!near) return;
    m.fx.drops(e.x, e.y, 9, MUD, { z: 3, a: e.a, fan: 1.2, v: 90, up: 170, s: 2 });
    m.fx.add('ring', e.x, e.y, 0.5, { color: '#a8b46a', r: 30 });
  },
  /** It gets up again. */
  rise(m, e, near) {
    m.a.at('mud_rise', e.x, e.y);
    if (!near) return;
    m.fx.drops(e.x, e.y, 16, MUD, { z: 4, v: 110, up: 260, s: 2.2 });
    m.fx.add('ring', e.x, e.y, 0.5, { color: '#a8b46a', r: 40, w: 8 });
    m.shakeAt(e.x, e.y, 0.14);
  },
  /** A Hazmat's suit gives way: a cloud that stays (the server hurts whoever stands in it). */
  gas(m, e, near) {
    const { x, y, r } = e;
    m.a.at('gas', x, y);
    m.fx.add('gas', x, y, e.t, { r, color: '#b9e03a', keep: true });
    if (!near) return;
    m.fx.gore(x, y, '#b9e03a', { size: 1, power: 0.7 });
    m.light(x, y, r * 1.6, '#b9e03a', 0.8);
  },
  dig(m, e, near) {
    const small = m.g.zombies.get(e.z), light = small && ZOMBIE_BY_ID[small.row[1]] !== 'boss'; // a Burrower makes less fuss than the Gravedigger
    m.a.at('dig', e.x, e.y, light ? 0.55 : 1, light ? { rate: 1.35 } : null);
    if (!near) return;
    if (light) { m.fx.dust(e.x, e.y, 30, { ttl: 0.7 }); m.fx.chips(e.x, e.y, 'dirt', 8, { v: 80, up: 190 }); return; }
    m.fx.dust(e.x, e.y, 62, { ttl: 0.9 });
    m.fx.chips(e.x, e.y, 'dirt', 14, { v: 120, up: 270, s: 1.4 });
    m.shakeAt(e.x, e.y, 0.35);
  },
  erupt(m, e, near) {
    const { x, y, r } = e, fx = m.fx, small = r < 70;
    m.a.at('erupt', x, y, small ? 0.6 : 1, small ? { rate: 1.3 } : null);
    if (!near) return;
    if (small) {
      fx.add('wave', x, y, 0.35, { r: r * 1.2, color: '#ffe0b0' });
      fx.dust(x, y, r, { ttl: 0.8 });
      fx.chips(x, y, 'dirt', 13, { v: 110, up: 300, s: 1.2 });
      m.r.addScorch(x, y, r * 0.7, true);
      m.shakeAt(x, y, 0.35);
      return;
    }
    fx.add('wave', x, y, 0.5, { r: r * 1.35, color: '#ffe0b0' });
    fx.dust(x, y, r * 1.1, { ttl: 1.1, from: 0.35 });
    fx.dust(x, y, r * 0.6, { ttl: 0.8, from: 0.1, lift: 18, down: false });
    fx.chips(x, y, 'dirt', 26, { v: r * 1.8, up: 460, s: 1.8 });
    fx.chips(x, y, 'stone', 8, { v: r * 1.5, up: 420, s: 1.5 });
    m.r.addScorch(x, y, r * 0.85, true);
    m.shakeAt(x, y, 1);
    m.zoom(0.035);
  },
  summon(m, e, near) {
    const { x, y } = e, fx = m.fx, z = m.zombieAt(x, y, 80, 4), color = z ? BOSS[(z.row[7] ?? 0) % BOSS.length].color : VIOLET;
    m.a.at('summon', x, y);
    if (!near) return;
    fx.add('rune', x, y, 1.9, { r: 88, color });
    fx.wisps(x, y, 6, color, { r: 60, up: 60 });
    m.light(x, y, 260, color, 1.2);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU, sx = x + Math.cos(a) * 50, sy = y + Math.sin(a) * 50; m.later(0.06 * i, () => { fx.add('beam', sx, sy, 0.9, { color, h: 90, w: 20 }); fx.chips(sx, sy, 'dirt', 5, { v: 50, up: 190 }); fx.dust(sx, sy, 24, { ttl: 0.7 }); }); }
  },
  firering(m, e, near) {
    const { x, y } = e, fx = m.fx;
    m.a.at('firering', x, y);
    if (!near) return;
    fx.add('wave', x, y, 0.5, { r: 170, color: '#ffd08a' });
    fx.add('ring', x, y, 0.7, { color: '#ff8a2a', r: 150, w: 14 });
    fx.explosion(x, y, 62);
    m.light(x, y, 320, '#ff8a2a', 0.7);
    m.shakeAt(x, y, 0.5);
  },
  novawarn(m, e, near) {
    m.a.at('nova_charge', e.x, e.y);
    m.fx.add('mark', e.x, e.y, e.t ?? 1.4, { r: e.r, i: e.i, color: '#4fc3ff' });
    if (near) m.fx.add('rune', e.x, e.y, (e.t ?? 1.4) + 0.2, { r: e.i ?? 90, color: VOLT, spin: 4 });
  },
  nova(m, e, near) {
    const { x, y } = e, i = e.i ?? 90, fx = m.fx;
    m.a.at('nova', x, y);
    fx.add('nova', x, y, 0.7, { i, r: e.r });
    if (!near) return;
    for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU + rnd(-0.2, 0.2), r = rnd(i, e.r); m.later(k * 0.06, () => m.strike(x + Math.cos(a) * r, y + Math.sin(a) * r, 0.7)); }
    fx.add('lamp', x, y, 0.6, { r: e.r * 1.2, color: '#4fc3ff', a: 0.42 });
    fx.sparks(x, y, 16, ['#ffffff', VOLT], { v: 420, up: 160, s: 1.3 });
    m.light(x, y, e.r * 1.8, VOLT, 0.5);
    m.flash('#bfe9ff', 0.16); // (you have to see where to run)
    m.shakeAt(x, y, 0.9);
    m.zoom(0.03);
  },

  // ---- traps and buildings ----
  spike(m, e, near) {
    m.a.at('spike', e.x, e.y, 0.8);
    if (!near) return;
    const z = m.zombieAt(e.x, e.y, 34);
    m.fx.add('hit', e.x, e.y, 0.18, { size: 0.7, color: '#ffe0b8', lift: 4 });
    if (z) m.fx.drops(z.x, z.y, 4, m.goo(z), { z: 4, v: 60, up: 190, s: 1.8 });
  },
  zap(m, e, near) {
    m.a.at('zap', e.x, e.y, 0.9);
    let n = 0;
    m.around(e.x, e.y, 46, (z) => { m.fry(z, 0.6); if (near && n++ < 3) m.fx.bolt(e.x, e.y, z.x, z.y, { z: 4, z2: 18, w: 0.8, arms: 1 }); });
    if (!near) return;
    m.fx.add('lamp', e.x, e.y, 0.3, { r: 90, color: VOLT, a: 0.7 });
    m.light(e.x, e.y, 130, VOLT, 0.35);
  },
  frost(m, e, near) {
    const { x, y, r } = e, t = m.g.time, b = m.g.cw.buildingAt(x, y);
    m.around(x, y, r + 14, (z) => m.chill(z, 1.35));
    m.a.at('frost', x, y, 0.8);
    if (!near) return;
    if (b && t - (b._iceT ?? -9) < 2.6) { // it goes on every second: not the whole show each time
      m.fx.add('ring', x, y, 0.6, { color: ICE, r });
      m.fx.dust(x, y, r * 0.9, { kind: 'snow', ttl: 0.7, from: 0.45, a: 0.4, k: 0.7 });
      m.fx.stars(x, y, 4, '#dff7ff', { r: r * 0.8, up: 30, s: 6 });
      return;
    }
    if (b) b._iceT = t;
    m.fx.ice(x, y, r);
    m.light(x, y, r * 1.6, ICE, 0.6);
  },
  build(m, e, near) {
    const { x, y } = e, fx = m.fx, b = m.g.cw.buildingAt(x, y);
    if (!b) { // a vehicle, delivered to your feet
      m.a.at('build_tech', x, y);
      fx.pillar(x, y, '#ffffff', { h: 120, w: 54, stars: 12, ring: 64 });
      fx.dust(x, y, 48);
      return;
    }
    const mat = m.g.cw.madeOf(x, y), r = (b.w + b.h) * 11;
    m.a.at(soundOf(b, mat), x, y);
    if (!near) return;
    fx.dust(x, y + 4, r * 1.1, { ttl: 0.6 });
    fx.chips(x, y, mat, 5, { v: 80, up: 170, s: 0.9 });
    fx.add('ring', x, y, 0.4, { color: '#ffffff', r: r * 1.3 });
    fx.stars(x, y, 3, '#fff3c8', { r, s: 6 });
    if (mat === 'metal') fx.sparks(x, y, 7, FIRE, { v: 150, up: 150 });
  },
  star(m, e, near) { // somebody's gun has got one more star
    const who = m.g.entities.get(e.p), x = who?.x ?? e.x, y = who?.y ?? e.y;
    if (e.p === m.g.me) m.a.play('perk');
    m.a.at('upgrade', x, y);
    m.fx.add('num', x, y - 40, 1.3, { text: `${WEAPONS[e.w]?.name ?? ''} ${'★'.repeat(e.n)}`, color: GOLD, under: '#a8690c', size: 14 });
    if (near) m.fx.pillar(x, y, '#ffd86a', { h: 96, w: 40, ttl: 0.9, stars: 5 + e.n * 4, ring: 40 + e.n * 14, rays: e.n === MAX_STARS ? 90 : 0 });
  },
  upgrade(m, e, near) {
    const { x, y } = e, b = m.g.cw.buildingAt(x, y), w = b ? b.w * 15 : 15;
    m.a.at('upgrade', x, y);
    m.fx.add('num', x, y - 14, 1, { text: 'UPGRADED', color: GREEN, under: '#3a9a4a', size: 14 });
    if (!near) return;
    m.fx.pillar(x, y, '#9dff7a', { h: 90, w: w * 1.5, ttl: 0.8, stars: 7, ring: w * 2.6 });
    m.fx.add('better', x, y, 1, { color: '#a6ff7a', w });
  },
  repair(m, e, near) {
    m.a.at('repair', e.x, e.y, 0.9);
    if (!near) return;
    for (let i = m.fx.low ? 2 : 5; i > 0; i--) m.fx.parts.add('plus', e.x + rnd(-18, 18), e.y + rnd(-8, 10), { z: rnd(0, 20), vz: rnd(26, 52), c: '#8df08a', wait: i * 0.06, s: rnd(3.4, 5) });
    m.fx.sparks(e.x, e.y, 5, FIRE, { v: 130, up: 130 });
  },
  bdie(m, e, near) { // it comes down in dust and splinters
    const { x, y } = e, fx = m.fx, cw = m.g.cw, w = e.w ?? 1, gone = cw.gone && Math.hypot(cw.gone.x - x, cw.gone.y - y) < 4 ? cw.gone : cw.buildingAt(x, y), r = 26 + w * 10;
    if (gone?.type === 'core') { m._coreDies(x, y); return; }
    const mat = cw.madeOf(x, y), tech = !!gone && (TECH.has(gone.type) || !!BUILDINGS[gone.type].turret);
    if (gone) m.a.collapse(mat, tech, x, y); else m.a.at('car_break', x, y);
    if (!near) return;
    fx.dust(x, y, r * 1.45, { ttl: 1, from: 0.3 });
    fx.chips(x, y, mat, 9 + w * 5, { v: 150, up: 290, s: 1.3 });
    fx.add('wave', x, y, 0.35, { r: r * 1.4, color: '#fff0d8' });
    if (tech || !gone) { fx.explosion(x, y, r * 1.25); fx.sparks(x, y, 9, ['#ffffff', VOLT], { v: 230, up: 210 }); m.light(x, y, 190, '#ff9a3d', 0.5); } else for (let i = fx._n(2); i > 0; i--) fx.smoke(x + rnd(-12, 12), y, { s: 0.6, wait: rnd(0.1, 0.3), vz: 36, a: 0.6 });
    if (gone) m.r.addRubble(x, y, w > 1, mat);
    m.shakeAt(x, y, 0.5);
  },
  gold(m, e, near) {
    m.a.at('coin', e.x, e.y, 0.7);
    m.fx.add('num', e.x, e.y - 14, 1, { text: `+${e.n}`, color: GOLD, size: 14, icon: 'gold' });
    if (near) for (let i = m.fx._n(Math.min(3, e.n)); i > 0; i--) m.fx.parts.add('icon', e.x, e.y, { an: 'gold', z: 20, vx: rnd(-30, 30), vz: rnd(110, 170), s: 11, life: 0.8, bounce: 0.3 });
  },

  // ---- finding things ----
  gather(m, e, near) {
    const { x, y, res, n } = e, me = m.me, fx = m.fx, mine = me && Math.hypot(me.x - x, me.y - y) < 95 && me.swing > 0;
    m.a.at(RES_SOUND[res] ?? 'chop', x, y, mine ? 1 : 0.6);
    fx.add('num', x, y - 12, 0.9, { text: `+${n}`, color: RES_COLOR[res] ?? '#fff', size: 14, icon: res });
    if (!near) return;
    const back = mine ? Math.atan2(me.y - y, me.x - x) : undefined;
    fx.chips(x, y, RES_CHIPS[res] ?? 'wood', 5, { z: LIFT, a: back, fan: 1, v: 100, up: 170 });
    fx.add('hit', x, y, 0.16, { size: 0.65, color: '#fff3c8' });
    if (res !== 'wood') fx.sparks(x, y, res === 'stone' ? 3 : 7, FIRE, { a: back, fan: 1.1, v: 190 });
    if (mine) {
      m.kick(back, -1.2);
      if (n > 0 && !fx.low) for (let i = Math.min(3, Math.ceil(n / 3)); i > 0; i--) fx.parts.add('icon', x, y, { an: res, z: 22, vx: rnd(-60, 60), vy: rnd(-24, 24), vz: rnd(90, 160), s: 12, life: 0.95, wait: i * 0.05, to: me, got: () => m.a.play('pop', { vol: 0.45 }) });
    }
  },
  loot(m, e, near) {
    const { x, y } = e, fx = m.fx, color = e.rare ? VIOLET : GOLD, mine = e.p === m.g.me, who = m.g.entities.get(e.p);
    if (near) {
      fx.pillar(x, y, color, { h: e.rare ? 190 : 100, w: e.rare ? 46 : 30, ttl: e.rare ? 1.5 : 0.9, stars: e.rare ? 14 : 6, rays: e.rare ? 90 : 0, ring: 44 });
      m.light(x, y, e.rare ? 240 : 150, color, 0.8);
      if (e.wreck) fx.chips(x, y, 'metal', 6, { up: 190 });
    }
    m.a.at(e.rare ? 'loot_rare' : 'loot', x, y, mine ? 1 : 0.4);
    if (!mine) return; // what someone else found is their business
    (e.found ?? []).forEach(([r, n], i) => {
      fx.add('num', x, y - 14 - i * 15, 1.3, { text: `+${n}${RES_COLOR[r] ? '' : ` ${r}`}`, color: RES_COLOR[r] ?? '#c7e0ff', size: 13, icon: RES_COLOR[r] ? r : undefined });
      if (RES_COLOR[r] && !fx.low) for (let k = 0; k < Math.min(3, n); k++) fx.parts.add('icon', x, y, { an: r, z: 16, vx: rnd(-80, 80), vy: rnd(-20, 40), vz: rnd(140, 220), s: 13, life: 1.1, wait: 0.05 * k + 0.08 * i, to: who, got: () => m.a.play('pop', { vol: 0.5 }) });
    });
    if (e.item) m.a.later(0.35, 'pickup', { vol: 0.8 });
  },

  // ---- pets ----
  pet(m, e) { m.g.mates.strike(e); },

  // ---- special moves (healing circles and mini turrets themselves are in Stays) ----
  move(m, e, near) {
    const mine = e.p === m.g.me, who = m.g.entities.get(e.p) ?? null, x = who?.x ?? e.x, y = who?.y ?? e.y, sound = MOVE_SOUND[e.c];
    if (sound) { if (mine) m.a.play(sound); else m.a.at(sound, x, y, 0.8); }
    if (mine && CLASSES[e.c]) m.rim(CLASSES[e.c].tint, 0.55);
    if (near) MOVES[e.c]?.(m, x, y, who, e);
  },
  /** A sticky bomb holds on to something; `t` seconds later it goes off. */
  stick(m, e, near) {
    let pr = null, bd = 90 * 90;
    for (const p of m.g.projectiles.values()) { if (!p.row[6] || p._stuck !== undefined) continue; const d = (p.x - e.x) ** 2 + (p.y - e.y) ** 2; if (d < bd) { bd = d; pr = p; } }
    const on = m.zombieAt(e.x, e.y, 34) ?? m.playerAt(e.x, e.y, 24);
    if (pr) { pr._stuck = m.g.time; pr._fuse = e.t; pr._reach = e.r; pr._high = on ? 17 : 0; }
    m.a.at('stick', e.x, e.y);
    for (let s = 0.12; s < e.t - 0.04; s += Math.max(0.07, 0.27 - s * 0.16)) m.later(s, () => m.a.at('beep', (pr ?? e).x, (pr ?? e).y, 0.55, { rate: 1.15 + 0.35 * (s / e.t) })); // faster and faster
    if (!near) return;
    m.fx.add('ring', e.x, e.y, 0.35, { color: '#d9b8ff', r: 26 });
    m.fx.add('hit', e.x, e.y, 0.18, { size: 0.8, color: '#e8d4ff' });
    if (!on) m.fx.dust(e.x, e.y, 18, { ttl: 0.5 });
  },

  // ---- people ----
  dash(m, e, near) {
    const who = m.g.entities.get(e.p);
    if (who) { who.dashA = e.a; who.dashUntil = m.g.time + 0.3; }
    if (e.p !== m.g.me && near) m.dash(e.x, e.y, e.a, who); // ours was shown when we pressed it
  },
  hurt(m, e, near) {
    if (e.gas) return choked(m, e, near);
    const g = m.g, who = g.entities.get(e.p), mine = e.p === g.me, fx = m.fx, x = who?.x ?? e.x, y = who?.y ?? e.y, z = m.zombieAt(x, y, 62);
    if (who) who.hurt = 0.2;
    fx.add('num', x, y - 12, 0.8, { text: `-${e.d}`, color: '#ff6b6b', size: mine ? 17 : 13, tilt: mine ? 0.1 : 0 });
    if (near) {
      const a = z ? Math.atan2(y - z.y, x - z.x) : undefined;
      if (z) fx.add('slash', x, y, 0.24, { a: rnd(0.4, 1.4), r: 17, color: RED, ent: who });
      if (who?.shield) { fx.add('ring', x, y - 13, 0.3, { color: '#bfe4ff', r: 42 }); fx.sparks(x, y, 7, ['#ffffff', '#8fd0ff'], { a: a === undefined ? a : a + Math.PI, fan: 1, v: 220 }); } else fx.drops(x, y, 5, '#ff4a55', { a, v: 110, s: 1.8 });
    }
    if (who?.shield) m.a.at('block', x, y, 0.8);
    if (!mine) return;
    m.look.hurt = Math.min(0.85, m.look.hurt + 0.4 + Math.min(0.2, e.d / 150));
    m.look.hurtA = z ? Math.atan2(z.y - y, z.x - x) : undefined; // the side it came from
    m.shakeAt(x, y, 0.32);
    m.a.play('hurt');
    if (g.settings.vibrate !== false) navigator.vibrate?.(35);
  },
  down(m, e, near) {
    m.fx.add('ring', e.x, e.y, 0.9, { color: RED, r: 60, w: 10 });
    if (e.p === m.g.me) { m.a.play('down'); m.look.hurt = 1; m.look.hurtA = undefined; m.zoom(0.04); } else m.a.at('down', e.x, e.y, 0.9);
    if (near) m.fx.dust(e.x, e.y, 30);
  },
  die(m, e, near) {
    m.fx.add('disc', e.x, e.y, 0.7, { color: RED, r: 44 });
    if (e.p === m.g.me) { m.look.hurt = 1; m.look.hurtA = undefined; }
    m.a.at('down', e.x, e.y, e.p === m.g.me ? 1 : 0.7, { rate: 0.8 });
    if (!near) return;
    m.fx.gore(e.x, e.y, '#ff4a55', { size: 1.1, power: 0.9 });
    m.fx.wisps(e.x, e.y, 5, '#e8f4ff', { r: 10, up: 74 });
  },
  respawn(m, e) {
    m.fx.pillar(e.x, e.y, '#8dffb0', { h: 230, w: 40, ttl: 1.2, stars: 12, rays: 60 });
    m.light(e.x, e.y, 220, '#8dffb0', 1);
    if (e.p === m.g.me) m.a.play('respawn'); else m.a.at('respawn', e.x, e.y, 0.6);
  },
  revive(m, e) {
    m.fx.pillar(e.x, e.y, '#8df08a', { h: 160, w: 36, ttl: 1.1, stars: 8 });
    for (let i = m.fx.low ? 2 : 6; i > 0; i--) m.fx.parts.add('plus', e.x + rnd(-16, 16), e.y + rnd(-6, 8), { z: rnd(0, 24), vz: rnd(30, 60), c: '#8df08a', wait: i * 0.07 });
    m.fx.add('num', e.x, e.y - 18, 1.1, { text: 'REVIVED', color: GREEN, under: '#3a9a4a', size: 16, pop: 0.4 });
    m.a.at('revive', e.x, e.y, 1);
  },
  level(m, e, near) {
    const mine = e.p === m.g.me, who = m.g.entities.get(e.p);
    if (near) {
      m.fx.pillar(e.x, e.y, GOLD, { h: 190, w: 42, ttl: 1.4, stars: 14, rays: 84, ring: 66 });
      m.fx.add('better', e.x, e.y, 1.1, { color: GOLD, w: 16, h: 60 });
      m.light(e.x, e.y, 260, '#ffe08a', 1.1);
    }
    if (!mine) { m.a.at('level', e.x, e.y, 0.35); return; }
    m.fx.add('num', e.x, e.y - 20, 1.6, { text: `LEVEL ${e.l}!`, color: GOLD, under: '#ff9a2e', size: 22, pop: 0.6, tilt: 0.08 });
    m.fx.confetti(who?.x ?? e.x, who?.y ?? e.y, 16);
    m.rim(GOLD, 0.5);
    m.a.play('level');
  },
  skill(m, e, near) { if (near) m.fx.pillar(e.x, e.y, '#f5c23a', { h: 150, w: 34, stars: 12, rays: 60 }); if (e.p !== m.g.me) m.a.at('perk', e.x, e.y, 0.3); },
  infect(m, e, near) {
    m.fx.add('ring', e.x, e.y, 0.7, { color: '#8fdc5a', r: 42 });
    if (near && !m.fx.low) for (let i = 0; i < 8; i++) m.fx.parts.add('bubble', e.x + rnd(-14, 14), e.y + rnd(-6, 6), { z: rnd(4, 30), vz: rnd(26, 54), sway: 16, c: '#a6ff6a', s: rnd(1.8, 4), wait: rnd(0, 0.4) });
    if (e.p !== m.g.me) m.a.at('bitten', e.x, e.y, 0.5);
  },
  trade(m, e, near) { // two people have swapped things: they fly over, both ways
    const both = [e.p, e.q].map((id) => m.g.entities.get(id));
    m.a.at('deal', e.x, e.y, both.some((p) => p?.id === m.g.me) ? 1 : 0.5);
    if (!near) return;
    for (const [i, from] of both.entries()) {
      const to = both[1 - i];
      if (!from || !to) continue;
      m.fx.add('ring', from.x, from.y, 0.5, { color: GOLD, r: 30 });
      for (let k = m.fx.low ? 1 : 3; k > 0; k--) m.fx.parts.add('icon', from.x + rnd(-6, 6), from.y, { an: ['wood', 'iron', 'ammo_rifle', 'gold', 'antidote', 'stone'][i * 3 + k - 1], s: 13, z: 26, vz: rnd(120, 170), vx: rnd(-20, 20), g: 300, life: 1.5, wait: k * 0.09, to });
    }
  },
  cure(m, e) {
    m.fx.pillar(e.x, e.y, VOLT, { h: 150, w: 34, stars: 10 });
    m.fx.add('num', e.x, e.y - 18, 1.1, { text: 'CURED', color: VOLT, size: 16, pop: 0.4 });
    m.a.at('heal', e.x, e.y, 0.9);
  },
  turn(m, e, near) {
    m.a.at('turn', e.x, e.y);
    if (!near) return;
    m.fx.splash(e.x, e.y, 46, '#7bc043');
    m.fx.add('rune', e.x, e.y, 1.3, { r: 60, color: '#8fdc5a' });
    m.fx.dust(e.x, e.y, 40, { kind: 'smoke', ttl: 0.9 });
    m.light(e.x, e.y, 200, '#8eff5a', 0.8);
    m.shakeAt(e.x, e.y, 0.45);
  },
  vehicle(m, e, near) {
    m.a.at(e.on ? 'car_start' : 'car_off', e.x, e.y, 0.8);
    if (near) m.fx.dust(e.x, e.y, 34, { ttl: 0.6 });
  },
  ram(m, e, near) {
    const z = m.g.zombies.get(e.z);
    m.a.at('ram', e.x, e.y);
    if (!near) return;
    m.fx.add('pow', e.x, e.y - LIFT, 0.12, { r: 22, color: '#fff3a8' });
    if (z) m.fx.gore(e.x, e.y, m.goo(z), { size: 0.9, power: 0.7 });
    m.shakeAt(e.x, e.y, 0.3);
  },
  hhurt(m, e, near) { const h = m.g.humanEnts.get(e.h); if (h) h.hurt = 0.2; if (near) m.fx.drops(e.x, e.y, 3, '#ff4a55', { s: 1.6 }); },
  hdie(m, e, near) {
    m.a.at('down', e.x, e.y, 0.7);
    m.fx.add('disc', e.x, e.y, 0.6, { color: VOLT, r: 40 });
    if (near) m.fx.wisps(e.x, e.y, 5, '#dff4ff', { r: 10, up: 74 });
  },

  // ---- the bomb ----
  plant(m, e) { m.a.at('plant', e.x, e.y); m.fx.add('ring', e.x, e.y, 0.9, { color: RED, r: 90, w: 12 }); m.fx.add('lamp', e.x, e.y, 0.9, { r: 150, color: RED, a: 0.7 }); m.rim(RED, 0.6); },
  defuse(m, e) {
    m.a.at('defuse', e.x, e.y);
    m.fx.pillar(e.x, e.y, VOLT, { h: 170, w: 40, stars: 14, rays: 70, ring: 80 });
    m.fx.add('num', e.x, e.y - 18, 1.3, { text: 'DEFUSED', color: VOLT, under: '#2f7fd8', size: 18, pop: 0.5 });
  },
};

/** The messages that have a look (for the tests). */
export const KNOWN = Object.keys(ON);
