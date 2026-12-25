import { BUILDINGS, RES, RULES, TILE_SIZE, ZOMBIES, ZOMBIE_BY_ID, buildingSize, costFor, repairCost } from '@zd/shared';
import { exactSpot, frontSpot, inDoor, isGate, isSmall, isWall, nextSpot, openSpots, rowTiles, snapSpot } from '../systems/BuildAssist.js';
import { REASON_TEXT } from '../systems/ClientWorld.js';
import { lacking } from '../ui/format.js';
import { toast } from '../ui/dom.js';

/** Everything you can build, in the order in which you can afford it: wood and stone, then steel, then gold. */
export const TO_BUILD = [
  'wood_wall', 'stone_wall', 'wood_gate', 'spike_trap', 'basic_turret', 'crafting_station', 'storage',
  'metal_wall', 'reinforced_gate', 'machine_gun_turret', 'landmine', 'repair_station', 'generator',
  'sniper_turret', 'flame_turret', 'frost_tower', 'electric_trap',
];
const AGAIN = 0.36, FAST = 0.15; // seconds: a held button goes on after this, and then with one piece after the other
const WAITS = 1.6; // seconds a piece counts as standing while the server has not said anything
const GOES_ON = 10; // seconds the button goes on from your last stroke, and not with the plan
const LIFT = 58; // pixels: what you move with a finger floats this far above it
const PULL = { finger: 1.05, mouse: 0.45 }; // how far the build assist helps out (in tiles)

/**
 * Build mode. The button puts down the piece you see (hold it: one after the other), and a tap on the map puts one right
 * there; a finger drawn over the map makes a row of walls. The build assist says where the next piece goes and helps thick
 * fingers to the right tile (see systems/BuildAssist). The server has the last word on every piece.
 */
export class BuildMode {
  constructor(game) {
    this.game = game;
    this.on = false;
    this.used = false; // in this match
    this.type = game.init.tutorial ? 'basic_turret' : TO_BUILD[0];
    this.rot = null; // a gate: 0 or 1 if you have turned it yourself
    this.finger = null; // a finger (or the pressed mouse) on the map: {x, y, sx, sy, touch, from: [tx, ty], first}
    this.mouse = null; // {x, y}: the mouse over the map
    this.strokes = []; // what you have just built, for "undo": [{ids, until}]
    this.sent = new Map(); // tile -> {type, rot, tx, ty, until}: on its way to the server
    this.owed = []; // what those cost
    this.last = null; // the end of your last stroke {tx, ty, dx, dy, until}
    this.refused = new Map(); // place -> {why, until}: what the server has said no to
    this.view = null; // what there is to draw
    this.broken = { n: 0, cost: {} }; // what could be repaired from here
    this.horde = null; // [x, y]: where the zombies come from
    this.look = { x: 0, y: 0 }; // so far the camera moves over (see _look)
    this._held = null; // 'place' or 'undo' while that button is held
    this._can = (type, tx, ty, rot) => this._why(type, tx, ty, rot) === null;
    this._free = (type, tx, ty, rot) => this._why(type, tx, ty, rot, false) === null;
    this.n = game.cw.n; // tiles on each side of the map
    this._wall = (tx, ty) => {
      const t = ty * this.n + tx, b = tx < 0 || ty < 0 || tx >= this.n || ty >= this.n ? null : game.cw.tile.get(t), s = b?.type ?? this.sent.get(t)?.type;
      return !!s && (b ? b.team === game.myTeam : true) && (isWall(s) || isGate(s));
    };
  }

  get assist() { return this.game.settings.buildAssist !== false; }
  get def() { return BUILDINGS[this.type]; }
  get price() { return costFor(this.def.build, this.game.lc.mods.build); }
  /** Is there a generator? Electric traps need one. */
  get powered() { for (const b of this.game.cw.buildings.values()) if (b.type === 'generator' && b.team === this.game.myTeam) return true; return false; }

  // ---- in and out -------------------------------------------------------------------------------------------
  open(type = this.type) {
    const g = this.game, veh = g.you?.veh;
    if (g.ended || !g.alive || g.you?.zombie || g.init.mode === 'bomb') return false;
    if (veh?.ride || veh?.seat) { toast(REASON_TEXT.riding, 'bad', 1800, null, 'error'); return false; }
    g.buildMenu.hide(); g.inventory.hide(); g.deselect();
    this.pick(type);
    this.on = this.used = true;
    this.finger = null;
    this.mouse = g.input.mouse.active && !g.input.touchMode ? { x: g.input.mouse.x, y: g.input.mouse.y } : null;
    if (document.activeElement?.matches?.('.abtn, .slot, .card')) document.activeElement.blur(); // (or the space bar would press it again)
    return true;
  }

  close() {
    this.on = false;
    this.finger = this.view = this._held = null;
    this.look.x = this.look.y = 0;
  }

  pick(type) {
    if (type !== this.type) { this.rot = null; this.last = null; }
    this.type = type;
    this._at = -1;
  }

  /** A gate stands across a wall: turn it by hand. */
  turn() {
    if (!this.on || !isGate(this.type)) return;
    this.rot = (this.view?.rot ?? 0) ? 0 : 1;
    this._at = -1;
  }

  // ---- what fits where ----------------------------------------------------------------------------------------
  /** Why it can't stand there, or null. (What it costs is another matter.) */
  _why(type, tx, ty, rot = 0, near = true) {
    const g = this.game, me = g.entities.get(g.me), [w, h] = buildingSize(type, rot);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (this.sent.has((ty + j) * this.n + tx + i)) return 'overlap_building';
    const r = g.cw.previewPlacement(type, tx, ty, rot, near ? me : null);
    if (!r.ok) return r.reason;
    if (!near) return null;
    const no = this.refused.get(ty * this.n + tx);
    if (no?.until > g.time) return no.why;
    if (!BUILDINGS[type].blocks) return null;
    const x0 = tx * TILE_SIZE, y0 = ty * TILE_SIZE, x1 = x0 + w * TILE_SIZE, y1 = y0 + h * TILE_SIZE;
    const on = (o, room) => (o.x - Math.max(x0, Math.min(o.x, x1))) ** 2 + (o.y - Math.max(y0, Math.min(o.y, y1))) ** 2 < room * room;
    for (const p of g.drawPlayers) if (p.state !== 3 && on(p, 15)) return 'player_in_the_way';
    for (const z of g.zombies.values()) if (!z.dead && on(z, (ZOMBIES[ZOMBIE_BY_ID[z.row[1]]]?.radius ?? 12) + 4)) return 'zombie_in_the_way';
    return null;
  }

  /** What the bag holds, less what is on its way. */
  _res() {
    const res = { ...(this.game.you?.res ?? {}) };
    for (const o of this.owed) for (const r of RES) res[r] = (res[r] ?? 0) - (o.cost[r] ?? 0) * o.n;
    return res;
  }

  /** How many of them the bag pays for. */
  affords(type = this.type, res = this._res()) {
    const cost = costFor(BUILDINGS[type].build, this.game.lc.mods.build);
    return Math.max(0, Math.min(99, ...RES.filter((r) => cost[r]).map((r) => Math.floor((res[r] ?? 0) / cost[r]))));
  }

  /** Your crystal, and what the build assist has to know. */
  _ctx() {
    const g = this.game, cw = g.cw;
    if (this._coreAt !== cw.ver) {
      this._coreAt = cw.ver;
      this._core = this._foe = null;
      for (const b of cw.buildings.values()) if (b.type === 'core') { if (b.team === g.myTeam) this._core = b; else this._foe = b; }
    }
    const core = this._core, from = this.horde ?? (this._foe && [this._foe.x, this._foe.y]);
    return { me: g.entities.get(g.me), aim: g.localAim, core, threat: core && from ? Math.atan2(from[1] - core.y, from[0] - core.x) : null, last: this.last?.until > g.time ? this.last : null, rot: this.rot, can: this._can, free: this._free, wall: this._wall };
  }

  /** The place for the next piece: the build assist's, or simply in front of you. */
  _next(c = this._ctx()) { return (this.assist ? nextSpot(this.type, c) : frontSpot(this.type, c)) ?? frontSpot(this.type, c, true); }

  /** The place that is meant with this point of the screen. */
  _meant(x, y, c, pull) {
    const cam = this.game.camera, wx = cam.screenToWorldX(x), wy = cam.screenToWorldY(y);
    return (this.assist ? snapSpot(this.type, wx, wy, c, pull) : null) ?? exactSpot(this.type, wx, wy, this.rot ?? 0);
  }

  // ---- every frame ------------------------------------------------------------------------------------------------
  update() {
    const g = this.game, now = g.time;
    for (const [t, s] of this.sent) if (s.until < now) this.sent.delete(t);
    while (this.strokes.length && this.strokes[0].until < now) this.strokes.shift();
    if (!this.on) return;
    if (!g.alive || g.ended || g.you?.zombie || g.you?.veh?.ride || g.you?.veh?.seat || !g.entities.get(g.me)) { this.close(); return; }
    if (this._held && now >= this._again && (this._held === 'undo' || (isSmall(this.type) && this.affords() > 0))) {
      this._again = now + FAST;
      if (this._held === 'undo') this.undo(); else this._put();
    }
    if (now >= (this._brokenAt ?? 0)) { this._brokenAt = now + 0.3; this._findBroken(); }
    this._see(now);
  }

  /** What there is to see: the piece (or the row) as it would be built now, and the plan. */
  _see(now) {
    const f = this.finger, v = (this.view ??= {}), c = this._ctx(), type = this.type;
    if (!(now < this._at)) { // (ten times a second is enough for what does not follow a finger)
      this._at = now + 0.1;
      this._spot = this._next(c);
      this._plan = this.assist ? openSpots(type, c) : [];
      if (!f && !this.mouse) this._look(c.me);
    }
    let at = [this._spot], row = false;
    if (f) [at, row] = this._drawn(f, c);
    else if (this.mouse) at = [this._meant(this.mouse.x, this.mouse.y, c, PULL.mouse)];
    const rot = at[0][2] ?? 0, [w, h] = buildingSize(type, rot);
    let left = this.affords(), n = 0, reason = null;
    v.tiles = at.map(([tx, ty]) => {
      const why = this._why(type, tx, ty, rot);
      if (why) { reason ??= why; return [tx, ty, 2]; }
      if (left <= 0) { reason ??= 'cannot_afford'; return [tx, ty, 1]; }
      left--; n++;
      return [tx, ty, 0];
    });
    [v.tx, v.ty] = at[at.length - 1];
    Object.assign(v, { type, rot, w, h, n, row, ok: n > 0, reason: n ? null : reason, plan: this._plan, under: !!f?.touch && isSmall(type), next: f || this.mouse ? this._spot : null, me: c.me, sent: this.sent });
  }

  /** The camera moves over a little when the next piece would be off the screen or below the bar: you see where it goes. */
  _look(me) {
    const { viewW: W, viewH: H, scale: k } = this.game.camera, [tx, ty, rot] = this._spot, [w, h] = buildingSize(this.type, rot);
    const rx = (w * TILE_SIZE * k) / 2 + 12, ry = (h * TILE_SIZE * k) / 2 + 12, floor = this.sign?.getBoundingClientRect().top || H;
    const x = W / 2 + ((tx + w / 2) * TILE_SIZE - me.x) * k, y = H / 2 + ((ty + h / 2) * TILE_SIZE - me.y) * k; // (with you in the middle)
    const most = (d, side) => Math.max(-side * 0.32, Math.min(side * 0.32, d)) / k; // (and you stay in sight, too)
    this.look.x = most(x - Math.max(rx, Math.min(W - rx, x)), W);
    this.look.y = Math.max(most(y - Math.max(H * 0.24, Math.min(floor - ry, y)), H), (H / 2 + 30 - floor) / k); // (nor below the sign)
  }

  /** What you are drawing on the map: [places, is it a row?]. */
  _drawn(f, c) {
    const cam = this.game.camera, far = Math.hypot(f.x - f.sx, f.y - f.sy);
    if (!isSmall(this.type)) return [[this._meant(f.x, f.y - (f.touch ? Math.min(LIFT, far * 1.6) : 0), c, f.touch ? PULL.finger : PULL.mouse)], false];
    const [tx, ty] = exactSpot(this.type, cam.screenToWorldX(f.x), cam.screenToWorldY(f.y)), dx = Math.abs(tx - f.from[0]), dy = Math.abs(ty - f.from[1]);
    if (far < 12 || (dx < 2 && dy < 2 && far < TILE_SIZE * cam.scale * 1.1)) { f.first = null; return [[f.from], false]; }
    f.first ??= dx >= 2 || dy >= 2 ? (dx >= dy ? 'x' : 'y') : null;
    const all = rowTiles(f.from, [tx, ty], f.first), row = this.assist && isWall(this.type) ? all.filter(([x, y]) => !inDoor(c.core, x, y)) : all;
    return [row.length ? row : all, true];
  }

  // ---- building ---------------------------------------------------------------------------------------------------
  /** The big button (or the space bar) goes down or up. */
  press(what, down = true) {
    this._held = down ? what : null;
    if (!down || !this.on) return;
    this._again = this.game.time + AGAIN;
    if (what === 'undo') this.undo(); else this._put(true);
  }

  _put(asked = false) {
    const [tx, ty, rot] = this._next(), why = this._why(this.type, tx, ty, rot);
    if (why || !this.affords()) { if (asked) this._no(why ?? 'cannot_afford'); this._held = null; return; }
    if (this.last) this._stroke(tx, ty, this.last.tx, this.last.ty);
    this._send([[tx, ty]], rot);
  }

  /** The last piece of yours, and the way you were going (from the one before it, if that is right beside it). */
  _stroke(tx, ty, px, py) {
    const beside = Math.abs(tx - px) + Math.abs(ty - py) === 1;
    this.last = { tx, ty, dx: beside ? tx - px : 0, dy: beside ? ty - py : 0, until: this.game.time + GOES_ON };
  }

  _no(reason) { toast(reason === 'cannot_afford' ? lacking(this._res(), this.price) : REASON_TEXT[reason] ?? 'Cannot build there', 'bad', 1800, null, 'error'); }

  async _send(at, rot = 0) {
    const g = this.game, type = this.type, until = g.time + WAITS, [w, h] = buildingSize(type, rot), bill = { cost: this.price, n: at.length }, tiles = [];
    for (const [tx, ty] of at) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const t = (ty + j) * this.n + tx + i;
      tiles.push(t);
      this.sent.set(t, { type, rot, tx, ty, until });
    }
    this.owed.push(bill);
    this._at = -1;
    const [tx, ty] = at[0], r = await g.act(at.length > 1 ? { t: 'row', type, at } : { t: 'build', type, tx, ty, rot });
    if (r?.ok) this.strokes.push({ ids: r.ids ?? [r.id], until: g.time + RULES.undoSeconds - 0.3 });
    else {
      this._held = null;
      if (r?.error) for (const [x, y] of at) this.refused.set(y * this.n + x, { why: r.error, until: g.time + 2.5 });
    }
    for (const t of tiles) { const s = this.sent.get(t); if (s) s.until = r?.ok ? g.time + 0.35 : 0; } // (the news that it stands may still be on the way)
    setTimeout(() => { this.owed = this.owed.filter((o) => o !== bill); this._at = -1; }, r?.ok ? 200 : 0);
  }

  /** What you have built last goes back into the bag. */
  undo() {
    const s = this.strokes.pop();
    if (!s) return;
    this.last = null;
    this._at = -1;
    this.game.act({ t: 'undo', ids: s.ids });
  }

  /** Everything within reach that is damaged. */
  async mend() {
    if (!this.broken.n) return;
    const r = await this.game.act({ t: 'mend' });
    if (r?.ok) toast(`🔧 Repaired ${r.n} ${r.n === 1 ? 'building' : 'buildings'}`, 'good', 1800, null, null);
    this._brokenAt = 0;
  }

  _findBroken() {
    const g = this.game, me = g.entities.get(g.me), cost = {};
    let n = 0;
    for (const b of g.cw.buildings.values()) {
      if (b.hp >= b.mx || b.team !== g.myTeam || Math.hypot(b.x - me.x, b.y - me.y) > RULES.buildRange) continue;
      const one = costFor(repairCost(b.type, b.hp, b.mx), g.lc.mods.build);
      if (!one) continue;
      n++;
      for (const r of RES) if (one[r]) cost[r] = (cost[r] ?? 0) + one[r];
    }
    this.broken = { n, cost };
  }

  // ---- the map under the finger ---------------------------------------------------------------------------------------
  /** Is a finger that comes down here for walking? Where the stick is, or could be; everywhere else it builds. */
  walks(x, y) {
    const { input } = this.game, left = window.innerWidth / 2;
    if (!this.on) return x < left;
    const strip = this.strip?.getBoundingClientRect(), under = strip?.height ? strip.bottom : window.innerHeight, wide = window.innerWidth > window.innerHeight;
    if (!input.fixedStick || !input.joystickEl) return wide ? x < window.innerWidth * 0.36 && y > window.innerHeight * 0.42 : x < left && y > under;
    const s = input.joystickEl.getBoundingClientRect(), r = s.width * 0.5;
    return Math.hypot(x - s.left - r, y - s.top - r) < r * 1.5 || (x < s.right + 8 && y > s.top - 8);
  }

  pointer(type, p) {
    if (type === 'down' && p.button === 2) { this.game.cancelBuild(); return; }
    if (p.button > 0) return;
    this.mouse = p.touch ? null : { x: p.x, y: p.y };
    const f = this.finger;
    if (type === 'down') {
      this.finger = { x: p.x, y: p.y, sx: p.x, sy: p.y, touch: p.touch, first: null };
      this.finger.from = this._meant(p.x, p.y, this._ctx(), p.touch ? PULL.finger : PULL.mouse);
    } else if (f && type === 'cancel') this.finger = null;
    else if (f) {
      f.x = p.x; f.y = p.y;
      if (type === 'up') this._drop(p);
    }
  }

  /** The finger is up: that is where it goes. Lifted over a button or a panel, nothing is built. */
  _drop(p) {
    const g = this.game;
    this._see(g.time);
    const v = this.view;
    this.finger = null;
    if (document.elementFromPoint(p.x, p.y) !== g.canvas) return;
    const good = v.tiles.filter((t) => t[2] === 0).map(([tx, ty]) => [tx, ty]);
    if (!good.length) { this._no(v.reason); return; }
    const [tx, ty] = good[good.length - 1], [px, py] = good[good.length - 2] ?? [this.last?.tx, this.last?.ty];
    this._stroke(tx, ty, px, py);
    this._send(good, v.rot);
  }
}
