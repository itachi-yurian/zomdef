import { describe, it, expect } from 'vitest';
import {
  generateMap, mapChecksum, CollisionWorld, WORLD_SIZE, PLAYER, THEMES, THEME_IDS, THEME_CHOICES, pickTheme, DECOR_KINDS, SOLID_KINDS,
  waveSpec, WAVE_ORDER, UNLOCK, NATIVE, ZOMBIES,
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
    const [forest, snow, desert, city] = THEME_IDS.map((t) => generateMap(11, 'coop', t));
    expect(forest.ponds?.length ?? 0).toBe(0);
    expect(snow.ponds.length).toBeGreaterThan(3);
    expect(desert.ponds.length).toBeGreaterThan(2);
    expect(city.streets.length).toBeGreaterThan(5);
    expect(city.houses.length).toBeGreaterThan(forest.houses.length);
    for (const m of [snow, desert, city]) expect(m.objects.some((o) => o.kind === 'lamp')).toBe(true);
    expect(forest.objects.some((o) => o.kind === 'lamp')).toBe(false);
  });

  it('are drawn fairly, or taken as chosen', () => {
    const n = {};
    for (let s = 1; s <= 800; s++) { const t = pickTheme('random', s * 7919); n[t] = (n[t] ?? 0) + 1; expect(pickTheme('random', s * 7919)).toBe(t); }
    for (const t of THEME_IDS) { expect(n[t], t).toBeGreaterThan(140); expect(pickTheme(t, 5)).toBe(t); }
    expect(THEME_CHOICES).toEqual(['random', ...THEME_IDS]);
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
