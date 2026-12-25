import { WEAPONS, ZOMBIE_BY_ID, BUILDINGS, TERRAIN, TILE_SIZE, EVENTS, insideHouse, isBossWave, isBigBossWave, gestureTime } from '@zd/shared';

/** The sound of a shot from each weapon (flames are a loop). */
const SHOT = { pistol: 'shot_pistol', smg: 'shot_smg', shotgun: 'shot_shotgun', assault_rifle: 'shot_rifle', sniper_rifle: 'shot_sniper', crossbow: 'shot_bow', rocket_launcher: 'shot_rocket', grenade: 'throw' };
const TURRET = { basic_turret: 'shot_turret', machine_gun_turret: 'shot_mg', sniper_turret: 'shot_sniper' };
const BLADE = new Set(['axe', 'machete', 'claws', 'pickaxe']); // the rest of what you swing is blunt
/** Working the gun after a shot: seconds later, sound, loudness. */
const AFTER = { shotgun: [0.3, 'pump', 0.75], sniper_rifle: [0.42, 'rack', 0.8], crossbow: [0.34, 'string', 0.7] };
/** Reloading: [share of the reload time, sound]... and the last click, when the gun is ready. */
const RELOAD = {
  def: [[0.05, 'mag_out'], [0.55, 'mag_in']], shotgun: [[0.08, 'shell_in'], [0.28, 'shell_in'], [0.48, 'shell_in'], [0.68, 'shell_in']],
  crossbow: [[0.12, 'string'], [0.6, 'shell_in']], grenade: [], rocket_launcher: [[0.1, 'mag_out'], [0.62, 'mag_in']], flamethrower: [[0.05, 'mag_out'], [0.6, 'mag_in']],
};
const READY = { shotgun: 'pump', crossbow: 'rack', grenade: 'equip', flamethrower: 'flame_on' };
const HIT = { wood: 'hit_wood', stone: 'hit_stone', metal: 'hit_metalwall' };
const FALL = { wood: 'fall_wood', stone: 'fall_stone', metal: 'fall_metal' };
const IMPACT = { flesh: 'imp_flesh', wood: 'imp_wood', stone: 'imp_stone', metal: 'imp_metal', dirt: 'imp_dirt' };
const PACKS = ['game', 'ui', 'world', 'jingles', 'pets', 'moves', 'emotes'];
const WADE = { water: 'step_water', bog: 'step_wade' }; // by what is in the pond
const EARSHOT = 460; // how far the music of a dance carries

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * The sound of one match, on top of the app's audio engine: which music fits the moment, the voices of the
 * horde, footsteps, engines, fire, the weather, and the sounds that go with your gun. Single events (an
 * explosion, a level up …) are played by MatchFx, next to what they look like.
 */
export class MatchAudio {
  constructor(engine, game) {
    this.e = engine;
    this.g = game;
    this.pvp = game.init.mode === 'bomb' || game.init.mode === 'brawl'; // no waves here
    this.queue = []; // sounds that come a moment later: {t, name, o, tag}
    this.near = this.mid = this.far = 0; // zombies around the listener
    this.heat = 0; // how hot the fight is, 0..1
    this.hold = 0; // a jingle decides about the music until then
    this.src = {}; // the nearest generator, fire …: looked up a few times a second
    this.dance = 0; // how loud the music somebody dances to is, 0..1
    this.gestures = new Map(); // player -> {move, voice, until}: what their hands are being heard doing
    this._scanT = 0; this._voiceT = 2; this._alarmT = 0;
    this.style = game.renderer.style; // the sound of this world: steps, air and the music between the waves
    this.quiet = this.style.music ?? 'calm';
    engine.preload([...PACKS, this.style.pack].filter(Boolean), 1);
    engine.preload(this.pvp ? ['mus_versus', 'mus_boss'] : [`mus_${this.quiet}`, 'mus_battle', 'mus_battle_hot'], 3);
    engine.preload([this.style.amb, 'horde', 'heartbeat', 'fire', 'hum', this.style.ambNight, 'engine_car', 'engine_moto', 'flame', ...(game.map.heli ? ['heli', 'fumes'] : [])], 6);
  }

  // ---- playing ------------------------------------------------------------------------------------------
  /** Right here, for you only (your gun, your screen). Also understands the names LocalCombat uses. */
  play(name, o) {
    if (name === 'reload') this._reload();
    else if (name === 'reloaded') { this._cancel('gun'); this.e.play(READY[this.g.you?.cur] ?? 'rack', { vol: 0.8 }); } else return this.e.play(name, o);
    return null;
  }

  /** Somewhere in the world. */
  at(name, x, y, vol = 1, o = null) { return this.e.play(name, o ? { x, y, vol, ...o } : { x, y, vol }); }

  /** In a moment. `tag`: so that it can be called off. */
  later(s, name, o = null, tag = '') { this.queue.push({ t: this.g.time + s, name, o, tag }); }
  _cancel(tag) { for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].tag === tag) this.queue.splice(i, 1); }

  // ---- guns ----------------------------------------------------------------------------------------------
  /** Your own shot: loud and in the middle, then the gun being worked and the shell landing. */
  myShot(id) {
    const g = this.g, last = (g.lc.mag.get(id) ?? 1) <= 0;
    this._cancel('gun');
    if (id === 'flamethrower') { if (!(g.time - (this._flameT ?? -9) < 0.3)) this.e.play('flame_on', { vol: 0.7 }); this._flameT = g.time; return; }
    if (id === 'grenade') this.e.play('pin', { vol: 0.5 });
    this.e.play(SHOT[id] ?? 'shot_pistol', { cat: 'me', prio: 8 });
    const a = AFTER[id];
    if (a && !last) this.later(a[0], a[1], { vol: a[2] }, 'gun');
    if (id === 'shotgun') this.later(0.62, 'shell_drop', { vol: 0.5 });
    else if (id === 'pistol' || id === 'sniper_rifle' || ((id === 'smg' || id === 'assault_rifle') && Math.random() < 0.3)) this.later(rnd(0.4, 0.5), 'casing', { vol: 0.4, pan: rnd(0.1, 0.4) });
  }

  /** Someone else's shot. */
  shot(id, x, y) { const n = SHOT[id]; if (n) this.at(n, x, y, 0.75, { prio: 4 }); }
  turret(type, x, y) { const n = TURRET[type]; if (n) this.at(n, x, y, type === 'sniper_turret' ? 0.6 : 0.7, { cat: 'turret', prio: 3 }); }
  swing(id, x, y, vol = 1) { this.at(BLADE.has(id) ? 'swing_blade' : 'swing_club', x, y, vol); }
  thwack(id, x, y, vol = 1) { this.at(id === 'crowbar' ? 'hit_metal' : BLADE.has(id) ? 'hit_blade' : 'hit_club', x, y, vol); }
  impact(what, x, y, vol = 1) {
    this.at(IMPACT[what] ?? 'imp_dirt', x, y, vol);
    if ((what === 'metal' || what === 'stone') && Math.random() < 0.3) this.at('ricochet', x, y, vol * 0.7);
  }

  _reload() {
    const g = this.g, id = g.you?.cur, plan = RELOAD[id] ?? RELOAD.def, dur = g.you?.rd || WEAPONS[id]?.reload || 1.5;
    this._cancel('gun');
    for (const [k, name] of plan) this.later(k * dur, name, { vol: 0.75 }, 'gun');
  }

  /** You put the gun away in the middle of it. */
  switched() { this._cancel('gun'); this.e.play('equip', { vol: 0.8 }); }

  // ---- emotes ----------------------------------------------------------------------------------------------
  /** Somebody waves, laughs, claps … (a dance has music instead: see _dances). */
  emote(p) {
    const move = p.move, { e } = move;
    if (e.beats) return;
    const voice = this.at(`em_${e.tune}`, p.x, p.y, p.id === this.g.me ? 0.9 : 0.75);
    if (voice) this.gestures.set(p, { move, voice, until: this.g.time + gestureTime(e) - 0.2 });
  }

  /** The music of whoever dances: yours, or that of the nearest dancer. It is as far along as their steps are. */
  _dances(dt) {
    const g = this.g, e = this.e, fight = g.wave?.ph === 1;
    for (const [p, s] of this.gestures) { // whoever stops in the middle of it is not heard to the end
      if (g.time > s.until) this.gestures.delete(p); else if (p.move !== s.move) { e.stop(s.voice); this.gestures.delete(p); }
    }
    let who = null, best = EARSHOT, want = 0;
    for (const p of g.entities.values()) {
      if (!p.move?.e.beats || p.state !== 0) continue;
      const d = p.id === g.me ? -1 : Math.hypot(p.x - e.lx, p.y - e.ly) - (p === this._dj ? 70 : 0); // (it does not jump to and fro between two of them)
      if (d < best) { best = d; who = p; }
    }
    this._dj = who;
    if (who && e.musicOn) {
      const { tune } = who.move.e, mine = who.id === g.me;
      want = mine ? 1 : (1 - Math.max(0, best) / EARSHOT) ** 0.8 * (fight ? 0.45 : 0.85);
      e.dance('dance', tune, g.emotes.clock, { vol: want, ...(mine ? {} : { pan: clamp((who.x - e.lx) / 560, -1, 1) * 0.6 }) });
    }
    this.dance += (want - this.dance) * (1 - Math.exp(-dt * 5));
  }

  // ---- buildings -------------------------------------------------------------------------------------------
  /** A building changed (`e`, before the change is applied to `b`): it was hit, or its door moved. */
  building(b, e) {
    if (e.open !== b.open) this.at(e.open ? 'gate_open' : 'gate_close', b.x, b.y, 0.7);
    if (e.hp >= b.hp) return;
    if (b.type === 'core' && b.team === this.g.myTeam) { this.at('core_hit', b.x, b.y, 1); return; }
    if (this.g.time - (b._sndT ?? -9) < 0.16) return;
    b._sndT = this.g.time;
    this.at(HIT[this.g.cw.madeOf(b.x, b.y)] ?? 'hit_wood', b.x, b.y, 0.85);
  }

  collapse(mat, tech, x, y) { this.at(tech ? 'fall_tech' : FALL[mat] ?? 'fall_metal', x, y); }

  // ---- music -----------------------------------------------------------------------------------------------
  /** A jingle, and the track that comes in on its last beat (null: none for now). */
  jingle(name, track, hold = 3) {
    this.hold = this.g.time + hold;
    this.e.jingle(name, track);
  }

  waveStarts(boss, big) {
    if (this.pvp) return;
    this.jingle(big ? 'j_bigboss' : boss ? 'j_boss' : 'j_wave', big ? 'bigboss' : boss ? 'boss' : 'battle');
  }

  waveCleared(boss) { this.jingle(boss ? 'j_bossdown' : 'j_clear', this.quiet); }

  over(won) {
    this._cancel('gun');
    this.jingle(won ? 'j_win' : 'j_lose', null, 1e9);
    this.after = this.g.time + 8.5; // then something quiet while everyone reads the scoreboard
  }

  /** You watch the others now: the music of the match is back. */
  goOn() { this.hold = 0; }

  /** Which track fits right now. */
  _track() {
    const g = this.g, w = g.wave;
    if (this.pvp) return g.modeInfo?.b === 'planted' ? 'boss' : 'versus';
    if (w?.ph !== 1) return this.quiet;
    return w.boss ? (isBigBossWave(w.n) ? 'bigboss' : 'boss') : 'battle';
  }

  _music(dt) {
    const g = this.g, w = g.wave;
    if (g.ended) { if (g.time > this.after) { this.after = Infinity; this.e.level(0.6); this.e.music(this.quiet, { fade: 2.5 }); } return; }
    if (g.time >= this.hold) this.e.music(this._track());
    // the fight sets how much of the battle track is heard
    const hp = g.you?.st === 0 ? g.you.hp / (g.you.maxHp || 100) : 1;
    const want = clamp((this.near * 1.6 + this.mid * 0.8 + this.far * 0.25) / 20 + (hp < 0.4 ? 0.3 : 0), 0, 1);
    this.heat += (want - this.heat) * (1 - Math.exp(-dt * (want > this.heat ? 0.9 : 0.35)));
    this.e.intensity(smooth(clamp((this.heat - 0.15) / 0.6, 0, 1)));
    // holding its breath before a wave, and while somebody dances to something else
    this.e.level((!this.pvp && w?.ph === 0 && w.t > 0 && w.t <= 10 ? 0.45 : 1) * (1 - 0.88 * this.dance));
    if (!w || this.pvp || this._ahead === w.n) return;
    this._ahead = w.n; // boss tracks are fetched while the wave before is still going on
    const every = EVENTS[g.init.special?.id]?.bossEvery, boss = [w.n, w.n + 1].find((n) => isBossWave(n, every));
    const track = boss === undefined ? null : isBigBossWave(boss) ? 'bigboss' : 'boss';
    this.e.keepOnly(track ? [this.quiet, 'battle', track] : [this.quiet, 'battle']);
    if (track) this.e.preload([`mus_${track}`], 4);
  }

  // ---- the world around you ----------------------------------------------------------------------------------
  /** Once per frame, with the camera where it will be drawn. */
  frame(dt) {
    const g = this.g, e = this.e, t = g.time, cam = g.camera;
    e.listen(cam.x, cam.y);
    for (let i = this.queue.length - 1; i >= 0; i--) { const q = this.queue[i]; if (t >= q.t) { this.queue.splice(i, 1); e.play(q.name, q.o ?? undefined); } }
    this._scanT -= dt;
    if (this._scanT <= 0) { this._scanT = 0.2; this._scan(); }
    this._music(dt);
    if (!g.ended) { this._voices(dt); this._people(dt); this._loops(dt); this._dances(dt); this._body(dt); } else if (g.heli.eye) g.heli.sound(this.e); // (it flies off with the last of you)
    e.update();
  }

  /** Who and what is around: zombies by distance, the nearest fire and generator. */
  _scan() {
    const g = this.g, { x: lx, y: ly } = g.camera;
    let near = 0, mid = 0, far = 0, n = 0, who = null;
    for (const z of g.zombies.values()) {
      if (z.dead) continue;
      const d = Math.hypot(z.x - lx, z.y - ly);
      if (d > 1200) continue;
      if (d < 260) near++; else if (d < 560) mid++; else far++;
      if (d < 620 && z.row[5] !== 6 && Math.random() * ++n < 1) who = z; // any of them, each as likely
    }
    this.near = near; this.mid = mid; this.far = far; this.who = who;
    let hum = null, hd = 420, fire = null, fd = 520;
    for (const b of g.cw.buildings.values()) {
      const d = Math.hypot(b.x - lx, b.y - ly);
      if (b.type === 'generator' && d < hd) { hd = d; hum = b; }
      if (BUILDINGS[b.type].blocks && b.hp < b.mx * 0.33 && d < fd) { fd = d; fire = b; }
    }
    this.src.hum = hum; this.src.fire = fire;
  }

  /** Groans from the horde: now and then one of those near you says something. */
  _voices(dt) {
    this._voiceT -= dt;
    if (this._voiceT > 0) return;
    const n = this.near + this.mid, z = this.who;
    this._voiceT = rnd(0.7, 1.9) / (1 + Math.min(n, 30) * 0.16);
    if (!z || z.dead) return;
    const type = ZOMBIE_BY_ID[z.row[1]] ?? 'walker';
    if (type === 'boss') { this.at('z_brute', z.x, z.y, 1, { rate: 0.62, prio: 3 }); return; }
    if (type === 'raider' && Math.random() < 0.5) return;
    this.at(`z_${type}`, z.x, z.y, rnd(0.6, 1));
  }

  /** Footsteps of everyone, by what they walk on, and the engines of what they drive. */
  _people(dt) {
    const g = this.g;
    for (const p of g.drawPlayers) {
      if (p.vehicle && p.state === 0 && !p.seated) { this._engine(p, dt); continue; }
      p._rpm = 0;
      this._feet(p, p.id === g.me ? 0.3 : 0.34);
    }
    for (const h of g.humans) this._feet(h, 0.3);
  }

  _feet(p, vol) {
    if (!p.moving || p.seated || p.state !== 0) { p._foot = -1; return; }
    const f = Math.floor(p.gait * 2 + 0.3) & 1;
    if (f === p._foot) return;
    const first = p._foot === -1 || p._foot === undefined;
    p._foot = f;
    if (first) return;
    const what = this.ground(p.x, p.y);
    this.at(what, p.x, p.y, vol);
    this.g.fx?.step(p, what);
    if (!this._inBush(p.x, p.y)) return;
    this.at('forage', p.x, p.y, vol * 1.5);
    this.g.fx?.step(p, 'bush');
  }

  _inBush(x, y) {
    let bush = false;
    this.g.cw.decor.query(x - 13, y - 13, x + 13, y + 13, (o) => { bush ||= o.kind === 'bush' && Math.hypot(o.x - x, o.y - y) < 21; });
    return bush;
  }

  /** What you step on at (x, y). */
  ground(x, y) {
    const map = this.g.map, st = this.style, soil = this.g.renderer.ground;
    for (const h of map.houses ?? []) if (insideHouse(h, x, y)) return 'step_wood';
    if (WADE[st.pond] && soil.pondAt(x, y)) return WADE[st.pond];
    if (st.stepRoad && soil.paved(x, y)) return st.stepRoad;
    return map.tiles[Math.floor(y / TILE_SIZE) * map.n + Math.floor(x / TILE_SIZE)] === TERRAIN.DIRT ? st.stepRoad ?? 'step_dirt' : st.step;
  }

  _engine(p, dt) {
    const car = p.vehicle === 2, v = Math.min(1, Math.hypot(p.x - (p._ex ?? p.x), p.y - (p._ey ?? p.y)) / Math.max(dt, 0.001) / (car ? 270 : 320));
    p._ex = p.x; p._ey = p.y;
    p._rpm = (p._rpm ?? 0) + (v - (p._rpm ?? 0)) * (1 - Math.exp(-dt * (v > (p._rpm ?? 0) ? 3 : 2)));
    const mine = p.id === this.g.me;
    this.e.keep(`engine${p.id}`, car ? 'engine_car' : 'engine_moto', { x: p.x, y: p.y, vol: (0.3 + 0.55 * p._rpm) * (mine ? 0.8 : 1), rate: 0.78 + 0.8 * p._rpm });
  }

  _loops(dt) {
    const g = this.g, e = this.e, night = g.night, x = { fade: 0.8, bus: 'amb' };
    const rain = g.fx?.rain ?? 0, gale = g.fx?.weather.gale ?? 0, { amb, ambNight } = this.style;
    if (amb === ambNight) e.keep('air', amb, { ...x, vol: 0.62 + 0.75 * gale - 0.2 * rain, rate: 1 + gale * 0.22 }); // wind, all day long; it howls in a storm
    else {
      if (night < 0.98) e.keep('day', amb, { ...x, vol: (1 - night) * (1 - rain * 0.7) * 0.9 });
      if (night > 0.02) e.keep('night', ambNight, { ...x, vol: night * (1 - rain * 0.5) * 0.9 });
    }
    if (rain > 0.02) e.keep('rain', 'amb_rain', { ...x, vol: rain * 0.9 });
    const crowd = clamp((this.near + this.mid * 1.2 + this.far - 5) / 26, 0, 1);
    this._crowd = (this._crowd ?? 0) + (crowd - (this._crowd ?? 0)) * (1 - Math.exp(-dt * 0.8));
    if (this._crowd > 0.03) e.keep('horde', 'horde', { ...x, vol: this._crowd * 0.8 });
    const { hum, fire } = this.src;
    if (hum) e.keep('hum', 'hum', { x: hum.x, y: hum.y, vol: 0.8 });
    g.heli.sound(e);
    if (fire) e.keep('fire', 'fire', { x: fire.x, y: fire.y, vol: 0.8, fade: 0.3 });
    // flames in the air: yours, a teammate's or a turret's sound as one
    let n = 0, fx = 0, fy = 0;
    for (const f of g.lc.tracers) if (f.row[1] === 1 && !f.dead) { n++; fx += f.x; fy += f.y; }
    for (const f of g.projectiles.values()) if (f.row[1] === 1 && f.row[5] !== 1) { n++; fx += f.x; fy += f.y; }
    if (n) e.keep('flame', 'flame', { x: fx / n, y: fy / n, vol: Math.min(1, 0.5 + n * 0.08), fade: 0.06 });
  }

  /** Your heartbeat, the alarm of your crystal, and the beeping of the bomb. */
  _body(dt) {
    const g = this.g, you = g.you, hp = you && you.st === 0 ? you.hp / (you.maxHp || 100) : 1, low = clamp((0.34 - hp) / 0.24, 0, 1);
    if (low > 0) this.e.keep('heart', 'heartbeat', { vol: 0.45 + 0.55 * low, rate: 0.95 + 0.3 * low, fade: 0.2 });
    this.e.muffle(you?.st === 1 ? 0.62 : low * 0.42);
    const m = g.modeInfo;
    if (m?.b === 'planted' && m.bx != null && (this._beepT = (this._beepT ?? 0) - dt) <= 0) { this._beepT = m.t < 10 ? 0.25 : m.t < 20 ? 0.5 : 1; this.at('beep', m.bx, m.by, 0.8, { cat: 'world' }); } // faster and faster
    this._alarmT -= dt;
    if (this._alarmT > 0) return;
    this._alarmT = 0.5;
    for (const b of g.cw.buildings.values()) if (b.type === 'core' && b.team === g.myTeam && b.hp < b.mx * 0.3 && g.wave?.ph === 1) { this.at('core_low', b.x, b.y, 0.8); this._alarmT = 3.4; g.fx?.alarm(b); }
  }

  /** The match is left: its sounds end, the menu's music takes over. */
  destroy() {
    this.queue.length = 0;
    this.e.hush(0.25);
    this.e.forgetTunes();
    this.e.intensity(0);
  }
}
