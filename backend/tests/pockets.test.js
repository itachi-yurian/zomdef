import { describe, it, expect } from 'vitest';
import { MAP_TILES as N, TILE_SIZE as T, PLAYER } from '@zd/shared';
import { GameRoom } from '../src/game/GameRoom.js';
import { botMembers } from '../src/game/bots/roster.js';
import { makeRoom, P, core, idle, zombieOf } from './gameplay.helpers.js';

/** Gaps between rocks and trees where somebody can stand although no tile next to them is open, from near the base outwards. */
function gaps(room, count = 1) {
  const { blocked, pockets } = room.zsys, c = core(room), out = [];
  const tiles = Array.from({ length: N * N }, (_, i) => i).filter((i) => {
    const x = i % N, y = Math.floor(i / N);
    return x > 3 && y > 3 && x < N - 4 && y < N - 4 && blocked[i] && ![i - 1, i + 1, i - N, i + N].some((k) => pockets.main[k]);
  }).map((i) => ({ x: (i % N) * T + T / 2, y: Math.floor(i / N) * T + T / 2 })).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
  for (const { x, y } of tiles) {
    for (const [dx, dy] of [[0, 0], [-12, 0], [12, 0], [0, -12], [0, 12]]) {
      if (room.move.circleBlocked(x + dx, y + dy, PLAYER.radius) || !pockets.wayOut(x + dx, y + dy)) continue;
      out.push({ x: x + dx, y: y + dy });
      break;
    }
    if (out.length >= count) break;
  }
  return out;
}

describe('gaps between rocks and trees', () => {
  it('there are some on every map, and the way out leads to open ground', () => {
    const room = makeRoom('coop', 1), list = gaps(room, 25);
    expect(list.length).toBeGreaterThan(10);
    for (const g of list) {
      const way = room.zsys.pockets.wayOut(g.x, g.y);
      expect(room.zsys.pockets.inside(...way.path.at(-1))).toBe(false);
      expect(way.doors.every((t) => room.zsys.pockets.main[t])).toBe(true);
      let [px, py] = [g.x, g.y];
      for (const [x, y] of way.path) { expect(Math.hypot(x - px, y - py)).toBeLessThan(6); expect(room.move.circleBlocked(x, y, 10)).toBe(false); [px, py] = [x, y]; }
    }
  });

  it('zombies find somebody who hides in one', () => {
    const room = makeRoom('coop', 1), p = P(room);
    let reached = 0;
    const list = gaps(room, 8);
    for (const g of list) {
      p.x = g.x; p.y = g.y; p.health = p.maxHealth;
      for (const z of [...room.zombies.values()]) room.removeZombie(z, false);
      const door = room.zsys.pockets.goals(g.x, g.y).tiles[0], z = zombieOf(room, 'walker', (door % N) * T + 16, Math.floor(door / N) * T + 16);
      const at = { x: z.x, y: z.y };
      for (let k = 0; k < 6; k++) { // start a good way off, on open ground
        const a = k + 0.5, x = at.x + Math.cos(a) * 420, y = at.y + Math.sin(a) * 420;
        if (x > 80 && y > 80 && x < N * T - 80 && y < N * T - 80 && !room.move.circleBlocked(x, y, 14) && !room.zsys.pockets.inside(x, y)) { z.x = z.wx = x; z.y = z.wy = y; break; }
      }
      z.hunt = true;
      for (let i = 0; i < 20 * 40 && p.health === p.maxHealth; i++) { room.tick(); p.x = g.x; p.y = g.y; }
      if (p.health < p.maxHealth) reached++;
    }
    expect(reached).toBe(list.length);
  }, 20000);

  it('a bot that got into one finds back out', () => {
    const room = new GameRoom({ code: 'BOTS22', mode: 'coop', seed: 42, config: { firstPrepSeconds: 9999 }, members: botMembers('BOTS22', 1, 1), emit() {}, emitTo() {} });
    const p = room.players.get('bot1'), nav = room.bots.nav, c = core(room);
    for (const g of gaps(room, 6)) {
      const way = nav.find(p.team, g.x, g.y, c.x + 90, c.y + 40, { reach: 30 });
      expect(way).toBeTruthy();
      expect(Math.hypot(way.at(-1)[0] - c.x - 90, way.at(-1)[1] - c.y - 40)).toBeLessThan(45);
      p.x = g.x; p.y = g.y;
      idle(room, 20 * 12);
      expect(Math.hypot(p.x - g.x, p.y - g.y)).toBeGreaterThan(60);
    }
  }, 20000);
});

describe('a wave always ends', () => {
  const wave = (config = {}) => {
    const room = makeRoom('coop', 1, { raidChance: 0, survivorChance: 0, ...config }), w = room.waves.get('coop');
    w.start(); w.queue.length = 0;
    room.pets.update = () => {}; // (a dog would pick a fight)
    return { room, w, p: P(room) };
  };
  /** A zombie that is held where it is: nobody ever meets it. */
  const lost = (room, type = 'walker') => {
    const z = zombieOf(room, type, 300, 300), run = room.zsys._think;
    room.zsys._think = (q, dt) => { if (q !== z) run.call(room.zsys, q, dt); };
    return z;
  };

  it('zombies nobody meets turn up next to a player, in plain sight', () => {
    const { room, p } = wave(), z = lost(room);
    p.invuln = 1e9;
    let near = Infinity;
    for (let i = 0; i < 20 * 45; i++) { room.tick(); near = Math.min(near, Math.hypot(z.x - p.x, z.y - p.y)); }
    expect(near).toBeLessThan(260);
    expect(room.lineClear(z.x, z.y, p.x, p.y)).toBe(true);
  });

  it('and collapse if even that leads nowhere', () => {
    const { room, w } = wave();
    lost(room);
    idle(room, 20 * 80);
    expect(w.phase).toBe('active');
    idle(room, 20 * 14);
    expect(w).toMatchObject({ phase: 'prep', wave: 1 });
    expect(room.zombies.size).toBe(0);
  });

  it('a boss gets much longer', () => {
    const { room, w } = wave();
    lost(room, 'boss');
    idle(room, 20 * 200);
    expect(w.phase).toBe('active');
    idle(room, 20 * 50);
    expect(w.phase).toBe('prep');
  });

  it('as long as somebody fights nothing disappears', () => {
    const { room, w } = wave(), z = lost(room);
    for (let i = 0; i < 20 * 150; i++) { room.tick(); if (i % 400 === 0) z.hp -= 0.5; }
    expect(w.phase).toBe('active');
    expect(room.zombies.has(z.id)).toBe(true);
  });
});
