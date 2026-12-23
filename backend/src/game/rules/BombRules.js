import { BOMB, WEAPONS, AMMO, PLAYER, XP } from '@zd/shared';
import { GameRules } from './GameRules.js';
import { PSTATE } from '../Player.js';

const fail = (error) => ({ ok: false, error });
const NAMES = { t: 'Attackers', ct: 'Defenders' };

/**
 * Bomb Defusal: no zombies, two teams, short rounds. Attackers ('t') carry a bomb to site A or B and
 * plant it (hold Use on the site); Defenders ('ct') stop them or defuse it (hold Use next to it).
 * Dying puts you out until the next round. Money from kills and rounds buys guns in your spawn
 * during the first seconds of a round. First team to win BOMB.winRounds rounds takes the match.
 */
export class BombRules extends GameRules {
  get pvp() { return true; }
  get noBuild() { return true; }
  get noLoot() { return true; }
  get startResources() { return { wood: 0, stone: 0, iron: 0, gold: 0 }; }

  teamFor(m, index) { return index % 2 ? 'ct' : 't'; }
  teamNames() { return NAMES; }

  loadout(p) {
    p.weapons = new Map(BOMB.startWeapons.map((w) => [w, { mag: WEAPONS[w].magazine ?? 0 }]));
    p.owned = [...BOMB.startWeapons];
    p.cur = 'pistol';
    for (const k of Object.keys(p.reserve)) p.reserve[k] = 0;
    p.reserve.pistol = 48;
    p.armor = false;
    p.money = p.money || BOMB.startMoney;
    p.dirty = true;
  }

  setup() {
    this.round = 0;
    this.score = { t: 0, ct: 0 };
    this.outcome = 'versus';
    this._startRound();
  }

  _zone(team) { return this.room.map.spawnZones[team === 't' ? 0 : 1]; }

  spawnPoint(index, playerId) {
    const room = this.room;
    const p = room.players.get(playerId);
    const zone = this._zone(p?.team ?? 't');
    const mates = [...room.players.values()].filter((q) => q.team === (p?.team ?? 't'));
    const i = Math.max(0, mates.indexOf(p));
    const a = (i / Math.max(1, mates.length)) * Math.PI * 2;
    return { x: zone.x + Math.cos(a) * 60, y: zone.y + Math.sin(a) * 60 };
  }

  _startRound() {
    const room = this.room;
    this.round++;
    this.phase = 'live';
    this.left = BOMB.roundSeconds;
    this.since = 0;
    this.bomb = { state: 'carried', x: 0, y: 0, site: null, left: 0, carrier: null };
    this.plant = { id: null, t: 0 };
    this.defuse = { id: null, t: 0 };
    this.result = null;
    room.classes.clear();
    room.combat.projectiles.length = 0;
    for (const p of room.players.values()) {
      const died = p.state !== PSTATE.ALIVE;
      if (died && this.round > 1) this.loadout(p); // you lose what you had when you die
      p.state = PSTATE.ALIVE;
      p.health = p.maxHealth;
      p.invuln = 0;
      p.bomb = false;
      p.reloadLeft = 0;
      for (const [id, slot] of p.weapons) { // full magazines and a spare clip or two every round
        const w = WEAPONS[id];
        if (!w.ammo) continue;
        slot.mag = w.magazine;
        p.addAmmo(w.ammo, Math.max(0, AMMO[w.ammo].pack * 2 - p.reserve[w.ammo]));
      }
      const sp = this.spawnPoint(0, p.id);
      p.x = sp.x; p.y = sp.y;
      p.dirty = true;
    }
    const ts = [...room.players.values()].filter((p) => p.team === 't');
    if (ts.length) { const c = ts[Math.floor(room.rng() * ts.length)]; c.bomb = true; this.bomb.carrier = c.id; }
    room.event({ k: 'round', n: this.round, s: [this.score.t, this.score.ct] });
  }

  shopOpen(p) {
    if (this.phase !== 'live' || this.since > BOMB.buySeconds || !p.alive) return false;
    const z = this._zone(p.team);
    return Math.hypot(p.x - z.x, p.y - z.y) < 260;
  }

  buy(p, a) {
    const price = a.what === 'ammo' ? 100 : BOMB.prices[a.item];
    if (!price) return fail('not_for_sale');
    if (p.money < price) return fail('cannot_afford');
    if (a.what === 'gear') {
      if (a.item !== 'armor') return fail('not_for_sale');
      if (p.armor) return fail('already_owned');
      p.armor = true;
    } else if (a.what === 'ammo') {
      const am = AMMO[a.item];
      if (!am) return fail('not_for_sale');
      if (p.reserve[a.item] >= p.ammoMax(a.item)) return fail('ammo_full');
      p.reserve[a.item] = p.ammoMax(a.item);
    } else {
      const w = WEAPONS[a.item];
      if (!w) return fail('not_for_sale');
      if (p.weapons.has(a.item)) return fail('already_owned');
      p.giveWeapon(a.item);
      if (w.ammo) p.reserve[w.ammo] = p.ammoMax(w.ammo);
      p.cur = a.item;
    }
    p.money -= price;
    p.dirty = true;
    return { ok: true };
  }

  _alive(team) { let n = 0; for (const p of this.room.players.values()) if (p.team === team && p.alive) n++; return n; }

  onPlayerHealthZero(p, sourceId) {
    const room = this.room;
    p.state = PSTATE.DEAD;
    p.deaths++;
    p.fire = false;
    p.queue.length = 0;
    p.dirty = true;
    if (p.bomb) this._drop(p);
    const killer = sourceId ? room.players.get(sourceId) : null;
    if (killer && killer !== p && killer.team !== p.team) {
      killer.kills++;
      killer.money = Math.min(BOMB.maxMoney, killer.money + BOMB.killMoney);
      killer.dirty = true;
      room.prize(killer, p, XP.knockout.bomb);
    }
    room.fx('die', p.x, p.y, { p: p.id });
    room.event({ k: 'elim', id: p.id, by: killer?.id ?? null, soft: 1 });
    this._checkTeams();
  }

  _drop(p) {
    p.bomb = false;
    this.bomb.state = 'dropped';
    this.bomb.carrier = null;
    this.bomb.x = Math.round(p.x); this.bomb.y = Math.round(p.y);
    this.room.event({ k: 'bomb', s: 'dropped' });
  }

  _checkTeams() {
    if (this.phase !== 'live') return;
    if (this._alive('ct') === 0) this._roundOver('t', 'eliminated');
    else if (this._alive('t') === 0 && this.bomb.state !== 'planted') this._roundOver('ct', 'eliminated');
  }

  /** What something against the whole other team is worth: less, the more of them are bots. */
  _worth(p, n) {
    const them = [...this.room.players.values()].filter((q) => q.team !== p.team);
    return them.length ? them.reduce((a, q) => a + this.room.worth(q, n), 0) / them.length : n;
  }

  _roundOver(winner, why) {
    const room = this.room;
    if (this.phase !== 'live') return;
    this.phase = 'post';
    this.left = BOMB.postSeconds;
    this.score[winner]++;
    this.result = { winner, why };
    for (const p of room.players.values()) {
      p.money = Math.min(BOMB.maxMoney, p.money + (p.team === winner ? BOMB.winMoney : BOMB.lossMoney));
      const played = p.bot || room.time - p.activeAt <= this.since + 1; // (touched the game since the round began)
      if (played) room.addXp(p, this._worth(p, p.team === winner ? XP.round.won : XP.round.lost) * Math.min(1, this.since / XP.full.round));
      p.dirty = true;
    }
    room.event({ k: 'roundEnd', w: winner, why, s: [this.score.t, this.score.ct], n: this.round });
  }

  update(dt) {
    const room = this.room;
    if (this.phase === 'post') {
      this.left -= dt;
      if (this.left > 0) return;
      const done = this.score.t >= BOMB.winRounds || this.score.ct >= BOMB.winRounds || this.round >= BOMB.maxRounds;
      if (done) {
        this.winnerTeam = this.score.t === this.score.ct ? null : this.score.t > this.score.ct ? 't' : 'ct';
        room.finish({ reason: 'rounds', winnerId: null });
        return;
      }
      this._startRound();
      return;
    }
    this.since += dt;
    const b = this.bomb;
    if (b.state === 'planted') {
      b.left -= dt;
      if (b.left <= 0) { this._explode(); return; }
    } else {
      this.left -= dt;
      if (this.left <= 0) { this._roundOver('ct', 'time'); return; }
    }
    // pick up a dropped bomb
    if (b.state === 'dropped') {
      for (const p of room.players.values()) {
        if (p.team === 't' && p.alive && Math.hypot(p.x - b.x, p.y - b.y) < 28) { p.bomb = true; p.dirty = true; b.state = 'carried'; b.carrier = p.id; room.event({ k: 'bomb', s: 'taken', id: p.id }); break; }
      }
    }
    // planting: the carrier holds Use, standing still on a site
    const carrier = b.state === 'carried' ? room.players.get(b.carrier) : null;
    const site = carrier && carrier.alive ? room.map.sites.find((st) => Math.hypot(carrier.x - st.x, carrier.y - st.y) < st.r) : null;
    if (carrier && site && carrier.use && !carrier.moving) {
      if (this.plant.id !== carrier.id) this.plant = { id: carrier.id, t: 0 };
      this.plant.t += dt;
      if (this.plant.t >= BOMB.plantSeconds) {
        carrier.bomb = false;
        carrier.money = Math.min(BOMB.maxMoney, carrier.money + BOMB.plantMoney);
        carrier.dirty = true;
        room.addXp(carrier, this._worth(carrier, XP.plant));
        Object.assign(b, { state: 'planted', x: Math.round(carrier.x), y: Math.round(carrier.y), site: site.name, left: BOMB.bombSeconds, carrier: null });
        this.plant = { id: null, t: 0 };
        room.fx('plant', b.x, b.y, {});
        room.event({ k: 'bomb', s: 'planted', site: site.name, id: carrier.id });
      }
    } else this.plant = { id: null, t: 0 };
    // defusing: a defender holds Use right next to the planted bomb
    if (b.state === 'planted') {
      let who = null;
      for (const p of room.players.values()) if (p.team === 'ct' && p.alive && p.use && !p.moving && Math.hypot(p.x - b.x, p.y - b.y) < BOMB.defuseRange) { who = p; break; }
      if (who) {
        if (this.defuse.id !== who.id) this.defuse = { id: who.id, t: 0 };
        this.defuse.t += dt;
        if (this.defuse.t >= BOMB.defuseSeconds) {
          who.money = Math.min(BOMB.maxMoney, who.money + BOMB.defuseMoney);
          who.dirty = true;
          room.addXp(who, this._worth(who, XP.defuse));
          b.state = 'defused';
          room.fx('defuse', b.x, b.y, {});
          this._roundOver('ct', 'defused');
        }
      } else this.defuse = { id: null, t: 0 };
    }
  }

  _explode() {
    const room = this.room, b = this.bomb, R = BOMB.blastRadius;
    b.state = 'exploded';
    this.phase = 'blast'; // the blast decides the round: a team that dies in it is not counted out as well
    room.fx('boom', b.x, b.y, { r: 160, big: 1 });
    for (const p of [...room.players.values()]) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - b.x, p.y - b.y);
      if (d < R + PLAYER.radius) room.combat.damagePlayer(p, 250 * (1 - d / (R * 1.2)), null);
    }
    this.phase = 'live';
    this._roundOver('t', 'exploded');
  }

  interact(p) { // Use is for planting / defusing in this mode
    return p.bomb || (p.team === 'ct' && this.bomb.state === 'planted');
  }

  onPlayerRemoved(p) {
    const room = this.room;
    if (p.bomb) this._drop(p);
    const left = { t: 0, ct: 0 };
    for (const q of room.players.values()) if (q !== p) left[q.team]++;
    if (!room.over && (left.t === 0 || left.ct === 0)) {
      this.winnerTeam = left.t ? 't' : left.ct ? 'ct' : null;
      room.finish({ reason: 'team_left', winnerId: null });
      return;
    }
    // they are still in the list until the room removes them: count the round without them
    p.state = PSTATE.DEAD;
    this._checkTeams();
  }

  won(p) { return !!this.winnerTeam && p.team === this.winnerTeam; }
  order(rows) { return [...rows].sort((a, b) => Number(b.won) - Number(a.won) || b.kills - a.kills || a.deaths - b.deaths); }

  hud(p) {
    const b = this.bomb;
    const seeBomb = b.state === 'planted' || (b.state === 'dropped' && p.team === 't');
    const prog = this.plant.id === p.id ? this.plant.t / BOMB.plantSeconds : this.defuse.id === p.id ? this.defuse.t / BOMB.defuseSeconds : 0;
    return {
      k: 'bomb', r: this.round, s: [this.score.t, this.score.ct], ph: this.phase === 'post' ? 1 : 0,
      t: Math.max(0, Math.ceil(b.state === 'planted' ? b.left : this.left)), b: b.state, site: b.site,
      bx: seeBomb ? b.x : null, by: seeBomb ? b.y : null, buy: this.shopOpen(p) ? Math.ceil(BOMB.buySeconds - this.since) : 0,
      pr: Math.round(prog * 100), al: [this._alive('t'), this._alive('ct')], w: this.result?.winner ?? null, why: this.result?.why ?? null,
    };
  }
}
