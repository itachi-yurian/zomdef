import { ZOMBIES, WORLD_SIZE, PLAYER, XP, pondAt } from '@zd/shared';
import { GameRules } from './GameRules.js';
import { PSTATE } from '../Player.js';

const MATCH_SECONDS = 8 * 60;
const RESPAWN = 5;
const KILL_POINTS = 10, TURNED_POINTS = 5;

/**
 * Zombie Brawl: everyone for themselves on the open map. Zombies keep coming for whoever is closest,
 * players fight each other too. Points for every kill (players are worth the most); after 8 minutes
 * the highest score wins. You respawn a few seconds after dying, somewhere away from everyone.
 */
export class BrawlRules extends GameRules {
  get pvp() { return true; }
  get weaponLoot() { return 0.14; } // more guns in the houses: you can't buy them without a base
  teamFor(m) { return m.id; }
  canManage(p, b) { return b.team === p.team; }

  setup() {
    this.left = MATCH_SECONDS;
    this.spawnT = 6;
    this.outcome = 'versus';
  }

  spawnPoint(index, playerId) {
    const zones = this.room.map.spawnZones;
    if (!this._placed) { this._placed = new Set(); }
    if (index < zones.length && !this._placed.has(playerId)) { this._placed.add(playerId); return { x: zones[index].x, y: zones[index].y }; }
    return this._freeSpot(playerId);
  }

  /** Somewhere open, at least 500 away from every other player and from zombies. */
  _freeSpot(playerId) {
    const room = this.room, C = WORLD_SIZE / 2;
    let best = null, bestD = -1;
    for (let i = 0; i < 40; i++) {
      const a = room.rng() * Math.PI * 2, r = 200 + room.rng() * (C * 0.8);
      const x = C + Math.cos(a) * r, y = C + Math.sin(a) * r;
      if (room.move.circleBlocked(x, y, PLAYER.radius + 4) || (room.lava && pondAt(room.map, x, y, 1.3))) continue;
      let near = Infinity;
      for (const q of room.players.values()) if (q.id !== playerId && q.alive) near = Math.min(near, Math.hypot(q.x - x, q.y - y));
      for (const z of room.zombies.values()) near = Math.min(near, Math.hypot(z.x - x, z.y - y) + 200);
      if (near > bestD) { bestD = near; best = { x, y }; }
      if (near > 700) break;
    }
    return best ?? { x: C, y: C };
  }

  onPlayerHealthZero(p, sourceId) {
    const room = this.room;
    p.state = PSTATE.DEAD;
    p.deaths++;
    p.respawnLeft = RESPAWN;
    p.fire = false;
    p.queue.length = 0;
    p.dirty = true;
    room.setRide(p, null);
    const killer = sourceId ? room.players.get(sourceId) : null;
    if (killer && killer !== p) { killer.kills++; killer.score += KILL_POINTS; killer.dirty = true; room.prize(killer, p, XP.knockout.brawl); }
    room.fx('die', p.x, p.y, { p: p.id });
    room.event({ k: 'elim', id: p.id, by: killer?.id ?? null, soft: 1 });
  }

  turnedDown(p, sourceId) {
    const room = this.room;
    const killer = sourceId ? room.players.get(sourceId) : null;
    if (killer && killer !== p) { killer.kills++; killer.score += TURNED_POINTS; killer.dirty = true; room.prize(killer, p, XP.turned); }
    p.state = PSTATE.DEAD;
    p.deaths++;
    p.respawnLeft = RESPAWN;
    p.dirty = true;
    room.fx('die', p.x, p.y, { p: p.id });
  }

  onZombieKilled(src, z) {
    src.score += z.type === 'boss' ? 25 : Math.max(1, Math.round(ZOMBIES[z.type].xp / 6));
    src.dirty = true;
  }

  onPlayerRemoved(p) {
    const room = this.room;
    room.buildings.removeTeam(p.id);
    if (!room.over && room.players.size - 1 <= 1) this._end();
  }

  _end() {
    const room = this.room;
    let best = null;
    for (const p of [...room.players.values()]) if (!best || p.score > best.score || (p.score === best.score && p.kills > best.kills)) best = p;
    room.finish({ reason: 'time_up', winnerId: best?.id ?? null });
  }

  order(rows) { return [...rows].sort((a, b) => b.score - a.score || b.kills - a.kills); }

  update(dt) {
    const room = this.room;
    this.left -= dt;
    if (this.left <= 0) { this._end(); return; }
    for (const p of room.players.values()) {
      if (p.state !== PSTATE.DEAD) continue;
      p.respawnLeft -= dt;
      p.dirty = true;
      if (p.respawnLeft <= 0) {
        const sp = this._freeSpot(p.id);
        p.x = sp.x; p.y = sp.y;
        this.restore(p, 1);
        p.invuln = 3;
        room.fx('respawn', p.x, p.y, { p: p.id });
      }
    }
    this._spawnZombies(dt);
  }

  /** Zombies keep arriving around the players, more and tougher as the clock runs down (and on a harder map). */
  _spawnZombies(dt) {
    const room = this.room, H = room.hard;
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = 2.2;
    const minutes = (MATCH_SECONDS - this.left) / 60;
    const alive = [...room.players.values()].filter((p) => p.alive && !p.zombie);
    if (!alive.length) return;
    const cap = Math.min(room.cfg.maxZombies, Math.round((8 + alive.length * 5 + Math.floor(minutes * 3)) * H.count));
    if ((room.teamCount.get('*') ?? 0) >= cap) return;
    const pool = ['walker', 'walker', 'runner', 'crawler'];
    if (minutes > 1.5) pool.push('runner', 'spitter', 'leaper');
    if (minutes > 3) pool.push('brute', 'exploder', 'shielder', 'screamer');
    if (minutes > 5) pool.push('brute', 'splitter');
    if (room.native && minutes > 0.7) pool.push(room.native, ...(minutes > 2 ? [room.native] : []));
    const n = Math.min(3, cap - (room.teamCount.get('*') ?? 0));
    for (let i = 0; i < n; i++) {
      const p = alive[Math.floor(room.rng() * alive.length)];
      for (let t = 0; t < 10; t++) {
        const a = room.rng() * Math.PI * 2, r = 480 + room.rng() * 220;
        const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
        if (x < 60 || y < 60 || x > WORLD_SIZE - 60 || y > WORLD_SIZE - 60 || room.move.circleBlocked(x, y, 18)) continue;
        if (alive.some((q) => Math.hypot(q.x - x, q.y - y) < 420)) continue;
        const type = pool[Math.floor(room.rng() * pool.length)];
        const z = room.zsys.spawn(type, '*', x, y, { hpMult: (1 + minutes * 0.18) * H.hp, dmgMult: (1 + minutes * 0.08) * H.dmg });
        z.hunt = true;
        break;
      }
    }
  }

  hud(p) {
    const top = [...this.room.players.values()].sort((a, b) => b.score - a.score).slice(0, 3).map((q) => [q.id, q.score]);
    return { k: 'brawl', t: Math.max(0, Math.ceil(this.left)), top, me: p.score };
  }
}
