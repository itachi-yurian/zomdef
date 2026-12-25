import { HELI, TICK_MS, compassName, heliBody, inGas } from '@zd/shared';
import { note } from '../ui/dom.js';
import { SEEN_DEPTH, SEEN_HEIGHT } from './art/looks.js';
import { heliLook, heliSheet } from './art/heli.js';

const TAU = Math.PI * 2;
const HIGH = 190; // how far above the ground it flies
const FAST = 800; // units a second...
const BRAKE = 4; // ...until so many seconds before it lands
const DOWN = 3.4; // for so long it comes down
const IDLE = 4.6, FULL = 27; // how fast the blades turn, on the pad and in the air (radians a second)
const AWAY = 3.1; // so many seconds you see it fly off with you
const HEARD = 2.6; // from this much further away than an engine you hear it
const SHOWN = 25; // so many seconds after it has landed everybody sees the way there, later only who is on a ride

const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (t) => { const q = Math.max(0, Math.min(1, t)); return q * q * (3 - 2 * q); };

/** Where it is `u` seconds before it stands on its pad (`h`: above the ground). It comes from behind the base, so everybody there sees it pass. */
export function flight(l, u, out = {}) {
  const far = (FAST * BRAKE) / 2, d = u <= BRAKE ? far * (u / BRAKE) ** 2 : far + FAST * (u - BRAKE);
  out.x = l.x - Math.cos(l.a) * d; out.y = l.y - Math.sin(l.a) * d; out.h = HIGH * smooth(u / DOWN);
  return out;
}

/** ...and `t` seconds after you got in: the blades get faster, it lifts off, and away. */
export function takeOff(l, t, out = {}) {
  const d = 330 * Math.max(0, t - 1.2) ** 2;
  out.x = l.x + Math.cos(l.a) * d; out.y = l.y + Math.sin(l.a) * d; out.h = HIGH * smooth((t - 0.6) / 1.8);
  return out;
}

/**
 * The helicopter of this match, and the gas around the place where it lands (see shared/gameConfig/helicopter.js). The
 * server says when it comes and who has got in; how it flies in, stands there, sounds and takes you away is worked out here.
 */
export class Heli {
  constructor(game) {
    this.g = game;
    const l = game.map.heli ? game.map.landing : null;
    this.place = l; // null: none comes in this match
    this.at = 0; // the tick it lands (0: nobody has called it yet)
    this.here = false; // it stands on its pad
    this.away = null; // it flies off with you: {t, done}
    this.getIn = 0; // how far you are with getting in, 0..1
    this.way = { a: 0, d: 0, k: 0, side: -1 }; // the arrow beside you: direction, distance, how visible, on which side of it the distance stands (-1..1)
    this.since = SHOWN; // seconds since it landed
    this._warned = -99; this._dustT = 0; this._fumeT = 0;
    if (l) this.view = { look: heliLook(l), sheet: heliSheet(l), a: l.a, sx: Math.sign(Math.cos(l.a)), sy: Math.sign(Math.sin(l.a)), x: l.x, y: l.y, h: 0, turn: 0.4, speed: IDLE, spin: 0, tilt: 0, _k: 10, sortY: l.y };
    this.fill(game.init.heli);
  }

  // ---- messages from the server -----------------------------------------------------------------------
  /** What is there when we join (again): the tick it lands, if it has been called. */
  fill(at) { if (this.place && at) this.at = at; }

  /** A team has cleared enough waves: it is on its way. */
  called(at) {
    if (!this.place) return;
    this.at = at;
    this.view.speed = FULL;
    const own = this.g.you?.veh, ride = own && (own.ride || own.seat || Object.values(own.own ?? {}).some(Boolean));
    note('🚁 The helicopter is coming!', { kind: 'good', ms: 11000, strong: true, sub: `It lands far ${this.side}. ${ride ? 'Go there with your ride!' : 'You need a ride: Crafting Station'}` });
    this.g.audio.play('found');
  }

  /** Your team has cleared wave `n`: tell new players early what to save up for. */
  cleared(n) {
    const { g } = this, left = HELI.waves - (n - (g.init.stage ?? 1) + 1);
    if (this.place && !this.at && left === 2) g._hint('heli_soon', '🚁 A helicopter comes in 2 waves. Save up for a ride!', 'good', 4);
  }

  /** Somebody got in. (You: see Game.onRescued.) */
  got(id) {
    const { g } = this, p = g.entities.get(id);
    if (id === g.me || !p) return;
    if (!p.bot) note(`🚁 ${p.name} got away!`, { kind: 'good', ms: 4500 });
    if (g.fx.near(this.place.x, this.place.y)) { g.audio.at('gate_close', this.place.x, this.place.y, 0.8); g.effects.dust(p.x, p.y, 26, { ttl: 0.6 }); }
  }

  // ---- what others want to know --------------------------------------------------------------------------
  /** Seconds until it stands on its pad (0 or less: it does), or null while we don't know the server's time. */
  get left() { const { offset } = this.g.interp; return offset === null ? null : (this.at * TICK_MS - performance.now() - offset) / 1000; }
  /** The direction it lies in, in words. */
  get side() { return compassName(this.place.a); }
  /** It waits for you, and this is how far it is from (x, y); or null. */
  far(x, y) { return this.here && !this.away ? Math.hypot(this.place.x - x, this.place.y - y) : null; }
  /** Close enough to get in? */
  atHand(p) { return this.here && !this.away && !p.zombie && Math.hypot(this.place.x - p.x, this.place.y - p.y) <= HELI.reach; }
  /** While it flies off with you, the camera follows it. */
  get eye() { return this.away ? this.view : null; }
  get leaving() { return !!this.away?.done; }

  // ---- you are in --------------------------------------------------------------------------------------------
  /** It takes off with you. `done` is called when it is far enough away. */
  leave(done) {
    this.away = { t: 0, done };
    this.here = true;
    this.g.audio.play('gate_close');
  }

  /** You watch the others now. For them it still stands there. */
  back() { this.away = null; }

  // ---- every frame --------------------------------------------------------------------------------------------
  update(dt) {
    const l = this.place, v = this.view;
    if (!l) return;
    this._air(dt);
    if (this.away) this._takeOff(dt);
    else if (this.at) {
      const u = this.left;
      if (u === null) return;
      if (u > 0) flight(l, u, v); else { v.x = l.x; v.y = l.y; v.h = 0; if (!this.here) this._land(u < -1.5); }
    } else return;
    const up = this.away || !this.here;
    v.speed += ((up ? FULL : IDLE) - v.speed) * (1 - Math.exp(-dt * (up ? 2.6 : 0.9)));
    v.spin = Math.max(0, (v.speed - IDLE) / (FULL - IDLE));
    v.turn = (v.turn + v.speed * dt) % (TAU * 100);
    this._point(dt);
    v.tilt = v.h > 0 ? Math.sin(this.g.time * 1.9) * 0.022 * Math.min(1, v.h / 60) : 0;
    if (v.spin > 0.35 && v.h < 150) this._blow(dt);
  }

  /** It stands. (`late`: it did long before we came.) */
  _land(late) {
    const { g, place: l } = this;
    this.here = true;
    for (const c of heliBody(l)) if (!g.cw.move.colliders.has(c.id)) g.cw.move.add(c);
    if (late) { this.view.speed = IDLE; return; }
    this.since = 0;
    note('🚁 The helicopter has landed!', { kind: 'good', ms: 8000, strong: true, sub: 'Get in and you win. It waits for you' });
    if (!g.fx.near(l.x, l.y, 900)) return;
    g.effects.dust(l.x, l.y, 170, { ttl: 1.1 });
    g.fx.shakeAt(l.x, l.y, 0.2);
    g.audio.at('build_metal', l.x, l.y);
  }

  /** The way there: for you on your ride, and for everybody just after it has landed. */
  _point(dt) {
    const { g, way: w, place: l } = this, me = g.entities.get(g.me);
    if (this.here) this.since += dt;
    const ride = !!me && (!!me.vehicle || !!me.seated), d = me ? this.far(me.x, me.y) : null;
    const on = d !== null && d > 300 && g.alive && !me.zombie && (ride || this.since < SHOWN);
    if (d !== null) { w.d = d; w.a = Math.atan2(l.y - me.y, l.x - me.x); if (Math.abs(l.x - me.x) > d * 0.12) this._side = l.x > me.x ? -1 : 1; w.side += ((this._side ?? -1) - w.side) * Math.min(1, dt * 9); }
    w.k = Math.max(0, Math.min(1, w.k + (on ? dt : -dt) * 4));
  }

  _takeOff(dt) {
    const q = this.away;
    if (q.t < AWAY + 1) q.t += dt;
    takeOff(this.place, q.t, this.view);
    if (q.t < AWAY || !q.done) return;
    const { done } = q;
    q.done = null;
    done();
  }

  /** Its blades blow the dust away, in all directions. */
  _blow(dt) {
    const { g, view: v } = this, fx = g.effects;
    this._dustT -= dt;
    if (this._dustT > 0 || fx.low || !g.fx.near(v.x, v.y, 900)) return;
    this._dustT = 0.07;
    const k = 1 - v.h / 150;
    for (let i = 0; i < 2; i++) { const a = rnd(0, TAU), c = Math.cos(a), s = Math.sin(a) * SEEN_DEPTH, r = rnd(70, 120); fx.puff(v.x + c * r, v.y + s * r, { s: rnd(0.55, 1) * (0.6 + 0.4 * k), z: 3, vx: c * 210 * k, vy: s * 210 * k, vz: 16, life: 0.75, a: 0.75 * k * v.spin }); }
  }

  /** The gas: its colour at the edges of the screen, fumes above the barrels, and a warning for everybody on foot. */
  _air(dt) {
    const { g, place: l } = this, me = g.entities.get(g.me), look = g.fx.look, foot = !!me && g.alive && !g.resultsOpen && !me.zombie && !me.vehicle && !me.seated;
    const on = foot && inGas(l, me.x, me.y) ? 1 : 0;
    look.gas += (on - look.gas) * (1 - Math.exp(-dt * (on ? 7 : 2.5)));
    if (!me) return;
    const d = Math.hypot(me.x - l.x, me.y - l.y);
    if (d > l.gas + 1300) return;
    if (foot && d < l.gas + 150 && d > l.clear - 30 && g.time - this._warned > 16) { this._warned = g.time; g.hud.flash('☠ Poison gas! Only a ride gets you through', 'bad', 5000); } else if (!foot && g.alive && !me.zombie && d < l.gas) g._hint('gas_ride', '☠ Poison gas: stay on your ride!', 'warn', 4);
    this._fumeT -= dt;
    if (this._fumeT > 0 || g.effects.low) return;
    this._fumeT = 0.22;
    for (const o of g.cw.drums) {
      if (Math.random() > 0.3 || !g.camera.sees(o.x, o.y, 40)) continue;
      g.effects.parts.add('bubble', o.x + rnd(-8, 16), o.y + rnd(2, 10), { c: '#c6e85a', z: rnd(4, 24), vz: rnd(14, 34), s: rnd(1.6, 3.4), life: rnd(0.7, 1.3), sway: rnd(4, 9) });
    }
  }

  /** What you hear of it: from far away, louder than any engine. */
  sound(e) {
    const { place: l, view: v, g } = this;
    if (!l) return;
    const near = this.away ? 1 - smooth((this.away.t - AWAY + 0.5) / 1.3) : 1; // (behind your scoreboard it is gone)
    if (this.at && near > 0.02 && (this.here || this.left !== null)) e.keep('heli', 'heli', { x: v.x, y: v.y, reach: HEARD, vol: (0.3 + 0.7 * v.spin) * near, rate: 0.78 + 0.22 * v.spin, fade: 0.25 });
    if (this.away) return;
    const d = Math.hypot(e.lx - l.x, e.ly - l.y), into = Math.min(1, (l.gas + 260 - d) / 300, (d - l.clear + 160) / 260);
    if (into > 0.02) e.keep('fumes', 'fumes', { vol: into * (g.fx.look.gas > 0.5 ? 1 : 0.6), fade: 0.5, bus: 'amb' });
  }

  /** For the renderer: the helicopter if any of it can be seen, else null. On its pad it stands among everything else, in the air it is above it all. */
  seen(cam) {
    const v = this.view;
    if (!v || !this.at || (!this.here && this.left === null) || (this.away && this.away.t > AWAY + 0.9)) return null;
    return cam.sees(v.x + v.h * 0.3, v.y - v.h * SEEN_HEIGHT * 0.5, 210 + v.h * 0.6) ? v : null;
  }
}
