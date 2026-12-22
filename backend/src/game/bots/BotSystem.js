import { createRng, hashString } from '@zd/shared';
import { Navigator } from './Navigator.js';
import { Architect } from './Architect.js';
import { SurvivalBrain } from './SurvivalBrain.js';
import { BrawlBrain } from './BrawlBrain.js';
import { BombBrain } from './BombBrain.js';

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
