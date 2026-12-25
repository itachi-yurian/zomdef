import { describe, it, expect } from 'vitest';
import {
  generateMap, mapChecksum, CollisionWorld, WORLD_SIZE, PLAYER, THEMES, THEME_IDS, THEME_CHOICES, pickTheme, DECOR_KINDS, SOLID_KINDS,
  waveSpec, WAVE_ORDER, UNLOCK, NATIVE, ZOMBIES, mapLevel, mapOpen, mapAt, mapSkulls, mapHardness, mapBonus, levelReward, rankDelta, WORLDS_VERSION,
  pondAt, pondDepth, pondKind, wadeOf, inLava, PONDS, stepPlayer,
} from '../index.js';

const STEP = 32, N = WORLD_SIZE / STEP, cell = (v) => Math.floor(v / STEP);
/** Every 32-unit square a player can walk to from the base. */
function walkable(m) {
  const w = CollisionWorld.fromMap(m), seen = new Uint8Array(N * N), q = [[cell(m.baseZone.x), cell(m.baseZone.y)]];
  seen[q[0][1] * N + q[0][0]] = 1;
  while (q.length) {
    const [i, j] = q.pop();
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= N || b >= N || seen[b * N + a] || w.circleBlocked(a * STEP + 16, b * STEP + 16, PLAYER.radius)) continue;
      seen[b * N + a] = 1; q.push([a, b]);
    }
  }
  return { w, at: (x, y) => seen[cell(y) * N + cell(x)] === 1 };
}

describe('the worlds', () => {
  it('leave the forest exactly as it was (older versions of the game work it out themselves)', () => {
    const before = { 1: 1006168340, 7: 1541011291, 42: 542210321, 2024: 337873304, 31337: 635623080 }, arena = { 1: 3158467239, 42: 473563172, 2024: 2818442837 };
    for (const [seed, sum] of Object.entries(before)) expect(mapChecksum(generateMap(+seed)), seed).toBe(sum);
    for (const [seed, sum] of Object.entries(arena)) expect(mapChecksum(generateMap(+seed, 'bomb')), seed).toBe(sum);
    const later = {
      snow: { 1: 2900309582, 42: 3887948772, 31337: 3149871949 }, desert: { 1: 3338802010, 42: 763448922, 31337: 2068265907 }, city: { 1: 331803794, 42: 1758934469, 31337: 1922863313 },
    };
    for (const [theme, sums] of Object.entries(later)) for (const [seed, sum] of Object.entries(sums)) expect(mapChecksum(generateMap(+seed, 'coop', theme)), `${theme} ${seed}`).toBe(sum);
  });

  for (const theme of THEME_IDS) {
    it(`${theme}: the same for everybody, open at the base and at every spawn, and you can walk everywhere that matters`, () => {
      for (const seed of [3, 20261222]) {
        const m = generateMap(seed, 'coop', theme), again = generateMap(seed, 'coop', theme);
        expect(m.theme).toBe(theme);
        expect(mapChecksum(again)).toBe(mapChecksum(m));
        expect(again.objects).toEqual(m.objects);
        const { w, at } = walkable(m);
        const kinds = new Set(m.objects.map((o) => o.kind));
        for (const k of ['tree', 'rock', 'iron', 'gold', 'house', 'crate', 'bush', 'nest', 'wreck']) expect(kinds.has(k), k).toBe(true);
        for (const k of kinds) expect(SOLID_KINDS.has(k) || DECOR_KINDS.has(k) || k === 'house', k).toBe(true);
        expect(new Set(m.objects.map((o) => o.id)).size).toBe(m.objects.length);
        for (const z of [m.baseZone, ...m.spawnZones]) { expect(w.circleBlocked(z.x, z.y, z.radius * 0.8)).toBe(false); expect(at(z.x, z.y)).toBe(true); }
        for (const h of m.houses) expect(m.objects.some((o) => o.kind === 'crate' && o.house === h.id), `house ${h.id} has loot`).toBe(true);
        for (const n of m.nests) expect([...Array(12)].some((_, i) => at(n.x + Math.cos(i / 2) * 60, n.y + Math.sin(i / 2) * 60)), 'nest').toBe(true);
      }
    });
  }

  it('have what makes them different: ponds, oases and city streets', () => {
    const [forest, snow, desert, city, swamp, volcano] = THEME_IDS.map((t) => generateMap(11, 'coop', t));
    expect(forest.ponds?.length ?? 0).toBe(0);
    expect(snow.ponds.length).toBeGreaterThan(3);
    expect(desert.ponds.length).toBeGreaterThan(2);
    expect(city.streets.length).toBeGreaterThan(5);
    expect(city.houses.length).toBeGreaterThan(forest.houses.length);
    for (const m of [snow, desert, city, swamp, volcano]) expect(m.objects.some((o) => o.kind === 'lamp')).toBe(true);
    for (const m of [swamp, volcano]) expect(m.ponds.length).toBeGreaterThan(10);
    expect(swamp.objects.some((o) => o.kind === 'tree' && pondAt(swamp, o.x, o.y))).toBe(true); // trees stand in the black water...
    expect(volcano.objects.some((o) => pondAt(volcano, o.x, o.y, 0.95))).toBe(false); // ...and nothing in lava
    expect(forest.objects.some((o) => o.kind === 'lamp')).toBe(false);
  });

  it('are drawn fairly, or taken as chosen', () => {
    const n = {};
    for (let s = 1; s <= 1200; s++) { const t = pickTheme('random', s * 7919); n[t] = (n[t] ?? 0) + 1; expect(pickTheme('random', s * 7919)).toBe(t); }
    for (const t of THEME_IDS) { expect(n[t], t).toBeGreaterThan(140); expect(pickTheme(t, 5)).toBe(t); }
    expect(THEME_CHOICES).toEqual(['random', ...THEME_IDS]);
  });

  it('a surprise is a map everybody has opened, and one that everybody\'s page can draw', () => {
    const drawn = (level, worlds) => new Set(Array.from({ length: 300 }, (_, s) => pickTheme('random', s * 7919 + 1, level, worlds)));
    for (const level of [1, 2, 3, 6, 10, 15, 20, 99]) expect(drawn(level), `level ${level}`).toEqual(new Set(THEME_IDS.filter((t) => mapLevel(t) <= level)));
    expect(drawn(99, 1)).toEqual(new Set(['forest', 'snow', 'desert', 'city']));
    expect(drawn(99, 0)).toEqual(new Set(['forest']));
    expect(pickTheme('volcano', 5, 99, 1)).not.toBe('volcano'); // (asked for, but unknown to somebody)
  });
});

describe('the ladder of maps', () => {
  const T = Object.values(THEMES);
  it('goes from the easiest to the hardest: every map needs a higher level, is harder and pays more', () => {
    expect(T[0]).toMatchObject({ id: 'forest', level: 1, xp: 0, rank: 1, hard: { count: 1, hp: 1, dmg: 1 } }); // everybody has one to play
    for (let i = 1; i < T.length; i++) {
      const [a, b] = [T[i - 1], T[i]];
      expect(b.level).toBeGreaterThan(a.level);
      expect(b.hard.hp * b.hard.dmg * b.hard.count).toBeGreaterThan(a.hard.hp * a.hard.dmg * a.hard.count);
      expect(b.xp).toBeGreaterThan(a.xp);
      expect(b.rank).toBeGreaterThan(a.rank);
      expect(mapSkulls(b.id)).toBe(i + 1);
    }
    expect(new Set(T.map((t) => t.grade)).size).toBe(T.length);
    expect(Math.max(...T.map((t) => t.since))).toBeLessThanOrEqual(WORLDS_VERSION);
  });

  it('a level opens its map, and the levels page says so', () => {
    for (const t of T) {
      expect(mapOpen(t.id, t.level)).toBe(true);
      expect(mapOpen(t.id, t.level - 1)).toBe(false);
      if (t.level > 1) { expect(mapAt(t.level)).toBe(t); expect(levelReward(t.level).map).toBe(t); }
    }
    expect(mapAt(1)).toBe(null); // (nothing new: that one has been there from the start)
    expect(levelReward(4).map).toBe(null);
    expect(mapOpen('random', 1)).toBe(true);
  });

  it('where levels make nobody stronger the maps differ half as much, and in Bomb Defusal not at all', () => {
    const all = mapHardness('volcano'), half = mapHardness('volcano', true);
    for (const k of ['count', 'hp', 'dmg']) expect(half[k] - 1).toBeCloseTo((all[k] - 1) / 2);
    expect(mapHardness('forest')).toEqual({ count: 1, hp: 1, dmg: 1 });
    expect(mapBonus('volcano', 'coop')).toBe(THEMES.volcano.xp);
    expect(mapBonus('volcano', 'bomb')).toBe(0);
    expect(mapBonus('nowhere')).toBe(0);
  });

  it('a wave cleared on a harder map counts for more in Ranked', () => {
    const at = (theme) => rankDelta({ mode: 'coop', cleared: 8, theme }, 500);
    expect(at('volcano')).toBeGreaterThan(at('city'));
    expect(at('city')).toBeGreaterThan(at('forest'));
    expect(at('forest')).toBe(rankDelta({ mode: 'coop', cleared: 8 }, 500));
    expect(rankDelta({ mode: 'coop', cleared: 0, stage: 9, theme: 'volcano' }, 0)).toBeLessThanOrEqual(0); // (a late start alone is still worth nothing)
  });
});

describe('ponds', () => {
  it('mud slows you down as far as it is on the picture, on both sides alike', () => {
    const m = generateMap(11, 'coop', 'swamp'), wade = wadeOf(m), p = m.ponds[0];
    expect(pondKind(m)).toBe('bog');
    expect(wade(p.x, p.y)).toBe(PONDS.bog.slow);
    expect(wade(p.x + p.r * 1.5, p.y)).toBe(1);
    expect(pondDepth(p, p.x, p.y)).toBe(0);
    for (const t of ['forest', 'snow', 'desert', 'city', 'volcano']) expect(wadeOf(generateMap(11, 'coop', t)), t).toBe(null);
    const world = new CollisionWorld(), walk = () => { const q = { x: p.x, y: p.y }; stepPlayer(world, q, { mx: 1, my: 0 }, 0.05); return q.x - p.x; }, dry = walk();
    world.wade = wade;
    expect(walk()).toBeCloseTo(dry * PONDS.bog.slow);
  });

  it('nobody can build in lava, but right beside it', () => {
    const m = generateMap(11, 'coop', 'volcano'), p = m.ponds[0], box = (x, y, s = 32) => inLava(m, x - s / 2, y - s / 2, x + s / 2, y + s / 2);
    expect(box(p.x, p.y)).toBe(true);
    for (let a = 0; a < 6.28; a += 0.3) {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      expect(box(p.x + c * p.r * 0.75, p.y + (s * p.r * 0.75) / 1.3)).toBe(true);
      expect(box(p.x + c * (p.r * 1.2 + 34), p.y + (s * p.r * 1.2) / 1.3 + s * 34)).toBe(false);
    }
    expect(inLava(generateMap(11, 'coop', 'swamp'), 0, 0, 4800, 4800)).toBe(false);
  });
});

describe('the special zombie of a world', () => {
  it('comes from its own wave on, only in its world, and leaves the rest of the wave alone', () => {
    for (const { zombie } of Object.values(THEMES)) {
      if (!zombie) continue;
      expect(ZOMBIES[zombie]).toBeTruthy();
      expect(waveSpec(NATIVE.unlock - 1, 2, 5, zombie).counts[zombie]).toBe(0);
      for (const w of [NATIVE.unlock, 8, 20, 45]) {
        const here = waveSpec(w, 2, 5, zombie), there = waveSpec(w, 2, 5);
        expect(here.counts[zombie], `wave ${w}`).toBeGreaterThan(0);
        expect(there.counts[zombie]).toBe(0);
        expect(here.boss).toEqual(there.boss);
        for (const t of Object.keys(UNLOCK)) if (t !== 'walker') expect(here.counts[t], `${t} in wave ${w}`).toBe(there.counts[t]);
        expect(here.counts.walker).toBeGreaterThan(2);
      }
    }
  });

  it('is told to the game at the end of the list, so older versions read the rest right', () => {
    expect(WAVE_ORDER.slice(0, 12)).toEqual(['walker', 'crawler', 'runner', 'leaper', 'shielder', 'spitter', 'brute', 'splitter', 'screamer', 'exploder', 'raider', 'boss']);
    expect(new Set(WAVE_ORDER)).toEqual(new Set(Object.keys(ZOMBIES)));
    expect(new Set(Object.values(ZOMBIES).map((z) => z.id)).size).toBe(Object.keys(ZOMBIES).length);
  });
});
