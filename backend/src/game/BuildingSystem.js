import {
  BUILDINGS, TILE_SIZE, RULES, checkPlacement, buildingHp, upgradeCost, repairCost, refundOf, turretStats, MAX_BUILDING_LEVEL, costFor, MEND_RADIUS, XP, buildXp,
} from '@zd/shared';
import { PSTATE } from './Player.js';

const fail = (error) => ({ ok: false, error });

/** Server-side buildings: placement, upgrades, repair, demolition and the active ones (turrets, traps...). */
export class BuildingSystem {
  constructor(room) {
    this.room = room;
    this.n = room.map.n; // tiles on each side of the map
    this.list = new Map(); // id -> building
    this.occ = new Map(); // tile index -> building id
    this.byCollider = new Map(); // 'b<id>' -> building
    this.paid = new Map(); // tile index -> the highest building level that has brought XP there
    this.version = 0; // bumps whenever navigation costs change
    this._cost = new Uint16Array(this.n * this.n); // (see navCost)
    this._costAt = []; // where it is more than 0
    this._costVersion = -1;
  }

  occupied = (tx, ty) => this.occ.has(ty * this.n + tx);

  _netOf(b) { return { id: b.id, type: b.type, team: b.team, owner: b.ownerId, tx: b.tx, ty: b.ty, rot: b.rot, lv: b.level, hp: Math.round(b.hp), mx: b.maxHp, open: b.open }; }
  netList() { return [...this.list.values()].map((b) => this._netOf(b)); }

  _create(type, team, ownerId, tx, ty, rot, w, h, x, y) {
    const def = BUILDINGS[type];
    const b = {
      id: this.room.nextId(), type, team, ownerId, tx, ty, rot, w, h, x, y,
      level: 1, hp: def.hp[0], maxHp: def.hp[0], open: false, collider: null,
      cool: 0, acc: 0, aim: 0, solid: 1, // (times the usual health: a Builder's Solid Work)
    };
    this.list.set(b.id, b);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.occ.set((ty + j) * this.n + tx + i, b.id);
    if (def.blocks) this._addCollider(b);
    this.version++;
    return b;
  }

  _addCollider(b) {
    b.collider = { id: `b${b.id}`, x: b.x, y: b.y, w: b.w * TILE_SIZE, h: b.h * TILE_SIZE };
    this.room.move.add(b.collider);
    this.byCollider.set(b.collider.id, b);
  }
  _dropCollider(b) {
    if (!b.collider) return;
    this.room.move.remove(b.collider.id);
    this.byCollider.delete(b.collider.id);
    b.collider = null;
  }

  /** Create the objective / base (not paid for, cannot be demolished). */
  addCore(team, x, y) {
    const tx = Math.round(x / TILE_SIZE) - 1, ty = Math.round(y / TILE_SIZE) - 1;
    const b = this._create('core', team, null, tx, ty, 0, 2, 2, (tx + 1) * TILE_SIZE, (ty + 1) * TILE_SIZE);
    b.maxHp = b.hp = Math.round(this.room.cfg.coreHp * this.room.ease.core);
    this.core = this.core ?? new Map();
    this.core.set(team, b);
    return b;
  }

  coreOf(team) { return this.core?.get(team) ?? null; }

  // ---- player actions -------------------------------------------------------
  /**
   * XP for a new building or level: only once for every spot, so selling it and building it again pays nothing.
   * @returns {{xp: number, spots: number[]}} how much, and for which spots
   */
  _reward(p, b, cost) {
    const spots = [];
    for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
      const t = (b.ty + j) * this.n + b.tx + i;
      if ((this.paid.get(t) ?? 0) >= b.level) continue;
      this.paid.set(t, b.level);
      spots.push(t);
    }
    const xp = (buildXp(cost) * spots.length) / (b.w * b.h);
    this.room.addXp(p, xp);
    return { xp, spots };
  }

  /** May `p` build this there (whatever it costs and wherever they stand)? */
  check(p, { type, tx, ty, rot = 0 }) {
    const room = this.room;
    return checkPlacement({ type, tx, ty, rot }, {
      solid: room.move,
      decor: room.decor,
      occupied: this.occupied,
      restricted: (x0, y0, x1, y1) => room.rules.restricted(p, x0, y0, x1, y1),
    });
  }

  place(p, { type, tx, ty, rot = 0 }) {
    const room = this.room;
    if (!p.alive) return fail('not_alive');
    if (p.riding || p.seatOf) return fail('riding');
    if (p.zombie) return fail('you_are_a_zombie');
    if (room.rules.noBuild) return fail('no_building_in_this_mode');
    const def = BUILDINGS[type];
    if (!def || def.unbuildable) return fail('unknown_building');
    const res = this.check(p, { type, tx, ty, rot });
    if (!res.ok) return fail(res.reason);
    if (Math.hypot(res.x - p.x, res.y - p.y) > RULES.buildRange) return fail('too_far');
    const pool = room.poolOf(p), cost = costFor(def.build, p.mods.build); // (an Engineer pays less)
    if (!pool.can(cost)) return fail('cannot_afford');
    if (def.blocks) {
      const x0 = res.x - (res.w * TILE_SIZE) / 2, x1 = res.x + (res.w * TILE_SIZE) / 2;
      const y0 = res.y - (res.h * TILE_SIZE) / 2, y1 = res.y + (res.h * TILE_SIZE) / 2;
      for (const q of room.players.values()) {
        if (q.state === PSTATE.ELIMINATED) continue;
        const nx = Math.max(x0, Math.min(q.x, x1)), ny = Math.max(y0, Math.min(q.y, y1));
        if ((q.x - nx) ** 2 + (q.y - ny) ** 2 < 14 * 14) return fail('player_in_the_way');
      }
      for (const z of room.zombies.values()) {
        const nx = Math.max(x0, Math.min(z.x, x1)), ny = Math.max(y0, Math.min(z.y, y1));
        if ((z.x - nx) ** 2 + (z.y - ny) ** 2 < (z.radius + 2) ** 2) return fail('zombie_in_the_way');
      }
    }
    pool.spend(cost);
    const b = this._create(type, room.teamOf(p), p.id, tx, ty, rot, res.w, res.h, res.x, res.y);
    this._harden(b, p);
    if (type === 'storage') room.recomputeCaps();
    p.built++;
    b.fresh = { until: room.time + RULES.undoSeconds, cost, ...this._reward(p, b, def.build) };
    room.event({ k: 'b+', b: this._netOf(b) });
    room.fx('build', b.x, b.y, {});
    return { ok: true, id: b.id };
  }

  /** Several of the same with one stroke. Where one of them cannot stand it is left out; when the bag is empty that was it. */
  row(p, { type, at }) {
    const ids = [];
    let error;
    for (const [tx, ty] of at) {
      const r = this.place(p, { type, tx, ty });
      if (r.ok) ids.push(r.id); else error ??= r.error;
      if (r.error === 'cannot_afford') break;
    }
    return ids.length ? { ok: true, ids } : fail(error);
  }

  /** It has been of use to somebody (a turret has fired, a station has sold something …): no taking back any more. */
  used(b) { if (b.fresh) b.fresh = null; }

  /**
   * Take back what you have just built: you get all of it back, and its XP is gone again. That works for a few seconds,
   * and only while it is as new: nobody has used it (see above), and it has no scratch. After that it can be demolished.
   */
  undo(p, ids) {
    const pool = this.room.poolOf(p);
    let n = 0, error;
    for (const id of ids) {
      const [b, err] = this._manage(p, id);
      if (err) { error ??= err.error; continue; }
      const f = b.fresh;
      if (!f || b.ownerId !== p.id || f.until < this.room.time || b.level > 1 || b.hp < b.maxHp) { error ??= 'too_late'; continue; }
      p.xpOwed += f.xp; // (and the spots pay again)
      for (const t of f.spots) this.paid.delete(t);
      p.built--;
      this.remove(b, 'undo');
      pool.refund(f.cost);
      n++;
    }
    return n ? { ok: true, n } : fail(error);
  }

  /** A building gets the health for its level and for whoever works on it. What it gains is there at once. */
  _harden(b, p) {
    b.solid = Math.max(b.solid, p?.mods.solid ?? 1);
    const max = Math.round(buildingHp(b.type, b.level) * b.solid);
    b.hp += max - b.maxHp;
    b.maxHp = max;
  }

  /** `p` has learned something: what they have built so far gets better, too. */
  ownerLearns(p) {
    if (p.mods.solid > 1) for (const b of this.list.values()) if (b.ownerId === p.id && b.solid < p.mods.solid) { this._harden(b, p); this._emitUpdate(b); }
  }

  _manage(p, id) {
    const b = this.list.get(id);
    if (!b) return [null, fail('not_found')];
    if (!p.alive) return [null, fail('not_alive')];
    if (!this.room.rules.canManage(p, b)) return [null, fail('not_yours')];
    if (Math.hypot(b.x - p.x, b.y - p.y) > RULES.buildRange) return [null, fail('too_far')];
    return [b, null];
  }

  upgrade(p, id) {
    const [b, err] = this._manage(p, id);
    if (err) return err;
    if (b.type === 'core') return fail('not_upgradable');
    const price = upgradeCost(b.type, b.level), cost = costFor(price, p.mods.build);
    if (!cost) return fail('max_level');
    const pool = this.room.poolOf(p);
    if (!pool.can(cost)) return fail('cannot_afford');
    pool.spend(cost);
    b.level++;
    this._harden(b, p);
    if (b.type === 'storage') this.room.recomputeCaps();
    this._reward(p, b, price);
    this._emitUpdate(b);
    this.room.fx('upgrade', b.x, b.y, {});
    return { ok: true };
  }

  repair(p, id) {
    const [b, err] = this._manage(p, id);
    if (err) return err;
    const cost = costFor(repairCost(b.type, b.hp, b.maxHp), p.mods.build);
    if (!cost) return fail('full_health');
    const pool = this.room.poolOf(p);
    if (!pool.can(cost)) return fail('cannot_afford');
    pool.spend(cost);
    let mended = b.maxHp - b.hp;
    b.hp = b.maxHp;
    this._emitUpdate(b);
    this.room.fx('repair', b.x, b.y, {});
    if (p.mods.mend) for (const o of this.list.values()) { // an Engineer's repair is good for everything around it, except the crystal
      if (o === b || o.team !== b.team || o.type === 'core' || o.hp >= o.maxHp || Math.hypot(o.x - b.x, o.y - b.y) > MEND_RADIUS + p.mods.mendFar) continue;
      const part = Math.min(o.maxHp - o.hp, o.maxHp * p.mods.mend);
      o.hp += part;
      mended += part;
      this._emitUpdate(o);
      this.room.fx('repair', o.x, o.y, {});
    }
    this.room.addXp(p, mended * XP.repair);
    return { ok: true };
  }

  /** Everything of theirs within reach that is damaged, the worst first, as far as the bag goes. */
  repairAll(p) {
    const list = [...this.list.values()].filter((b) => b.hp < b.maxHp && !this._manage(p, b.id)[1]).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    let n = 0, error = p.alive ? 'full_health' : 'not_alive';
    for (const b of list) {
      if (b.hp >= b.maxHp) continue; // (an Engineer has mended it along with another)
      const r = this.repair(p, b.id);
      if (r.ok) n++; else error = r.error;
    }
    return n ? { ok: true, n } : fail(error);
  }

  demolish(p, id) {
    const [b, err] = this._manage(p, id);
    if (err) return err;
    if (b.type === 'core') return fail('not_demolishable');
    const refund = refundOf(b.type, b.level);
    const frac = b.hp / b.maxHp;
    const pool = this.room.poolOf(p);
    for (const [r, n] of Object.entries(refund)) pool.add(r, Math.floor(n * frac));
    this.remove(b, 'demolish');
    return { ok: true };
  }

  /**
   * Doors open by themselves while a friendly player stands right in front of (or in) the doorway,
   * and close again once nobody is there. The zone is deliberately small: you have to walk up to it.
   */
  _autoGates() {
    const room = this.room;
    for (const b of this.list.values()) {
      if (!BUILDINGS[b.type].gate) continue;
      const horiz = b.w >= b.h;
      const hw = (b.w * TILE_SIZE) / 2, hh = (b.h * TILE_SIZE) / 2;
      const along = horiz ? hw : hh, across = (horiz ? hh : hw) + 20; // in line with the door, up to 20 units in front/behind
      let want = false;
      for (const q of room.players.values()) {
        if (!q.alive || q.zombie || q.team !== b.team) continue;
        const da = Math.abs(horiz ? q.x - b.x : q.y - b.y), dc = Math.abs(horiz ? q.y - b.y : q.x - b.x);
        if (da <= along - 4 && dc <= across) { want = true; break; }
      }
      if (want !== b.open) this.setGate(b, want); // closing waits while anyone is still in the doorway
    }
  }
  setGate(b, open) {
    if (open === b.open) return { ok: true };
    if (!open) { // closing: refuse if someone stands in the doorway
      const x0 = b.x - (b.w * TILE_SIZE) / 2, x1 = b.x + (b.w * TILE_SIZE) / 2, y0 = b.y - (b.h * TILE_SIZE) / 2, y1 = b.y + (b.h * TILE_SIZE) / 2;
      const inside = (e, r) => { const nx = Math.max(x0, Math.min(e.x, x1)), ny = Math.max(y0, Math.min(e.y, y1)); return (e.x - nx) ** 2 + (e.y - ny) ** 2 < r * r; };
      for (const q of this.room.players.values()) if (q.state !== PSTATE.ELIMINATED && inside(q, 13)) return fail('something_in_the_way');
      for (const z of this.room.zombies.values()) if (inside(z, z.radius)) return fail('something_in_the_way');
      this._addCollider(b);
    } else this._dropCollider(b);
    b.open = open;
    this.version++;
    this._emitUpdate(b);
    return { ok: true };
  }

  _emitUpdate(b) { this.room.eventKeyed(`b${b.id}`, { k: 'b~', id: b.id, lv: b.level, hp: Math.round(b.hp), mx: b.maxHp, open: b.open }); }

  // ---- damage / removal -----------------------------------------------------
  damage(b, amount, source) {
    if (!this.list.has(b.id) || amount <= 0) return false;
    b.hp -= amount;
    if (b.hp <= 0) { this.remove(b, 'destroyed', source); return true; }
    this._emitUpdate(b);
    return false;
  }

  remove(b, why, source) {
    if (!this.list.delete(b.id)) return;
    for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) this.occ.delete((b.ty + j) * this.n + b.tx + i);
    this._dropCollider(b);
    this.version++;
    if (b.type === 'storage') this.room.recomputeCaps();
    this.room.event({ k: 'b-', id: b.id, why });
    if (why === 'destroyed') this.room.fx('bdie', b.x, b.y, { w: b.w });
    if (b.type === 'core') { this.core?.delete(b.team); this.room.rules.onCoreDestroyed(b, source); }
    else this.room.rules.onBuildingDestroyed?.(b, source);
  }

  removeTeam(team) { for (const b of [...this.list.values()]) if (b.team === team) this.remove(b, 'collapse'); }

  /** Extra navigation cost per tile for zombies (buildings can be bashed through, at a price). */
  navCost() {
    const c = this._cost;
    if (this._costVersion === this.version) return c;
    for (const t of this._costAt) c[t] = 0;
    this._costAt.length = 0;
    for (const b of this.list.values()) {
      if (!BUILDINGS[b.type].blocks || b.open) continue;
      const cost = Math.min(900, 60 + Math.round(b.hp / 8));
      for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) { const t = (b.ty + j) * this.n + b.tx + i; c[t] = cost; this._costAt.push(t); }
    }
    this._costVersion = this.version;
    return c;
  }

  hasPower(team) { for (const b of this.list.values()) if (b.team === team && b.type === 'generator') return true; return false; }

  // ---- active buildings -----------------------------------------------------
  /** A turret, trap or mine hits as hard as whoever built it: their level and skills count. */
  _power(b) {
    const p = this.room.players.get(b.ownerId);
    return p ? this._powerOf(p, b) : b.power ?? 1;
  }
  _powerOf(p, b) { return p.dmgMult * p.mods.towers * (BUILDINGS[b.type].mine ? p.mods.boom : 1); }

  /** Somebody leaves: what they built stays as strong as it is. */
  ownerLeaves(p) { for (const b of this.list.values()) if (b.ownerId === p.id) b.power = this._powerOf(p, b); }

  /** Self-Repair: what some players have built mends itself, a little every second. */
  _selfRepair() {
    const { room } = this;
    for (const p of room.players.values()) {
      if (p.mods.fix) for (const b of this.list.values()) if (b.ownerId === p.id && b.hp < b.maxHp) { b.hp = Math.min(b.maxHp, b.hp + b.maxHp * p.mods.fix); this._emitUpdate(b); }
    }
  }

  update(dt) {
    const room = this.room;
    if (room.tick_n % 2 === 0) this._autoGates();
    if (room.tick_n % room.tickRate === 0) this._selfRepair();
    for (const b of this.list.values()) {
      const def = BUILDINGS[b.type];
      if (def.turret) this._turret(b, def, dt);
      else if (def.trap) this._trap(b, def, dt);
      else if (def.mine) this._mine(b, def, dt);
      else if (def.frost) this._frost(b, def, dt);
      else if (def.generator) {
        b.acc += dt;
        if (b.acc >= def.generator.every) {
          b.acc -= def.generator.every;
          // gold goes into the bag of whoever built it (if they're still in the match)
          const owner = room.players.get(b.ownerId);
          if (owner) { const n = room.resources.give(owner, 'gold', def.generator.gold[b.level - 1]); if (n) room.fx('gold', b.x, b.y, { n }); }
        }
      } else if (def.repairer) {
        b.acc += dt;
        if (b.acc >= 0.5) {
          b.acc -= 0.5;
          const heal = def.repairer.hps[b.level - 1] * 0.5;
          for (const o of this.list.values()) {
            if (o.team !== b.team || o.hp >= o.maxHp) continue;
            if (Math.hypot(o.x - b.x, o.y - b.y) > def.repairer.radius) continue;
            o.hp = Math.min(o.maxHp, o.hp + heal * (o.type === 'core' ? 0.5 : 1));
            this._emitUpdate(o);
            this.used(b);
          }
        }
      }
    }
  }

  _turret(b, def, dt) {
    const due = b.cool < dt - 1e-6; // its next shot falls into this tick
    b.cool -= dt;
    if (!due) return;
    const st = turretStats(b.type, b.level);
    const room = this.room;
    let best = null, bd = st.range;
    room.zhash.forEachNear(b.x, b.y, st.range, (z) => {
      const d = Math.hypot(z.x - b.x, z.y - b.y);
      if (d < bd) { bd = d; best = z; }
    });
    for (const q of room.players.values()) { // enemy players in PvP, and turned players always
      if (!q.alive || q.invuln > 0 || !room.hostileTo(b.team, q)) continue;
      const d = Math.hypot(q.x - b.x, q.y - b.y);
      if (d < bd) { bd = d; best = q; }
    }
    if (!best) { b.cool = Math.max(0, b.cool); return; }
    // lead the target a little for fast zombies
    const ang = Math.atan2(best.y - b.y, best.x - b.x) + (Math.random() - 0.5) * 2 * st.spread;
    b.cool += st.interval;
    this.used(b);
    room.combat.spawn({
      kind: st.kind, x: b.x + Math.cos(ang) * 22, y: b.y + Math.sin(ang) * 22, angle: ang,
      speed: st.speed, range: st.range, damage: st.damage * this._power(b), ownerId: b.ownerId, team: b.team, pierce: st.kind === 'flame',
    });
  }

  _trap(b, def, dt) {
    b.cool -= dt;
    const t = def.trap;
    if (def.needsPower && !this.hasPower(b.team)) return;
    const reach = (t.radius ?? 22) + 6;
    let hitAny = false;
    const room = this.room;
    room.zhash.forEachNear(b.x, b.y, reach + 20, (z) => {
      if (Math.hypot(z.x - b.x, z.y - b.y) > reach + z.radius * 0.5) return;
      if (t.slow) { z.slowUntil = room.time + 0.6; z.slowMult = t.slow; }
      if (b.cool <= 0) { room.combat.damageZombie(z, t.damage[b.level - 1] * this._power(b), b.ownerId); hitAny = true; }
    });
    if (hitAny) {
      b.cool = t.interval;
      b.hp -= t.wear;
      this.used(b);
      room.fx(def.needsPower ? 'zap' : 'spike', b.x, b.y, {});
      if (b.hp <= 0) this.remove(b, 'destroyed');
      else this._emitUpdate(b);
    }
  }

  /** A landmine arms shortly after it is placed, then blows up (once) when a zombie or enemy steps on it. */
  _mine(b, def, dt) {
    const room = this.room, m = def.mine;
    b.acc += dt;
    if (b.acc < m.arm) return;
    let hit = false;
    room.zhash.forEachNear(b.x, b.y, 40, (z) => { if (!hit && !z.dead && Math.hypot(z.x - b.x, z.y - b.y) < 16 + z.radius) hit = true; });
    if (!hit) for (const q of room.players.values()) if (q.alive && room.hostileTo(b.team, q) && Math.hypot(q.x - b.x, q.y - b.y) < 22) { hit = true; break; }
    if (!hit) return;
    this.remove(b, 'spent');
    room.combat.explode({ x: b.x, y: b.y, aoe: m.radius[b.level - 1] * (room.players.get(b.ownerId)?.mods.blast ?? 1), damage: m.damage[b.level - 1] * this._power(b), ownerId: b.ownerId, team: b.team });
  }

  /** A frost tower sends out a cold pulse that slows every zombie around it. Bosses shrug off half of it. */
  _frost(b, def, dt) {
    const room = this.room, f = def.frost, i = b.level - 1;
    b.acc += dt;
    if (b.acc < f.every) return;
    const R = f.radius[i];
    let any = false;
    room.zhash.forEachNear(b.x, b.y, R + 30, (z) => {
      if (z.dead || Math.hypot(z.x - b.x, z.y - b.y) > R + z.radius) return;
      room.zsys.slow(z, f.slow[i], f.every + 0.3);
      any = true;
    });
    b.acc = 0;
    if (any) { this.used(b); room.fx('frost', b.x, b.y, { r: R }); }
  }
}
export { MAX_BUILDING_LEVEL };
