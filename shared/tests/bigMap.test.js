import { describe, it, expect } from 'vitest';
import { BIG_MAP_TILES, BIG_MODES, ByPlace, CollisionWorld, HELI_MODES, LANDING, MAP_TILES, TERRAIN, THEME_IDS, TILE_SIZE as T, WORLD_SIZE, generateMap, insideHouse, mapChecksum, pondAt } from '../index.js';

const D = ((BIG_MAP_TILES - MAP_TILES) / 2) * T, SIZE = BIG_MAP_TILES * T, C = SIZE / 2;
const far = (o) => Math.hypot(o.x - C, o.y - C);

describe('the big map', () => {
  it('has ten times as much land as the small one, and is the same for everybody', () => {
    const a = generateMap(4242, 'coop', 'forest', true), b = generateMap(4242, 'coop', 'forest', true);
    expect(a).toMatchObject({ n: BIG_MAP_TILES, size: SIZE, theme: 'forest' });
    expect((a.size / WORLD_SIZE) ** 2).toBeGreaterThan(10);
    expect(a.tiles).toHaveLength(BIG_MAP_TILES ** 2);
    expect(mapChecksum(a)).toBe(mapChecksum(b));
    expect(a.objects).toEqual(b.objects);
    expect(mapChecksum(a)).not.toBe(mapChecksum(generateMap(4243, 'coop', 'forest', true)));
  });

  it('is there for the modes with a base; Brawl, Bomb Defusal and the training stay as they were', () => {
    expect([...BIG_MODES].sort()).toEqual(['competitive', 'coop', 'homes']);
    expect([...HELI_MODES].sort()).toEqual(['coop', 'homes']);
    expect(generateMap(5, 'bomb', 'forest', true)).toEqual(generateMap(5, 'bomb', 'forest'));
    expect(generateMap(5, 'coop', 'forest')).toMatchObject({ n: MAP_TILES, size: WORLD_SIZE, mid: { x0: 0, y0: 0, x1: WORLD_SIZE, y1: WORLD_SIZE } });
    expect(generateMap(5, 'coop', 'forest').landing).toBeUndefined();
  });

  for (const theme of THEME_IDS) describe(theme, () => {
    const seeds = [3, 77, 2024], maps = seeds.map((s) => [generateMap(s, 'coop', theme), generateMap(s, 'coop', theme, true)]);

    it('the small map lies in the middle, with nothing new in it', () => {
      for (const [small, big] of maps) {
        const at = (z) => ({ x: z.x + D, y: z.y + D, radius: z.radius });
        expect(big.baseZone).toMatchObject(at(small.baseZone));
        expect(big.spawnZones.map(({ x, y, radius }) => ({ x, y, radius }))).toEqual(small.spawnZones.map(at));
        expect(big.nests.map((n) => [n.x, n.y])).toEqual(small.nests.map((n) => [n.x + D, n.y + D]));
        const had = new Set(small.objects.map((o) => `${o.kind}:${o.x + D}:${o.y + D}`)), mine = big.objects.filter((o) => (theme === 'city' ? Math.max(Math.abs(o.x - C), Math.abs(o.y - C)) < 2050 : far(o) < 2320));
        expect(mine.length).toBeGreaterThan(500);
        for (const o of mine) expect(had.has(`${o.kind}:${o.x}:${o.y}`), `${o.kind} at ${o.x - D}, ${o.y - D}`).toBe(true);
        expect(mine.length).toBeGreaterThan(small.objects.length * 0.8); // (only what was in the way of a new road is gone)
        const world = CollisionWorld.fromMap(big);
        for (const z of [big.baseZone, ...big.spawnZones]) expect(world.circleBlocked(z.x, z.y, z.radius * 0.8)).toBe(false);
      }
    });

    it('the helicopter lands far away in a corner, on open ground', () => {
      const corners = new Set();
      for (const [, big] of maps) {
        const l = big.landing;
        expect(l).toMatchObject(LANDING);
        expect(far(l)).toBeGreaterThan(8000);
        expect(Math.min(l.x, l.y, SIZE - l.x, SIZE - l.y)).toBeGreaterThan(1300);
        corners.add(`${l.x > C}:${l.y > C}`);
        const world = CollisionWorld.fromMap(big);
        expect(world.circleBlocked(l.x, l.y, l.clear - 30)).toBe(false);
        expect(big.objects.some((o) => o.kind !== 'bush' && Math.hypot(o.x - l.x, o.y - l.y) < l.pad)).toBe(false);
        expect(big.ponds.some((p) => pondAt(big, p.x, p.y) && Math.hypot(p.x - l.x, p.y - l.y) < l.clear)).toBe(false);
        expect(big.tiles[Math.floor(l.y / T) * big.n + Math.floor(l.x / T)]).toBe(TERRAIN.DIRT);
      }
      const all = new Set(Array.from({ length: 24 }, (_, i) => generateMap(i, 'coop', theme, true).landing).map((l) => `${l.x > C}:${l.y > C}`));
      expect(all.size).toBe(4); // (any of the four)
    });

    it('there is a lot to find out there, and every thing knows its place', () => {
      for (const [small, big] of maps) {
        const out = (kind) => big.objects.filter((o) => o.kind === kind && far(o) > 3400).length;
        for (const [kind, least] of [['tree', 400], ['rock', 300], ['iron', 90], ['gold', 40], ['wreck', 30], ['house', 40], ['crate', 90]]) expect(out(kind), kind).toBeGreaterThan(least);
        expect(big.houses.length).toBeGreaterThan(small.houses.length * 3);
        big.objects.forEach((o, i) => expect(o.id).toBe(i));
        for (const o of big.objects) {
          expect(o.x > 0 && o.y > 0 && o.x < SIZE && o.y < SIZE).toBe(true);
          if (o.house === undefined) continue;
          const h = big.objects[o.house];
          expect(h.kind).toBe('house');
          if (o.kind === 'crate') expect(insideHouse(h, o.x, o.y)).toBe(true);
        }
        for (const h of big.houses) expect(big.objects[h.id]).toBe(h);
        if (theme !== 'city') expect(big.places.map((p) => p.kind)).toEqual(expect.arrayContaining(['mine', 'scrap', 'farm', 'ruins']));
      }
    });
  });
});

describe('things by place', () => {
  it('finds everything close by, and no more than a bit too much', () => {
    const at = new ByPlace(100), all = Array.from({ length: 400 }, (_, i) => ({ x: (i * 137) % 2000, y: (i * 211) % 2000, i }));
    for (const o of all) at.add(o);
    for (const [x, y, r] of [[0, 0, 60], [1000, 700, 250], [1990, 1990, 400]]) {
      const got = new Set(at.near(x, y, r));
      for (const o of all) if (Math.abs(o.x - x) <= r && Math.abs(o.y - y) <= r) expect(got.has(o)).toBe(true);
      for (const o of got) expect(Math.max(Math.abs(o.x - x), Math.abs(o.y - y))).toBeLessThanOrEqual(r + 100);
    }
  });
});
