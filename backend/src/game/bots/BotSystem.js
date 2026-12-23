import { canEmote, createRng, hashString, isDance } from '@zd/shared';
import { Navigator } from './Navigator.js';
import { Architect } from './Architect.js';
import { SurvivalBrain } from './SurvivalBrain.js';
import { BrawlBrain } from './BrawlBrain.js';
import { BombBrain } from './BombBrain.js';

const DANCE_FLOOR = 280; // friends this close to somebody who dances join in

const BRAINS = { coop: SurvivalBrain, homes: SurvivalBrain, competitive: SurvivalBrain, brawl: BrawlBrain, bomb: BombBrain };

/** All bots of a match. They act at the start of each tick, by sending inputs and requests like any player. */
export class BotSystem {
  constructor(room, skill = 'normal') {
    this.room = room;
    this.skill = skill;
    this.nav = new Navigator(room);
    this.shared = room.mode === 'coop'; // one base for everybody
    this.architects = new Map();
    this.brains = [];
    this.searches = 0; // path searches left this tick
    let i = 0;
    for (const p of room.players.values()) {
      if (!p.bot) continue;
      const Kind = BRAINS[room.mode];
      this.brains.push(new Kind(this, p, skill, i++, createRng(room.seed ^ hashString(p.id)).next));
    }
  }

  architect(team) {
    let a = this.architects.get(team);
    if (!a) this.architects.set(team, (a = new Architect(this.room, team, !this.shared)));
    return a;
  }

  update() {
    this.searches = 2; // ways are worked out a few at a time, so a tick never takes long
    for (const b of this.brains) if (this.room.players.has(b.p.id)) b.tick();
  }

  // ---- for fun -----------------------------------------------------------------------------------
  /** Has this bot better things to do than to stand around? */
  busy(p) {
    const b = this.brains.find((x) => x.p === p);
    return !b || !p.alive || p.zombie || !!b.hazard || b.crowd.n > 0 || (!!b.foe && b.foe.d < 300);
  }

  /** Bots of `p`'s side within `range` of them who are free, everyone with a chance of `share`. */
  _free(p, range, share) {
    return this.brains.filter((b) => b.p !== p && this.room.players.has(b.p.id) && !this.room.hostile(b.p, p) && Math.hypot(b.p.x - p.x, b.p.y - p.y) < range && !this.busy(b.p) && !this.room.trades.of(b.p) && b.rng() < share);
  }

  /** A person makes a gesture or dances: friends close by do it with them, a moment later. */
  saw(q, e) {
    const dance = isDance(e);
    for (const b of this._free(q, DANCE_FLOOR, dance ? 0.9 : 0.6)) b.join(canEmote(e.id, b.p.level) ? e.id : dance ? 'groove' : e.id === 'flex' && canEmote('clap', b.p.level) ? 'clap' : 'wave', q, 0.5 + b.rng() * 1.2);
  }

  /** The wave is over: some of those who made it are glad. */
  cheer(team) {
    for (const b of this.brains) if (b.p.team === team && this.room.players.has(b.p.id) && !this.busy(b.p) && b.rng() < 0.45) b.join(b.rng() < 0.6 || !canEmote('clap', b.p.level) ? 'cheer' : 'clap', null, 0.4 + b.rng() * 1.6);
  }

  /** A deal is done: a bot says thank you. */
  traded(...both) {
    both.forEach((p, i) => { if (p.bot) this.brains.find((b) => b.p === p)?.join(canEmote('bow', p.level) ? 'bow' : 'wave', both[1 - i], 0.3); });
  }

  /** A person used a chat phrase: "Follow me!", "Defend the core!"... The bots of their team listen. */
  heard(q, i) {
    if (q.bot) return;
    const near = this.brains.filter((b) => b.heard && this.room.players.has(b.p.id)).sort((a, b) => Math.hypot(a.p.x - q.x, a.p.y - q.y) - Math.hypot(b.p.x - q.x, b.p.y - q.y));
    let n = 0;
    for (const b of near) {
      if ((i === 0 && n >= 2) || (i === 2 && n >= 1)) break; // help: the two nearest; building: one is enough
      if (b.heard(q, i)) { if (!n) b.chatAt = Math.min(b.chatAt, this.room.time); if (!n++) b.say(11); }
    }
  }
}
