import { WEAPONS, AMMO, BAG, GEAR, RULES, VEHICLES, GUN_STARS, starPrice, bagRoom, inGas, insideHouse } from '@zd/shared';
import { PSTATE } from '../Player.js';
import { Brain, dist } from './Brain.js';
import { GUNS } from './Architect.js';

const TOOL = { wood: 'axe', stone: 'pickaxe', iron: 'pickaxe', gold: 'pickaxe' };
const NODE = { wood: 'tree', stone: 'rock', iron: 'iron', gold: 'gold' };
/** What a bot saves up for, and from which wave on. */
const GUN_PLAN = [['machete', 2], ['shotgun', 3], ['smg', 4], ['assault_rifle', 6], ['crossbow', 9]];
/** From which wave on it wants the first, the second and the third star for its best gun. */
const STAR_PLAN = [4, 7, 11];
const FAR = 2600; // from the base: nobody runs after a person who goes further away than this

/** Bots in the wave modes: gather, build, repair, buy, hold the base, help people up. Co-op, Homes and Versus. */
export class SurvivalBrain extends Brain {
  constructor(sys, p, skill, index, rng) {
    super(sys, p, skill, index, rng);
    this.arch = sys.architect(p.team);
    this.job = null;
    this.order = null; // {type: 'follow'|'defend'|'build', q, x, y, until}: somebody asked for something
    // in a shared base every other bot stays with a person, the rest look after the base
    this.buddy = sys.shared && index % 2 === 1;
    this.raids = sys.room.mode === 'competitive';
    this.raid = null; // {core, until}: on the way to somebody else's base
    this.raidAt = 150 + rng() * 150;
  }

  get pool() { return this.room.poolOf(this.p); }

  /** The base this bot looks after: its team's, or (Homes, once its own fell) the nearest friend's. */
  home() {
    const B = this.room.buildings, own = B.coreOf(this.p.team);
    if (own || this.room.rules.pvp) return own;
    let best = null, bd = Infinity;
    for (const c of B.core?.values() ?? []) { const d = dist(c, this.p); if (d < bd) { bd = d; best = c; } }
    return best;
  }

  /** The person this bot stays with right now (asked to follow, or it is their buddy). */
  _lead(now) {
    const o = this.order;
    if (o && o.until <= now) this.order = null;
    const home = this.home(), gone = (q) => home && dist(q, home) > FAR && dist(q, this.p) > 600;
    if (this.order?.type === 'follow' && this.order.q.alive && !this.order.q.zombie && !gone(this.order.q)) return this.order.q;
    if (!this.buddy || this.order) return null;
    let best = null, bd = Infinity;
    for (const q of this.room.players.values()) {
      if (q.bot || !q.alive || q.zombie || q.team !== this.p.team || gone(q)) continue;
      const d = dist(q, this.p);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  /** Somebody used a chat phrase. Returns true if this bot goes along with it. */
  heard(q, i) {
    const now = this.room.time;
    if (q.team !== this.p.team || !this.p.alive) return false;
    if (i === 0) this.order = { type: 'follow', q, until: now + 15 };
    else if (i === 1) this.order = { type: 'follow', q, until: now + 45 };
    else if (i === 2) this.order = { type: 'build', q, x: q.x, y: q.y, until: now + 45 };
    else if (i === 3) this.order = { type: 'defend', q, until: now + 45 };
    else return false;
    this.job = null;
    return true;
  }

  // ---------------------------------------------------------------------------------------------
  decide(now) {
    const p = this.p, room = this.room;
    this.work = null; this.tool = null; this.mode = 'job'; this.face = null;
    if (p.zombie) return this._hunt();
    const wm = room.waves.get(p.team) ?? (room.rules.pvp ? null : [...room.waves.values()][0]);
    const active = wm?.phase === 'active', wave = (wm?.wave ?? 0) + (active ? 0 : 1);
    const home = this.home(), lead = this._lead(now), anchor = lead ?? home;
    this.tether = anchor ? { x: anchor.x, y: anchor.y, r: lead ? 240 : 300 } : null;

    if (this._ride(lead, now)) return undefined;
    const pad = this._pad(now);
    if (pad) this.tether = { x: pad.x, y: pad.y, r: pad.clear - 120 };
    const down = this._fallen();
    if (down && (this.crowd.near > 60 || this.crowd.n < 4) && !(pad && inGas(pad, down.x, down.y))) return this._helpUp(down);
    if (this.foe && this._engage(active, pad ?? anchor)) { this.mode = 'fight'; this.job = null; return undefined; }
    if (pad) { const a = this.i * 2.1 + 0.6; this.job = null; this.goTo(pad.x + Math.cos(a) * 150, pad.y + Math.sin(a) * 150, 34, 'pad'); return undefined; }
    if (this.raids && home && this._raid(now, home)) return undefined;

    const threat = active && home ? this._nearHome(home) : null;
    if (threat) { // zombies at the walls and nobody in sight yet: go and look
      const a = Math.atan2(threat.y - home.y, threat.x - home.x);
      this.goTo(home.x + Math.cos(a) * 100, home.y + Math.sin(a) * 100, 40, 'guard');
      return undefined;
    }
    const calm = home ? this.arch.calm() : 0; // seconds before it gets busy at the base
    if (home && !lead && calm < dist(p, home) / 150 + 1.5 && dist(p, home) > 240) { this.job = null; this.goTo(home.x, home.y, 130, 'home'); return undefined; }

    if (this.order?.type === 'defend' && home && dist(p, home) > 170) { this.job = null; this.goTo(home.x, home.y, 130, 'home'); return undefined; }
    if (this.order?.type === 'build' && this._buildFor(now)) return undefined;

    if (home && !lead && this._repair(home)) return undefined;
    if (home && this._shop(wave, home)) return undefined;
    if (home && !lead && this._build(wave, now)) return undefined;
    this._bag(wave);
    if (p.health < p.maxHealth * 0.5 && calm > 16 && this._loot(now, home ?? p, 620)) return undefined;
    // what is missing for the plan, close to whoever or whatever we stay with
    const range = lead ? 330 : Math.min(1300, Math.max(340, (calm - 5) * 70));
    if (this._gather(now, wave, anchor ?? p, range)) return undefined;
    // nothing to do: stay close, look around
    if (lead) this.goTo(lead.x + this.side * 34, lead.y + 30, 85, 'lead');
    else if (home) { const a = this.i * 2.1 + 0.6; this.goTo(home.x + Math.cos(a) * 110, home.y + Math.sin(a) * 110, 34, 'guard'); this.face = a; } else this.stay();
    return undefined;
  }

  /** Is this enemy worth a fight, or can the turrets have it? */
  _engage(active, anchor) {
    const f = this.foe, p = this.p;
    if (f.kind === 'p') return f.d < 420;
    if (f.d < 200) return true;
    if (!this.hasGun) return f.d < 240;
    if (!anchor) return true;
    return active && Math.hypot(f.ref.x - anchor.x, f.ref.y - anchor.y) < 470 && Math.hypot(p.x - anchor.x, p.y - anchor.y) < 520;
  }

  /** The zombie closest to the base, if one is close at all. */
  _nearHome(home) {
    let best = null, bd = 330;
    this.room.zhash.forEachNear(home.x, home.y, 330, (z) => { if (z.dead || !this.mine(z)) return; const d = dist(z, home); if (d < bd) { bd = d; best = z; } });
    return best;
  }

  /** Whoever we go with is driving: hop in (passengers can shoot), and stay in until they get out. */
  _ride(lead, now) {
    const p = this.p;
    if (p.seatOf) { this.stay(); this.tether = null; if (this.foe) this.mode = 'fight'; return true; }
    if (!lead?.riding || lead.passengers.length + 1 >= VEHICLES[lead.riding].seats || dist(p, lead) > 300) return false;
    if (dist(p, lead) > 55) this.goTo(lead.x, lead.y, 45, 'car');
    else { this.stay(); if (now > (this.useAt ?? 0)) { this.useFor = 0.1; this.useAt = now + 0.8; } }
    return true;
  }

  /** Somebody took us along to where the helicopter lands. There is gas all around it: wait there with them (after a while alone, try to get home). */
  _pad(now) {
    const l = this.room.heli.place;
    if (!l || dist(this.p, l) > l.clear) { this.padAt = 0; return null; }
    if (!this.padAt || [...this.room.players.values()].some((q) => !q.bot && q.state <= PSTATE.DOWNED && dist(q, l) < l.clear)) this.padAt = now;
    return now - this.padAt < 20 ? l : null;
  }

  /** Versus: with a good gun and nothing to do at home, now and then visit somebody else's base. */
  _raid(now, home) {
    const p = this.p, room = this.room, calm = this.arch.calm();
    let r = this.raid;
    if (!r) {
      if (now < this.raidAt) return false;
      this.raidAt = now + 60 + this.rng() * 90;
      const armed = p.owned.some((id) => WEAPONS[id].cost && WEAPONS[id].type === 'ranged' && this.ammoFor(id) > WEAPONS[id].magazine * 1.5);
      if (!armed || p.health < p.maxHealth * 0.8 || this.rng() > this.k.dodge) return false;
      let best = null, bs = Infinity;
      for (const c of room.buildings.core.values()) { if (c.team === p.team) continue; const s = dist(c, p) * (0.7 + this.rng() * 0.7); if (s < bs) { bs = s; best = c; } }
      if (!best || calm < dist(best, p) / 82 + 8) return false; // there and back before the zombies come
      r = this.raid = { core: best, until: now + dist(best, p) / 165 + 24 };
    }
    if (!room.buildings.list.has(r.core.id) || now > r.until || p.health < p.maxHealth * 0.45 || calm < dist(p, home) / 165 + 2 || this.avoided('raid')) { this.raid = null; this.goal = null; return false; }
    this.tether = null;
    if (dist(p, r.core) > 350) { this.goTo(r.core.x, r.core.y, 310, 'raid'); return true; }
    let best = null, bs = Infinity; // guns first, then whatever stands closest
    for (const b of room.buildings.list.values()) {
      if (b.team !== r.core.team) continue;
      const s = dist(b, p) * (GUNS.has(b.type) ? 0.6 : b.type === 'core' ? 0.8 : 1);
      if (s < bs) { bs = s; best = b; }
    }
    if (best && dist(best, p) < p.weapon.range - 20) { this.stay(); this.work = { x: best.x, y: best.y, r: Math.max(best.w, best.h) * 14 }; } else this.goTo(r.core.x, r.core.y, 140, 'raid!');
    return true;
  }

  // ---- jobs ---------------------------------------------------------------------------------------
  _fallen() {
    let best = null, bd = 720;
    for (const q of this.room.players.values()) {
      if (q === this.p || q.state !== PSTATE.DOWNED || (this.room.rules.pvp && q.team !== this.p.team)) continue;
      const d = dist(q, this.p) + (q.bot ? 150 : 0);
      if (d < bd && !this.avoided(`up:${q.id}`) && !this.arch.taken(`up:${q.id}`, this.p.id)) { bd = d; best = q; }
    }
    return best;
  }

  _helpUp(q) {
    this.arch.claim(`up:${q.id}`, this.p.id, 2);
    this.goTo(q.x, q.y, 26, `up:${q.id}`);
    if (dist(q, this.p) < RULES.reviveRange - 6) this.useFor = 0.6;
  }

  _repair(home) {
    const b = this.arch.broken(this.p, home.hp < home.maxHp * 0.6 ? 0.95 : 0.6);
    if (!b) return false;
    this.arch.claim(`fix:${b.id}`, this.p.id, 4);
    if (dist(b, this.p) < 300) return this.act1({ t: 'repair', id: b.id }).ok;
    this.goTo(b.x, b.y, 240, `fix:${b.id}`);
    return true;
  }

  _build(wave, now) {
    const p = this.p, plan = this.arch.next(p, wave).filter((it) => !this.avoided(it.key));
    this.want = plan[0]?.cost ?? null;
    const item = plan.find((it) => this.pool.can(it.cost)); // the first one we can pay for: never wait for steel we can't get
    if (!item) return false;
    this.arch.claim(item.key, p.id, 5);
    const x = item.x ?? (item.tx + 1) * 32, y = item.y ?? (item.ty + 1) * 32, d = Math.hypot(x - p.x, y - p.y);
    if (d > 330 || d < 36) { this.goTo(x, y, d < 36 ? 0 : 280, item.key); if (d < 36) { this.goTo(x + this.side * 70, y + 60, 24, `${item.key}!`); } return true; }
    if (now < (this.buildAt ?? 0)) return true;
    this.buildAt = now + 0.45 + this.rng() * 0.5; // one thing at a time, like a person
    this.face = Math.atan2(y - p.y, x - p.x);
    const r = item.upgrade ? this.act1({ t: 'upgrade', id: item.upgrade }) : this.act1({ t: 'build', type: item.type, tx: item.tx, ty: item.ty, rot: item.rot });
    if (!r.ok) this.avoid.set(item.key, now + 8);
    return true;
  }

  /** "Build here!": a gun next to whoever asked. */
  _buildFor(now) {
    const o = this.order, p = this.p, type = this.pool.can({ stone: 30, iron: 18 }) ? 'machine_gun_turret' : 'basic_turret';
    const cost = type === 'basic_turret' ? { wood: 30, stone: 26 } : { stone: 30, iron: 18 };
    if (!this.pool.can(cost)) { this.want = cost; return this._gather(now, 1, o, 700); }
    if (Math.hypot(o.x - p.x, o.y - p.y) > 250) { this.goTo(o.x, o.y, 170, 'order'); return true; }
    const tx = Math.floor(o.x / 32), ty = Math.floor(o.y / 32);
    for (const [dx, dy] of [[1, -1], [-2, -1], [0, 1], [0, -3], [2, 1], [-3, 1], [3, -2], [-1, 3]]) if (this.act1({ t: 'build', type, tx: tx + dx, ty: ty + dy }).ok) break;
    this.order = null;
    return true;
  }

  _bag(wave) {
    const cost = BAG.upgrade[this.p.bagLv - 1];
    if (cost && this.p.bagLv < 1 + wave / 3 && this.pool.can(cost)) this.act1({ t: 'bag' });
  }

  /** Something to buy that this bot can pay for right now. */
  _wish(wave) {
    const p = this.p, pool = this.pool;
    for (const id of p.owned) {
      const w = WEAPONS[id];
      if (w.type !== 'ranged') continue;
      const low = id === 'pistol' ? ((wave % 5) ? 60 : 130) : w.magazine * 2; // bosses take a lot of ammo
      if (p.reserve[w.ammo] < low && pool.can(AMMO[w.ammo].cost)) return { what: 'ammo', item: w.ammo };
    }
    if (p.infected > 0 && p.gear.antidote < 1 && pool.can(GEAR.antidote.cost)) return { what: 'gear', item: 'antidote' };
    const guns = p.owned.filter((id) => WEAPONS[id].cost).length;
    if (guns < 1 + wave / 4) for (const [id, from] of GUN_PLAN) if (wave >= from && !p.weapons.has(id) && pool.can(WEAPONS[id].cost)) return { what: 'weapon', item: id };
    return null;
  }

  /** The gun that is to get its next star now: its best one, if the station is good enough and there is enough to pay for it. */
  _star(wave, st) {
    const p = this.p, dps = (id) => { const w = p.gunOf(id); return (w.damage * w.pellets) / w.interval; };
    const id = p.owned.filter((g) => GUN_STARS[g]).sort((a, b) => dps(b) - dps(a))[0], n = p.starsOf(id), price = starPrice(id, n);
    return price && wave >= STAR_PLAN[n] && st.level > n && this.pool.can(price) ? id : null;
  }

  _shop(wave, home) {
    const wish = this._wish(wave);
    if (!wish && wave < STAR_PLAN[0]) return false;
    let st = null;
    for (const b of this.room.buildings.list.values()) if (b.type === 'crafting_station' && b.team === this.p.team && dist(b, home) < 700 && !(st?.level >= b.level)) st = b;
    const gun = st && !wish ? this._star(wave, st) : null;
    if (!st || !(wish || gun)) return false;
    if (dist(st, this.p) > RULES.craftRange - 25) { this.goTo(st.x, st.y, 150, 'shop'); return !this.failed; }
    this.act1(gun ? { t: 'star', w: gun } : { t: 'buy', ...wish });
    return false; // and on with the next thing
  }

  /** Which resource to get: what the plan is short of, else whatever there is most room for. */
  _short(wave) {
    const res = this.pool.res, want = this.want;
    const list = [];
    if (want) for (const [r, n] of Object.entries(want)) if (res[r] < n) list.push([r, (n - res[r]) / n]);
    list.sort((a, b) => b[1] - a[1]);
    const out = list.map(([r]) => r);
    // nothing in particular: a stock of everything, stone first (it takes the longest)
    const full = { wood: 90, stone: 160, iron: wave >= 3 ? 60 : 0 };
    for (const r of ['iron', 'stone', 'wood'].sort((a, b) => res[a] / (full[a] || 1) - res[b] / (full[b] || 1))) if (!out.includes(r) && res[r] < full[r]) out.push(r);
    return out.filter((r) => bagRoom(res, this.pool.slots, r) > 0);
  }

  _gather(now, wave, center, range) {
    const p = this.p;
    let j = this.job;
    if (j?.type === 'loot' && j.only && now < j.until && !this.failed && this._loot(now, center, range, j.only)) return true;
    const good = j?.type === 'gather' && j.node.alive && now < j.until && !this.failed && dist(j.node.o, center) < range + 160 && bagRoom(this.pool.res, this.pool.slots, j.res) > 0;
    if (!good) {
      j = null;
      if (now < (this.idleTill ?? 0)) return false;
      for (const res of this._short(wave)) {
        const node = this._node(NODE[res], center, range);
        if (node) { j = { type: 'gather', res, node, until: now + 26, key: `n${node.o.id}` }; break; }
        if (res === 'iron' && this.want?.iron && range > 600 && this._loot(now, center, range, 'wreck')) return true; // scrap will do
      }
      this.job = j;
      if (!j) { this.idleTill = now + 2.5; return false; }
    }
    const o = j.node.o;
    this.arch.claim(j.key, p.id, 2);
    this.tool = TOOL[j.res];
    if (dist(p, o) - o.r <= 40) { this.stay(); this.work = { x: o.x, y: o.y, r: o.r }; } else this.goTo(o.x, o.y, o.r + 38, j.key);
    return true;
  }

  _node(kind, center, range) {
    const p = this.p, nests = this.room.map.nests, pad = this.room.heli.place;
    let best = null, bs = Infinity;
    for (const n of this.room.resources.nodesAt.near(center.x, center.y, range)) {
      if (!n.alive || n.kind !== kind || (pad && inGas(pad, n.o.x, n.o.y))) continue;
      const o = n.o, dc = Math.hypot(o.x - center.x, o.y - center.y);
      if (dc > range) continue;
      const s = Math.hypot(o.x - p.x, o.y - p.y) + dc * 0.5;
      if (s >= bs || this.avoided(`n${o.id}`) || this.arch.taken(`n${o.id}`, p.id)) continue;
      if (nests.some((q) => Math.hypot(q.x - o.x, q.y - o.y) < 220)) continue;
      bs = s; best = n;
    }
    return best;
  }

  /** Search a house or a wreck nearby (supplies, sometimes a first-aid kit or a gun). */
  _loot(now, center, range, only = null) {
    const p = this.p, R = this.room.resources, pad = this.room.heli.place;
    let j = this.job;
    if (!(j?.type === 'loot' && now < j.until && !this.failed && (j.c.searched.get(p.id) ?? -1) < now)) {
      let best = null, bs = Infinity;
      for (const c of R.cratesAt.near(center.x, center.y, range)) {
        if ((c.searched.get(p.id) ?? -1) > now || (only && c.o.kind !== only) || this.avoided(`c${c.o.id}`) || (pad && inGas(pad, c.o.x, c.o.y))) continue;
        const dc = Math.hypot(c.o.x - center.x, c.o.y - center.y);
        if (dc > range) continue;
        const s = Math.hypot(c.o.x - p.x, c.o.y - p.y) + dc * 0.3;
        if (s < bs) { bs = s; best = c; }
      }
      if (!best) { this.job = null; return false; }
      j = this.job = { type: 'loot', c: best, only, until: now + 22, key: `c${best.o.id}` };
    }
    const o = j.c.o, h = o.house !== undefined ? R.houses.get(o.house) : null;
    const y = h ? o.y + 26 : o.y; // stand in front of the cupboard, not in the wall
    if (Math.hypot(o.x - p.x, y - p.y) < (o.w ? Math.max(o.w, o.h) / 2 + 40 : 44) && (!h || insideHouse(h, p.x, p.y))) {
      this.stay();
      if (this.useFor <= 0) { if (now > (this.useAt ?? 0)) { this.useFor = 0.1; this.useAt = now + 0.7; } }
    } else this.goTo(o.x, y, o.w ? Math.max(o.w, o.h) / 2 + 26 : 20, j.key);
    return true;
  }

  /** The bite won: for a while this bot is one of them, and goes after the living. */
  _hunt() {
    const p = this.p;
    let best = null, bd = Infinity;
    for (const q of this.room.players.values()) { if (q === p || !q.alive || q.zombie) continue; const d = dist(q, p); if (d < bd) { bd = d; best = q; } }
    this.tether = null;
    if (this.foe) { this.mode = 'fight'; return; }
    if (best) this.goTo(best.x, best.y, 30, 'hunt'); else this.stay();
  }
}
