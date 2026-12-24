import { WEAPONS, ZOMBIES, PLAYER, BOT_SKILLS, BOSS_ABILITY, TICK_DT, emoteInfo, freePoints, gestureTime, isDance, pondAt } from '@zd/shared';
import { PSTATE } from '../Player.js';
import { growTree } from './roster.js';

const TAU = Math.PI * 2;
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const SIGHT = 430;
/** People look at a wide, flat piece of the world: a bot only goes for someone who could see it too. */
const inView = (dx, dy) => Math.hypot(dx, dy * 1.45) < SIGHT;

/**
 * One bot. It plays through the same door as a person: every tick it sends one input command, and it
 * builds, buys and reloads with the same requests, so the server checks it exactly like a player.
 *
 * `think` (a few times a second) looks around and decides what to do; `act` (every tick) walks, aims
 * and pulls the trigger. What to do is up to the mode: see `decide` in the classes that extend this.
 */
export class Brain {
  constructor(sys, p, skill, index, rng) {
    this.sys = sys;
    this.room = sys.room;
    this.nav = sys.nav;
    this.p = p;
    this.i = index;
    this.k = BOT_SKILLS[skill] ?? BOT_SKILLS.normal;
    this.rng = rng;
    this.seq = 0;
    this.thinkAt = 0.3 + index * 0.07;
    this.aim = rng() * TAU;
    this.side = rng() < 0.5 ? 1 : -1;
    this.sideAt = 0;
    this.foe = null; // {ref, kind: 'z'|'p', d, los, since, seen, x, y, vx, vy}
    this.crowd = { n: 0, near: Infinity, x: 0, y: 0 }; // zombies close by: how many, how close, the way out
    this.hazard = null; // {x, y, r}: get out of here
    this.noticed = new Map();
    this.goal = null; // {x, y, reach, key}
    this.path = null;
    this.pi = 0;
    this.failed = false; // no way to the goal
    this.avoid = new Map(); // what turned out to be a bad idea -> until when
    this.mode = 'job'; // how to move: 'job' (to the goal) or 'fight'
    this.work = null; // {x, y, r}: something to hit (a tree, a wall)
    this.useFor = 0; // seconds to hold Use
    this.tether = null; // {x, y, r}: don't fight further away than this
    this.err = 0;
    this.errAt = 0;
    this.holdFire = 0;
    this.burstAt = 0;
    this.armAt = 0;
    this.chatAt = 20 + rng() * 40;
    this.lookAt = 0;
    this.px = p.x; this.py = p.y; this.stuckAt = 0; this.stuck = 0; this.nudge = null;
    this.stats = { stuck: 0, noPath: 0 };
    this.party = null; // {id, with, at, until}: a gesture or a dance it is going to do, or does
    this.still = false; // stands where it is: dancing, or trading with somebody
  }

  act1(a) { return this.room.handleAction(this.p.id, a); }
  say(i, chance = 1) { // canned phrases only, and not too often
    if (this.room.time < this.chatAt || this.rng() > chance) return;
    this.chatAt = this.room.time + 25 + this.rng() * 35;
    this.room.chat(this.p.id, i);
  }
  avoided(key) { return (this.avoid.get(key) ?? 0) > this.room.time; }

  // ---- every tick ------------------------------------------------------------------------------
  tick() {
    const p = this.p, now = this.room.time;
    const cmd = { seq: ++this.seq, mx: 0, my: 0, aim: this.aim, fire: false, use: false, dash: false };
    if (!p.alive) {
      if (p.state === PSTATE.DOWNED && !this.wasDown) { this.wasDown = true; this.say(0, 0.6); }
      this.clear();
      p.enqueue(cmd);
      return;
    }
    if (this.wasDown) { this.wasDown = false; if (p.health < p.maxHealth) this.say(5, 0.5); }
    if (now >= this.thinkAt) {
      this.thinkAt = now + this.k.think * (0.8 + this.rng() * 0.4);
      this.look(now);
      this.upkeep();
      if ((this.still = this._stays(now))) { this.stay(); this.job = null; this.work = null; this.tool = null; this.mode = 'job'; } else {
        this.decide(now);
        this.arm(now);
        this.special();
      }
    }
    this._act(cmd, now);
    p.enqueue(cmd);
  }

  clear() { this.party = null; this.still = false; this.goal = null; this.path = null; this.foe = null; this.work = null; this.useFor = 0; this.hazard = null; this.mode = 'job'; this.job = null; this.stuck = 0; }

  // ---- for fun ----------------------------------------------------------------------------------
  /** Do `id` in `wait` seconds, together with `q` (or alone). */
  join(id, q, wait) { this.party = { id, with: q, at: this.room.time + wait, until: 0 }; }

  /** Is there a reason to stand still: a deal with somebody, or a dance? Anything dangerous comes first. */
  _stays(now) {
    const p = this.p, { trades, emotes } = this.room, deal = trades.of(p), w = this.party;
    if (this.sys.busy(p) || p.riding || p.seatOf) { this.party = null; return false; }
    if (deal) { const q = trades.other(deal, p); this.face = Math.atan2(q.y - p.y, q.x - p.x); return true; }
    if (!w || now < w.at) return false;
    const e = emoteInfo(w.id);
    if (!w.until) { // stand still first
      w.until = now + (isDance(e) ? (this.room.waves.get(p.team)?.phase === 'active' ? 7 : 24) : gestureTime(e) + 0.3);
      if (w.with) this.face = Math.atan2(w.with.y - p.y, w.with.x - p.x);
      return true;
    }
    const alone = isDance(e) && w.with && !w.with.emote && now - w.at > 2.5; // the one who started it has stopped
    if (now >= w.until || alone) { this.party = null; emotes.stop(p); return false; }
    if (!w.did) { w.did = emotes.play(p, w.id).ok; if (!w.did && (w.tries = (w.tries ?? 0) + 1) > 5) this.party = null; }
    return true;
  }

  // ---- looking around ---------------------------------------------------------------------------
  /** Zombies this bot should care about (others belong to somebody else's base). */
  mine(z) { return z.team === '*' || z.team === this.p.team || !this.room.rules.pvp; }

  look(now) {
    const p = this.p, room = this.room;
    const cand = [];
    let n = 0, near = Infinity, cx = 0, cy = 0;
    this.hazard = null;
    if (!p.zombie) room.zhash.forEachNear(p.x, p.y, SIGHT, (z) => {
      if (z.dead) return;
      const dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy);
      if (d > SIGHT) return;
      this._hazardOf(z, d, now);
      if (d < 175) { n++; near = Math.min(near, d); const w = 1 / Math.max(20, d); cx -= (dx / d || 0) * w; cy -= (dy / d || 0) * w; }
      if (this.mine(z)) cand.push([d * (z.type === 'exploder' && d < 200 ? 0.6 : z.type === 'boss' ? 0.9 : ZOMBIES[z.type].ranged ? 0.8 : 1), z, 'z', d]);
    });
    this.crowd = { n, near, x: cx, y: cy };
    for (const b of room.zsys.blasts) this._danger(`b${b.x}:${b.y}`, b.x, b.y, b.r, now);
    for (const c of room.zsys.clouds) this._danger(`c${c.x}:${c.y}`, c.x, c.y, c.r, now);
    const lava = room.lava && !p.riding && pondAt(room.map, p.x, p.y, 1.1);
    if (lava) this.hazard = { x: lava.x, y: lava.y, r: lava.r * 1.1, d: dist(lava, p), inner: 0 }; // out, whatever else there is
    for (const q of room.players.values()) {
      if (q === p || !q.alive || q.invuln > 0 || !room.hostile(p, q)) continue;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
      if (!inView(dx, dy) && !(this.foe?.ref === q && d < SIGHT)) continue;
      // somebody behind your back goes unnoticed, unless they are close, or you were just hit
      if (this.foe?.ref !== q && d > 170 && now - p.lastHurt > 1.2 && Math.abs(wrap(Math.atan2(dy, dx) - this.aim)) > 1.75) continue;
      cand.push([d * (q.health < q.maxHealth * 0.4 ? 0.7 : 0.85), q, 'p', d]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    const old = this.foe;
    let pick = null;
    for (let i = 0; i < Math.min(5, cand.length); i++) {
      const [, ref, kind, d] = cand[i];
      if (room.lineClear(p.x, p.y, ref.x, ref.y)) { pick = { ref, kind, d }; break; }
    }
    if (pick && old && old.ref === pick.ref) { old.d = pick.d; old.los = true; old.seen = now; return; }
    if (pick) { this.foe = { ...pick, los: true, since: now, seen: now, x: pick.ref.x, y: pick.ref.y, vx: 0, vy: 0 }; return; }
    if (old) { // out of sight: remember them for a moment
      old.los = false;
      if (now - old.seen > 2.5 || (old.kind === 'z' ? old.ref.dead : !old.ref.alive)) this.foe = null;
      else old.d = dist(old.ref, p);
    }
  }

  _danger(key, x, y, r, now, inner = 0) {
    const d = Math.hypot(this.p.x - x, this.p.y - y);
    if (d > r + 26) return;
    let see = this.noticed.get(key);
    if (see === undefined || see.t < now - 3) { see = { t: now, on: this.rng() < this.k.dodge }; this.noticed.set(key, see); if (this.noticed.size > 60) this.noticed.clear(); }
    if (see.on && (!this.hazard || d < this.hazard.d)) this.hazard = { x, y, r, d, inner };
  }

  _hazardOf(z, d, now) {
    if (z.type === 'exploder' && (z.fuse > 0 || d < 70)) this._danger(`e${z.id}`, z.x, z.y, ZOMBIES.exploder.explode.radius + 14, now);
    if (z.type !== 'boss') return;
    if (z.windup > 0) {
      if (z.windKind === 'nova') this._danger(`n${z.id}:${Math.floor(now / 3)}`, z.x, z.y, BOSS_ABILITY.nova.outer, now, BOSS_ABILITY.nova.inner);
      else this._danger(`s${z.id}:${Math.floor(now / 3)}`, z.x, z.y, BOSS_ABILITY.slam.radius, now);
    }
    if (z.under > 0) this._danger(`u${z.id}:${Math.floor(now / 3)}`, z.ux, z.uy, BOSS_ABILITY.burrow.radius, now);
  }

  // ---- looking after yourself -------------------------------------------------------------------
  upkeep() {
    const p = this.p;
    if (p.skills && freePoints(p.skills, p.level) > 0) this.room.setSkills(p.id, growTree(p.skills, p.level, p.cls, this.rng)); // (a new level)
    if (p.infected > 0 && p.gear.antidote > 0) this.act1({ t: 'cure' });
    if (p.zombie) return;
    const w = p.weapon;
    if (w.type === 'ranged' && p.reloadLeft <= 0 && p.reserve[w.ammo] > 0) {
      const mag = p.weapons.get(p.cur).mag;
      if (mag < w.magazine * 0.5 && (!this.foe || this.foe.d > 330)) this.act1({ t: 'reload' });
    }
  }

  /** The special move of its class, when there is something to gain from it. */
  special() {
    const p = this.p, f = this.foe;
    if (!p.cls || p.zombie || p.riding || p.moveCd > 0) return;
    const close = !!f && f.los && f.d < 300, tough = close && (f.kind === 'p' || f.ref.type === 'boss');
    const hurt = (q) => q.alive && !q.zombie && q.health < q.maxHealth * 0.6;
    const good = p.cls === 'medic' ? this.crowd.n >= 3 || [...this.room.players.values()].some((q) => hurt(q) && !this.room.hostile(p, q) && dist(p, q) < 120)
      : p.cls === 'tank' ? this.crowd.n >= 3 || (hurt(p) && close)
        : p.cls === 'engineer' ? tough || this.crowd.n >= 2
          : p.cls === 'soldier' ? p.weapon.type === 'ranged' && (tough || this.crowd.n >= 3)
            : close && f.d > 80 && f.d < 280 && (tough || this.crowdAt(f.ref) >= 3) && Math.abs(wrap(Math.atan2(f.ref.y - p.y, f.ref.x - p.x) - this.aim)) < 0.25; // (a bomb has to be aimed)
    if (good) this.act1({ t: 'special' });
  }

  ammoFor(id) { const w = WEAPONS[id]; return w.type === 'melee' ? Infinity : this.p.weapons.get(id).mag + this.p.reserve[w.ammo]; }
  get hasGun() { return this.p.owned.some((id) => WEAPONS[id].type === 'ranged' && this.ammoFor(id) > 0); }

  /** The right weapon for the distance (tools while working). Bots don't juggle: they stick with a good enough one. */
  arm(now) {
    const p = this.p;
    if (p.zombie || now < this.armAt) return;
    if (this.tool && !(this.foe && this.mode === 'fight')) { if (p.cur !== this.tool && p.weapons.has(this.tool)) { this.act1({ t: 'weapon', w: this.tool }); this.armAt = now + 0.3; } return; }
    const f = this.foe, d = f ? f.d : 260;
    const score = (id) => {
      const w = WEAPONS[id];
      if (w.type === 'melee') return w.tool ? 1 : (d < w.range + 22 ? 0.75 : 0.02) * (w.damage / w.interval);
      if (!this.ammoFor(id)) return 0;
      if (w.aoe) return f && d > 150 && d < w.range && (f.ref.type === 'boss' || this.crowdAt(f.ref) >= 4) ? 260 : 0.5;
      const fit = d > w.range * 0.95 ? 0.15 : id === 'sniper_rifle' ? (d > 200 ? 1.5 : 0.6) : id === 'shotgun' ? (d < 130 ? 1.3 : 0.6) : 1;
      return ((w.damage * w.pellets) / w.interval) * fit;
    };
    let best = p.cur, bs = score(p.cur) * 1.3;
    for (const id of p.owned) { const s = score(id); if (s > bs) { bs = s; best = id; } }
    if (best !== p.cur) { this.act1({ t: 'weapon', w: best }); this.armAt = now + 1; }
  }
  crowdAt(q) { let n = 0; this.room.zhash.forEachNear(q.x, q.y, 80, (z) => { if (!z.dead) n++; }); return n; }

  // ---- going places -----------------------------------------------------------------------------
  /** Head for a point. The way there is only worked out again when the point really moved. */
  goTo(x, y, reach = 20, key = null) {
    const g = this.goal;
    if (g && g.key === key && Math.abs(g.x - x) < 40 && Math.abs(g.y - y) < 40) { g.x = x; g.y = y; g.reach = reach; return; }
    this.goal = { x, y, reach, key };
    this.path = null; this.failed = false; this.stuck = 0;
  }
  stay() { this.goal = null; this.path = null; this.failed = false; }
  get there() { return !this.goal || Math.hypot(this.goal.x - this.p.x, this.goal.y - this.p.y) <= this.goal.reach; }

  _travel(now) {
    const g = this.goal, p = this.p;
    if (!g || this.failed) return null;
    const dx = g.x - p.x, dy = g.y - p.y, d = Math.hypot(dx, dy);
    if (d <= g.reach) return null;
    if (!this.path) {
      if (d < 340 && this.nav.walkable(p.x, p.y, g.x, g.y)) { this.path = [[g.x, g.y]]; this.pi = 0; } else {
        if (this.sys.searches <= 0) return null; // another bot's turn to think: next tick
        this.sys.searches--;
        this.path = this.nav.find(p.team, p.x, p.y, g.x, g.y, { reach: Math.max(0, g.reach - 6) });
        this.pi = 0;
        if (!this.path) { this.stats.noPath++; this.fail(); return null; }
      }
    }
    const path = this.path;
    if (now >= this.lookAt) { // cut corners: the furthest point ahead we can walk straight to
      this.lookAt = now + 0.16;
      for (let j = Math.min(path.length - 1, this.pi + 6); j > this.pi; j--) if (this.nav.walkable(p.x, p.y, path[j][0], path[j][1])) { this.pi = j; break; }
    }
    let n = path[this.pi];
    if (n && Math.hypot(n[0] - p.x, n[1] - p.y) < 8 && this.pi < path.length - 1) n = path[++this.pi];
    if (!n || (this.pi === path.length - 1 && Math.hypot(n[0] - p.x, n[1] - p.y) < 8)) return { x: dx / d, y: dy / d };
    const nd = Math.hypot(n[0] - p.x, n[1] - p.y) || 1;
    return { x: (n[0] - p.x) / nd, y: (n[1] - p.y) / nd };
  }

  /** The goal can't be reached: forget about it for a while. */
  fail() {
    this.failed = true;
    if (this.goal?.key) this.avoid.set(this.goal.key, this.room.time + 25);
    if (this.avoid.size > 80) for (const [k, t] of this.avoid) if (t < this.room.time) this.avoid.delete(k);
  }

  _unstick(now, moving) {
    const p = this.p;
    if (!moving) { this.stuckAt = now; this.px = p.x; this.py = p.y; return; }
    if (now - this.stuckAt < 0.6) return;
    const moved = Math.hypot(p.x - this.px, p.y - this.py);
    this.stuckAt = now; this.px = p.x; this.py = p.y;
    if (moved > 14) { this.stuck = Math.max(0, this.stuck - 1); return; }
    this.stuck++;
    this.stats.stuck++;
    this.path = null;
    const a = this.rng() * TAU;
    this.nudge = { x: Math.cos(a), y: Math.sin(a), until: now + 0.3 };
    if (this.stuck >= 5) { this.stuck = 0; this.fail(); }
  }

  /** Turns a wanted direction a little when something is in the way right in front. */
  _steer(v) {
    const p = this.p, hot = !this.hazard && !this.nav.burns(p.x, p.y);
    const blocked = (a) => this.room.move.circleBlocked(p.x + Math.cos(a) * 20, p.y + Math.sin(a) * 20, 11) || (hot && this.nav.burns(p.x + Math.cos(a) * 24, p.y + Math.sin(a) * 24));
    const a0 = Math.atan2(v.y, v.x);
    if (!blocked(a0)) return v;
    for (const off of [0.6, 1.15, 1.7, 2.3]) for (const s of [this.side, -this.side]) {
      const a = a0 + off * s;
      if (!blocked(a)) { const m = Math.hypot(v.x, v.y); return { x: Math.cos(a) * m, y: Math.sin(a) * m }; }
    }
    return v;
  }

  // ---- fighting ---------------------------------------------------------------------------------
  /** Where to step while fighting: keep your distance with a gun, stay just out of reach with a bat. */
  _fightMove(now) {
    const p = this.p, f = this.foe;
    if (!f) return null;
    const w = p.weapon, isZ = f.kind === 'z', T = isZ ? ZOMBIES[f.ref.type] : null;
    const dx = f.ref.x - p.x, dy = f.ref.y - p.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    let mx = 0, my = 0;
    if (now >= this.sideAt) { this.side = this.rng() < 0.5 ? 1 : -1; this.sideAt = now + 0.5 + this.rng() * 1.1; }
    if (w.type === 'melee' || p.zombie) {
      const want = p.zombie ? 20 : w.range + (T?.radius ?? PLAYER.radius) - 14;
      if (d > want) { mx = ux; my = uy; } else if (isZ && d < want - 14 && this.crowd.n > 0) { mx = -ux; my = -uy; }
    } else {
      const keep = !isZ ? 150 : f.ref.type === 'boss' ? 230 : T.ranged ? 190 : 125;
      const far = Math.min(w.range * 0.82, isZ ? 330 : 360);
      if (isZ && this.crowd.near < keep) { // back off from everything that is close, not just the target
        const m = Math.hypot(this.crowd.x, this.crowd.y) || 1;
        mx = this.crowd.x / m + -uy * this.side * 0.35; my = this.crowd.y / m + ux * this.side * 0.35;
      } else if (d > far || !f.los) { mx = ux; my = uy; } else if (!isZ || T.ranged || f.ref.type === 'boss') { // sidestep
        const s = this.side * (0.35 + this.k.dodge * 0.65);
        mx = -uy * s; my = ux * s;
        if (d < keep) { mx -= ux * 0.6; my -= uy * 0.6; }
      }
    }
    const t = this.tether;
    if (t) { // don't get drawn too far away
      const hx = t.x - p.x, hy = t.y - p.y, hd = Math.hypot(hx, hy);
      if (hd > t.r) { const k = Math.min(1.6, (hd - t.r) / 60 + 0.5); mx += (hx / hd) * k; my += (hy / hd) * k; }
    }
    const m = Math.hypot(mx, my);
    if (m < 0.05) return null;
    return m > 1 ? { x: mx / m, y: my / m } : { x: mx, y: my };
  }

  _act(cmd, now) {
    const p = this.p, k = this.k;
    if (this.still) { // (only turns to whoever it is with)
      const max = k.turn * TICK_DT * 0.7;
      if (this.face !== undefined && this.face !== null) this.aim = wrap(this.aim + Math.max(-max, Math.min(max, wrap(this.face - this.aim))));
      cmd.aim = this.aim;
      this._unstick(now, false);
      return;
    }
    // 1. feet
    let v = null;
    const hz = this.hazard;
    if (hz) {
      const dx = p.x - hz.x, dy = p.y - hz.y, d = Math.hypot(dx, dy) || 1;
      if (d > hz.r + 26) this.hazard = null;
      else {
        const inwards = hz.inner && d < (hz.inner + hz.r) / 2; // a shock ring: the middle is safe too
        if (!(hz.inner && d < hz.inner - 26)) v = inwards ? { x: -dx / d, y: -dy / d } : { x: dx / d, y: dy / d };
        if (v && p.dashCd === 0 && Math.abs(d - (inwards ? hz.inner : hz.r)) > 20) cmd.dash = true;
      }
    } else if (this.nudge && now < this.nudge.until) v = this.nudge;
    else v = this.mode === 'fight' ? this._fightMove(now) : this._travel(now);
    if (v) { v = this._steer(v); cmd.mx = v.x; cmd.my = v.y; }
    if (v && p.burn > 0.4 && p.dashCd === 0 && this.rng() < k.dodge * 0.09 && ![40, 100].some((s) => this.nav.burns(p.x + v.x * s, p.y + v.y * s))) cmd.dash = true; // on fire: roll
    this._unstick(now, !!v && this.mode === 'job' && !hz);

    // 2. eyes and trigger
    let want = this.aim, shoot = false;
    const f = this.foe;
    if (f) { // where they are heading
      const r = f.ref;
      f.vx = f.vx * 0.7 + ((r.x - f.x) / TICK_DT) * 0.3; f.vy = f.vy * 0.7 + ((r.y - f.y) / TICK_DT) * 0.3;
      f.x = r.x; f.y = r.y;
    }
    const busy = this.work && !(this.mode === 'fight');
    if (f && f.los && !busy) {
      const w = p.weapon, d = Math.hypot(f.ref.x - p.x, f.ref.y - p.y);
      const t = w.type === 'ranged' ? (d / w.speed) * k.lead : 0;
      if (now >= this.errAt) { this.errAt = now + 0.45 + this.rng() * 0.6; this.err = (this.rng() + this.rng() - 1) * k.aim * 1.7; }
      const miss = f.kind === 'p' ? 1 + Math.min(1, Math.hypot(f.vx, f.vy) / 260) : 1; // people who keep moving are harder to hit
      want = Math.atan2(f.ref.y + f.vy * t - p.y, f.ref.x + f.vx * t - p.x) + (w.type === 'ranged' ? this.err * miss : 0);
      const reach = w.type === 'melee' ? w.range + (f.kind === 'z' ? f.ref.radius : PLAYER.radius) - 2 : Math.min(w.range, f.kind === 'p' ? SIGHT : 460);
      if (now >= this.burstAt) { this.holdFire = this.rng() > k.burst ? 1 : 0; this.burstAt = now + (this.holdFire ? 0.25 + this.rng() * 0.35 : 0.5 + this.rng() * 0.7); }
      shoot = d <= reach && now - f.since >= k.react * (f.kind === 'p' ? 1 : 0.7) && !this.holdFire && Math.abs(wrap(want - this.aim)) < (w.type === 'melee' ? 0.6 : 0.16 + 9 / d);
    } else if (this.work) {
      const wk = this.work, d = Math.hypot(wk.x - p.x, wk.y - p.y) - (wk.r ?? 0);
      want = Math.atan2(wk.y - p.y, wk.x - p.x);
      shoot = d <= p.weapon.range - 4 && Math.abs(wrap(want - this.aim)) < 0.5;
    } else if (v) want = Math.atan2(v.y, v.x);
    else if (this.face !== undefined && this.face !== null) want = this.face;
    const turn = wrap(want - this.aim), max = k.turn * TICK_DT * (f ? 1 : 0.7);
    this.aim = wrap(this.aim + Math.max(-max, Math.min(max, turn)));
    cmd.aim = this.aim;
    cmd.fire = shoot;

    // 3. Use
    if (this.useFor > 0) { this.useFor -= TICK_DT; cmd.use = true; }
  }

  /** What to do next. Set `mode`, `goal`, `work`, `tool`, `useFor`, `tether`. */
  decide() {}
}
