import { CLASSES, NET, PLAYER, ZOMBIES, ZOMBIE_BY_ID } from '@zd/shared';
import { PULL, bestSpot, firstInLine, landing, pulledTo } from '../systems/BombAim.js';

const TURN = 0.3; // seconds you look after what you have thrown
const BOSS = 4.5; // (worth as much as this many ordinary zombies)

/**
 * Aiming the skill bomb. Hold its button and you see where it lands, let go and it flies.
 *  - Tap: the aim assist finds the best spot (switched off, or nobody there: straight ahead).
 *  - Pull the button: you aim, the further the pull the further the throw. Back to the middle: nothing is thrown.
 *  - F: it goes where the mouse is.
 */
export class Throwing {
  constructor(game) {
    this.game = game;
    this.by = null; // 'button' or 'key' while you aim
    this.view = null; // what there is to draw
    this._t = 0;
    this._look = -9; // until then you look where you have thrown
    this._blocked = (x, y) => game.cw.shotBlocked(x, y) || this._wall(x, y);
  }

  /** Can it be aimed at all? Only what is thrown: the other special moves work where you stand. */
  get able() { return this.game.you?.cls?.id === 'demolisher' && !this.game.you.zombie; }
  get aiming() { return this.by !== null; }

  /** Pressed. */
  begin(by) {
    this.by = by;
    this.dx = this.dy = 0;
    this.pulled = false;
    this._t = this.game.time;
    this.update();
  }

  /** The button is pulled this far (in pixels, from its middle). */
  pull(dx, dy) {
    this.dx = dx; this.dy = dy;
    if (Math.hypot(dx, dy) > PULL.from) this.pulled = true;
  }

  cancel() { this.by = null; this.view = null; }

  /** Let go: throw it. */
  release() {
    if (!this.by) return;
    this.update();
    const g = this.game, at = this.at, by = this.by, quick = g.time - this._t < 0.35;
    this.cancel();
    if (!at) return; // (back to the middle: they have changed their mind)
    this._throw(at);
    if (at.own || g.init.tutorial) return;
    if (by === 'button') g._hint('pull_bomb', '💣 Pull the Bomb button to aim it yourself', 'good');
    else if (quick) g._hint('hold_f', '💣 Hold F to see where it lands', 'good', 2);
  }

  /** Without aiming (the button was pressed with the keyboard). */
  quick() { this._throw(this._auto()); }

  _throw({ a, d }) {
    this._a = a;
    this._look = this.game.time + TURN;
    this.game.special({ a: Math.round(a * 1000) / 1000, ...(d === undefined ? {} : { d: Math.round(d) }) });
  }

  /** Where you look because of the throw, or null. (Straight ahead is wherever you look anyway.) */
  get facing() { return this.view?.lob ? this.view.a : this.game.time < this._look ? this._a : null; }

  /** Every frame while you aim: where would it go now? */
  update() {
    if (!this.by) return;
    const g = this.game, me = g.entities.get(g.me);
    if (!me || !g.alive || g.ended || !this.able || g.moveCd > 0) { this.cancel(); return; }
    const m = g.lc.own.move, at = (this.at = this._aimed(me, m));
    if (!at) { this.view = null; return; }
    const spot = landing(me.x, me.y, at.a, at.d ?? firstInLine(me.x, me.y, at.a, m.range, this._foes(m)), this._blocked), v = (this.view ??= { born: g.time });
    v.x = me.x; v.y = me.y; v.a = at.a; v.tx = spot.x; v.ty = spot.y; v.hit = spot.hit; v.lob = at.d !== undefined; v.own = !!at.own;
    v.r = m.radius * g.lc.mods.blast; v.range = m.range; v.tint = CLASSES.demolisher.tint;
  }

  /** {a: direction, d: how far (none: straight ahead until it hits something), own: you have aimed it} or null (cancelled). */
  _aimed(me, m) {
    const g = this.game, input = g.input;
    if (this.by === 'button') {
      const px = Math.hypot(this.dx, this.dy);
      if (px > PULL.from) return { a: Math.atan2(this.dy, this.dx), d: pulledTo(px, m), own: true };
      return this.pulled ? null : this._auto();
    }
    if (input.touchMode || !input.mouse.active) return this._auto();
    const x = g.camera.screenToWorldX(input.mouse.x), y = g.camera.screenToWorldY(input.mouse.y);
    return { a: Math.atan2(y - me.y, x - me.x), d: Math.max(m.nearest, Math.min(m.range, Math.hypot(x - me.x, y - me.y))) };
  }

  /** The aim assist's choice. */
  _auto() {
    const g = this.game, me = g.entities.get(g.me), m = g.lc.own.move;
    const late = (NET.interpDelayMs + (g.socket?.rtt ?? 0)) / 1000; // (you see them where they were)
    const s = g.settings.bombAssist === false ? null : bestSpot(me, this._foes(m), m, m.radius * g.lc.mods.blast, this._blocked, late);
    return s ? { a: s.a, d: s.d } : { a: g.localAim };
  }

  /** Everybody it could hurt, and what for each of them it is worth: as much as it can take from them. */
  _foes(m) {
    const g = this.game, out = [];
    for (const z of g.zombies.values()) {
      if (z.row[5] === 6) continue; // (under the ground)
      const T = ZOMBIES[ZOMBIE_BY_ID[z.row[1]]] ?? ZOMBIES.walker, hp = (T.hp * z.row[4]) / 100;
      out.push({ x: z.x, y: z.y, vx: slow(z.vx), vy: slow(z.vy), r: T.radius, worth: T === ZOMBIES.boss ? BOSS : 0.4 + 0.6 * (Math.min(m.damage, hp) / ZOMBIES.walker.hp) });
    }
    for (const p of g.drawPlayers) if (g._hostile(p)) out.push({ x: p.x, y: p.y, r: PLAYER.radius, worth: 2 });
    return out;
  }

  /** Where players fight each other, the walls and turrets of the others stop it, too. */
  _wall(x, y) {
    const g = this.game;
    if (!g.pvp) return false;
    const b = g.cw.buildingAt(x, y);
    return !!b && b.team !== g.myTeam;
  }
}

/** Nobody walks this fast for long: they are being thrown back. */
const slow = (v) => Math.max(-150, Math.min(150, v || 0));
