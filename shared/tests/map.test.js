import { describe, it, expect } from 'vitest';
import { generateMap, mapChecksum, TERRAIN, WORLD_SIZE, CollisionWorld, stepPlayer, PLAYER, TICK_DT, MAP_TILES } from '../index.js';

describe('map generator', () => {
  it('is deterministic per seed', () => {
    const a = generateMap(12345), b = generateMap(12345);
    expect(mapChecksum(a)).toBe(mapChecksum(b));
    expect(a.objects).toEqual(b.objects);
    expect(Buffer.from(a.tiles).equals(Buffer.from(b.tiles))).toBe(true);
  });
  it('differs between seeds', () => {
    expect(mapChecksum(generateMap(1))).not.toBe(mapChecksum(generateMap(2)));
  });
  it('is a big map with every required object kind, houses and no free chests', () => {
    const m = generateMap(7);
    expect(m.size).toBe(WORLD_SIZE);
    expect(WORLD_SIZE).toBeGreaterThan(3000);
    expect(m.tiles.length).toBe(MAP_TILES * MAP_TILES);
    const kinds = new Set(m.objects.map((o) => o.kind));
    for (const k of ['tree', 'rock', 'iron', 'gold', 'house', 'hwall', 'crate', 'ruin', 'bush', 'nest']) expect(kinds.has(k), k).toBe(true);
    expect(m.tiles.some((t) => t === TERRAIN.DIRT)).toBe(true);
    expect(kinds.has('loot')).toBe(false);
    expect(m.houses.length).toBeGreaterThan(5);
    for (const h of m.houses) expect(m.objects.some((o) => o.kind === 'crate' && o.house === h.id), `house ${h.id} has loot`).toBe(true);
  });
  it('keeps base and spawn zones free of solid obstacles', () => {
    for (const seed of [1, 99, 2024]) {
      const m = generateMap(seed);
      const world = CollisionWorld.fromMap(m);
      const zones = [m.baseZone, ...m.spawnZones];
      for (const z of zones) expect(world.circleBlocked(z.x, z.y, z.radius * 0.8), `seed ${seed}`).toBe(false);
    }
  });
  it('rarer iron than trees and rocks', () => {
    const m = generateMap(5);
    const n = (k) => m.objects.filter((o) => o.kind === k).length;
    expect(n('iron')).toBeGreaterThan(0);
    expect(n('iron')).toBeLessThan(n('rock'));
    expect(n('rock')).toBeLessThan(n('tree'));
  });
  it('all spawn zones are reachable from the centre (flood fill on 16-unit grid)', () => {
    const m = generateMap(31337);
    const world = CollisionWorld.fromMap(m);
    const step = 32, n = WORLD_SIZE / step;
    const free = (i, j) => !world.circleBlocked(i * step + step / 2, j * step + step / 2, PLAYER.radius);
    const seen = new Uint8Array(n * n);
    const start = [Math.floor(m.baseZone.x / step), Math.floor(m.baseZone.y / step)];
    const q = [start];
    seen[start[1] * n + start[0]] = 1;
    while (q.length) {
      const [i, j] = q.pop();
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= n || b >= n || seen[b * n + a] || !free(a, b)) continue;
        seen[b * n + a] = 1;
        q.push([a, b]);
      }
    }
    for (const z of m.spawnZones) expect(seen[Math.floor(z.y / step) * n + Math.floor(z.x / step)]).toBe(1);
  });
});

describe('collision + movement', () => {
  const world = new CollisionWorld();
  world.add({ id: 1, x: 500, y: 500, r: 20 });
  world.add({ id: 2, x: 800, y: 500, w: 100, h: 100 });

  it('pushes circles out of circles and rects', () => {
    const out = {};
    world.resolveCircle(505, 500, 12, out);
    expect(Math.hypot(out.x - 500, out.y - 500)).toBeGreaterThanOrEqual(32 - 1e-6);
    world.resolveCircle(800, 500, 12, out); // centre inside the rect
    expect(world.circleBlocked(out.x, out.y, 12)).toBe(false);
  });
  it('clamps to world bounds', () => {
    const p = { x: 5, y: 5 };
    stepPlayer(world, p, { mx: -1, my: -1 }, 1);
    expect(p.x).toBe(PLAYER.radius);
    expect(p.y).toBe(PLAYER.radius);
  });
  it('normalises diagonals (no speed-up)', () => {
    const a = { x: 1000, y: 1000 }, b = { x: 1000, y: 1000 };
    stepPlayer(world, a, { mx: 1, my: 0 }, TICK_DT);
    stepPlayer(world, b, { mx: 1, my: 1 }, TICK_DT);
    const da = Math.hypot(a.x - 1000, a.y - 1000), db = Math.hypot(b.x - 1000, b.y - 1000);
    expect(db).toBeCloseTo(da, 6);
    expect(da).toBeCloseTo(PLAYER.speed * TICK_DT, 6);
  });
  it('never tunnels through a wall at full speed', () => {
    const p = { x: 700, y: 500 };
    for (let i = 0; i < 100; i++) stepPlayer(world, p, { mx: 1, my: 0 }, TICK_DT);
    expect(p.x).toBeLessThanOrEqual(800 - 50 - PLAYER.radius + 1e-6);
  });
});
