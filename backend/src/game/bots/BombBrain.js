import { BOMB, WEAPONS } from '@zd/shared';
import { Brain, dist } from './Brain.js';

const SHOPPING = [['assault_rifle', 3], ['smg', 2], ['shotgun', 1.6], ['crossbow', 0.7], ['sniper_rifle', 0.7]];

/**
 * Bomb Defusal. Attackers pick a site each round, go there together (some through another lane), plant and
 * guard the bomb. Defenders split between the sites, turn to the noise and defuse. Money goes into guns.
 */
export class BombBrain extends Brain {
  constructor(sys, p, skill, index, rng) {
    super(sys, p, skill, index, rng);
    this.round = 0;
  }

  /** The attackers' plan for this round, the same for all bots: which site. */
  _plan() {
    const R = this.room.rules, S = this.sys;
    if (S.plan?.round !== R.round) S.plan = { round: R.round, site: Math.floor(this.rng() * this.room.map.sites.length) };
    return S.plan;
  }

  _newRound(now) {
    const R = this.room.rules, p = this.p, sites = this.room.map.sites;
    this.round = R.round;
    this.clear();
    this.foe = null;
    this.buyAt = now + 0.6 + this.rng() * 1.6;
    this.goAt = now + 2 + this.rng() * 2.5;
    const mates = [...this.room.players.values()].filter((q) => q.team === p.team);
    const me = mates.indexOf(p);
    this.site = p.team === 't' ? null : sites[(me + R.round) % sites.length]; // defenders: half and half, and not always the same
    this.lane = me % 3 === 2 ? 1 : 0; // every third attacker takes the middle
    const a = this.rng() * Math.PI * 2;
    this.spot = { x: Math.cos(a), y: Math.sin(a), r: 0.4 + this.rng() * 0.6 };
    this.passed = false;
  }

  _buy() {
    const p = this.p;
    const rifle = p.owned.some((id) => WEAPONS[id].type === 'ranged' && id !== 'pistol');
    if (!rifle) {
      const can = SHOPPING.filter(([id]) => p.money >= BOMB.prices[id]);
      const sum = can.reduce((a, [, w]) => a + w, 0);
      let roll = this.rng() * sum;
      const pick = can.find(([, w]) => (roll -= w) <= 0);
      if (pick && !(p.money < 2700 && p.money > 2000 && this.rng() < 0.4)) this.act1({ t: 'buy', what: 'weapon', item: pick[0] }); // sometimes they save up
    }
    if (!p.armor && p.money >= BOMB.prices.armor) this.act1({ t: 'buy', what: 'gear', item: 'armor' });
    if (p.money > 1500 && this.rng() < 0.3 && !p.weapons.has('grenade')) this.act1({ t: 'buy', what: 'weapon', item: 'grenade' });
  }

  decide(now) {
    const p = this.p, room = this.room, R = room.rules, b = R.bomb, sites = room.map.sites;
    this.work = null; this.tool = null; this.mode = 'job'; this.face = null; this.tether = null;
    if (this.round !== R.round) this._newRound(now);
    if (R.phase !== 'live') { this.stay(); return; }
    if (this.buyAt && now >= this.buyAt) { this.buyAt = 0; this._buy(); }
    if (now < this.goAt) { this.stay(); return; }
    const fight = this.foe && this.foe.d < 430 && (this.foe.los || now - this.foe.seen < 1.2);

    if (b.state === 'planted') {
      const d = Math.hypot(p.x - b.x, p.y - b.y);
      if (p.team === 'ct') { // defuse, unless somebody is shooting at us and there is still time
        const time = b.left - d / 160;
        if (time < BOMB.defuseSeconds + 0.4 && !(R.defuse.id === p.id)) { this._away(b); return; } // too late: save your gun
        const other = R.defuse.id && R.defuse.id !== p.id;
        if (d < BOMB.defuseRange - 10 && !other) { if (!(fight && this.foe.los && b.left > BOMB.defuseSeconds + 6 && R.defuse.t < 2.5)) { this.stay(); this.useFor = 0.6; return; } }
        if (fight) { this.mode = 'fight'; return; }
        if (other && d < 160) { this.goTo(b.x + this.spot.x * 80, b.y + this.spot.y * 80, 24, 'cover'); this.face = Math.atan2(this.spot.y, this.spot.x); return; }
        this.goTo(b.x, b.y, BOMB.defuseRange - 16, 'defuse');
        return;
      }
      if (b.left < 5 && d < BOMB.blastRadius) { this._away(b); return; }
      if (fight) { this.mode = 'fight'; this.tether = { x: b.x, y: b.y, r: 260 }; return; }
      this._hold(b, 110 + this.spot.r * 90, 'guard');
      return;
    }

    if (p.team === 't') {
      if (b.state === 'dropped') { // whoever is closest picks it up
        const near = [...room.players.values()].filter((q) => q.team === 't' && q.alive).sort((x, y) => Math.hypot(x.x - b.x, x.y - b.y) - Math.hypot(y.x - b.x, y.y - b.y))[0];
        if (near === p && !(fight && this.foe.d < 260)) { this.goTo(b.x, b.y, 8, 'pickup'); return; }
      }
      const who = room.players.get(b.carrier), person = who && !who.bot ? who : null;
      if (p.bomb) {
        const st = sites[this._plan().site], d = Math.hypot(p.x - st.x, p.y - st.y);
        if (d < st.r - 14) {
          if (fight && this.foe.los && this.foe.d < 330 && R.plant.t < 1.6) { this.mode = 'fight'; this.tether = { x: st.x, y: st.y, r: 90 }; return; }
          this.stay(); this.useFor = 0.6; return;
        }
        if (fight && this.foe.d < 300) { this.mode = 'fight'; return; }
        this._route(st, 'plant', st.r * 0.45);
        return;
      }
      if (fight) { this.mode = 'fight'; return; }
      if (person && this.i % 2 === 0) { this.goTo(person.x + this.spot.x * 70, person.y + this.spot.y * 70, 50, 'escort'); return; } // a person has the bomb: go with them
      const st = sites[this._plan().site];
      if (dist(p, st) < st.r + 130) this._hold(st, st.r * (0.7 + this.spot.r * 0.6), 'site'); else this._route(st, 'site', st.r);
      return;
    }

    // defenders wait at their site and look towards where the attackers come from
    if (fight) { this.mode = 'fight'; this.tether = { x: this.site.x, y: this.site.y, r: 380 }; return; }
    this._hold(this.site, this.site.r * (0.5 + this.spot.r), 'site', Math.PI + this.spot.y * 0.7);
  }

  /** Stand somewhere around a point, looking outwards (or `face`). */
  _hold(c, r, key, face = null) {
    this.goTo(c.x + this.spot.x * r, c.y + this.spot.y * r, 26, `${key}${this.round}`);
    if (this.failed) { const a = this.rng() * Math.PI * 2; this.spot = { ...this.spot, x: Math.cos(a), y: Math.sin(a) }; this.goal = null; }
    if (this.there) this.face = (face ?? Math.atan2(this.spot.y, this.spot.x)) + Math.sin(this.room.time * 0.7 + this.i) * 0.7;
  }

  /** The way to a site: straight there through the side lane, or through the middle first. */
  _route(st, key, reach) {
    const mid = this.room.map.baseZone;
    if (this.lane && !this.passed) {
      if (Math.abs(this.p.x - mid.x) < 160 || this.p.x > mid.x) this.passed = true;
      else { this.goTo(mid.x, mid.y, 120, `mid${this.round}`); if (!this.failed) return; this.passed = true; }
    }
    this.goTo(st.x + this.spot.x * reach * 0.5, st.y + this.spot.y * reach * 0.5, Math.max(20, reach * 0.4), `${key}${this.round}`);
  }

  _away(b) {
    const p = this.p, zone = this.room.map.spawnZones[p.team === 't' ? 0 : 1];
    const d = Math.hypot(p.x - b.x, p.y - b.y);
    if (d > BOMB.blastRadius + 60) { this.stay(); if (this.foe) this.mode = 'fight'; return; }
    this.goTo(zone.x, zone.y, 60, `away${this.round}`);
  }
}
