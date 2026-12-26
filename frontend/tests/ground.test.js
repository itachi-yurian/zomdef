import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateMap } from '@zd/shared';
import { Ground } from '../src/core/art/terrain.js';
import { Camera } from '../src/core/Camera.js';

/** Canvases that only know their size, and a clock that only painting moves on. */
let now, canvases;
const pen = (does) => new Proxy({ createPattern: () => ({ setTransform() {} }), ...does }, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
beforeEach(() => {
  now = 0; canvases = [];
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('document', { createElement: () => { const c = { width: 0, height: 0, getContext: () => pen() }; canvases.push(c); return c; } });
  vi.stubGlobal('DOMMatrix', class { scale() { return this; } });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const map = generateMap(7919);

/**
 * The ground of a match. `frame()` draws it once and tells what was seen: `drawn` pictures, `sketches` where there was none
 * yet, and in how many of those `ways` were drawn. `painted`: the pictures that were begun.
 */
function world(tier = 'l') {
  const sheets = new Map(), art = { sheet: (n) => { if (!sheets.has(n)) sheets.set(n, { tier, want: '', img: { width: 512, texture: true }, id: () => 0, get ready() { return this.img !== null; } }); return sheets.get(n); } };
  const w = { sheets, painted: [], quality: [1.25, true], cam: new Camera(map.size) }, seen = { sketches: 0, ways: 0, drawn: [] };
  const g = (w.ground = new Ground(map, art));
  g._paint = function* (_, cx, cy) { w.painted.push(`${cx},${cy}`); for (let i = 0; i < 4; i++) { now += 2; yield; } };
  const ctx = pen({ stroke: () => { seen.ways++; }, drawImage: (img) => {
    if (!img.width) throw new Error('drew a canvas that was given back');
    if (img.texture) seen.sketches++; else seen.drawn.push(img);
  } });
  w.cam.resize(1280, 720);
  w.frame = () => { seen.sketches = seen.ways = 0; seen.drawn = []; now += 16; g.draw(ctx, pen(), w.cam, ...w.quality, 5); return seen; };
  w.settle = () => { for (let i = 0; i < 600; i++) { const t = now + 16; w.frame(); if (now === t) return; } throw new Error('never done'); }; // (nothing left to paint)
  w.textures = (t) => { for (const s of sheets.values()) { s.tier = t; s.want = ''; } };
  w.fetch = (t) => { for (const s of sheets.values()) s.want = s.tier === t ? '' : t; };
  return w;
}
const memory = () => canvases.reduce((sum, c) => sum + c.width * c.height * 4, 0) / 1e6;

describe('the ground', () => {
  it('keeps its pictures on screen when the picture quality changes, until it is all painted anew', () => {
    const w = world(), size = () => new Set(w.frame().drawn.map((c) => c.width));
    w.settle();
    expect(w.frame().sketches).toBe(0);
    for (const [quality, tier, px] of [[[1.25, false], 'l', 320], [[1.25, true], 'l', 320], [[2, true], 'h', 512], [[1.25, true], 'l', 320], [[1.25, false], 'l', 320]]) {
      const before = w.painted.length;
      w.quality = quality; w.fetch(tier);
      for (let i = 0; i < 400; i++) {
        if (i === 30) w.textures(tier);
        expect(w.frame().sketches).toBe(0);
      }
      expect(w.painted.length - before).toBeGreaterThanOrEqual(new Set(w.frame().drawn).size);
      expect(size()).toEqual(new Set([px]));
      expect(w.ground.past.size).toBe(0);
      expect(w.ground.detail).toBe(quality[1]);
    }
  });

  it('waits for the big textures, and paints everything once', () => {
    const w = world();
    w.settle();
    w.painted.length = 0; w.quality = [2, true]; w.fetch('h');
    for (let i = 0; i < 100; i++) w.frame();
    expect(w.painted).toEqual([]);
    expect(w.ground.ss).toBe(1.25);
    w.textures('h');
    w.settle();
    expect(w.painted.length).toBeGreaterThan(20);
    expect(new Set(w.painted).size).toBe(w.painted.length);
    expect(w.ground.ss).toBe(2);
  });

  it('starts with the textures it has, and gets sharp once the big ones are there', () => {
    const w = world();
    w.quality = [2, true]; w.frame(); // (this asks for the textures)
    w.fetch('h'); w.settle();
    expect(w.ground.settled(w.cam)).toBe(true); // a match can begin
    const first = w.painted.length;
    w.textures('h');
    expect(w.frame().sketches).toBe(0);
    expect(w.ground.settled(w.cam)).toBe(true);
    w.settle();
    expect(w.painted.length).toBe(first * 2);
    w.textures('h'); for (let i = 0; i < 20; i++) w.frame();
    expect(w.painted.length).toBe(first * 2); // and that is that
  });

  it('has its paths at once after a jump across the map', () => {
    const w = world(), g = w.ground;
    w.settle();
    w.cam.x -= 1700; w.cam.y += 1500;
    const [x0, y0, x1, y1] = g._view(w.cam), all = (x1 - x0 + 1) * (y1 - y0 + 1);
    let ways = 0;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (g._roads(cx, cy, g._near.get(cy * 64 + cx) ?? [])) ways++;
    expect(ways).toBeGreaterThan(4);
    const seen = w.frame();
    expect(seen).toMatchObject({ sketches: all, ways });
    for (let i = 0, last = all; i < 200 && last; i++) { const n = w.frame().sketches; expect(n).toBeLessThanOrEqual(last); last = n; }
    expect(w.frame().sketches).toBe(0);
  });

  it('paints new ground before it touches what has a picture', () => {
    const w = world();
    w.settle();
    w.painted.length = 0; w.quality = [1.25, false];
    w.cam.x += 700; // new ground on the right, old ground on the left
    const [x0, , x1] = w.ground._view(w.cam), had = new Set(w.ground.chunks.keys());
    w.frame();
    const [cx, cy] = w.painted[0].split(',').map(Number);
    expect(had.has(cy * 64 + cx)).toBe(false);
    expect(cx).toBeGreaterThan(x0); expect(cx).toBeLessThanOrEqual(x1);
  });

  it('keeps the memory small when the quality changes again and again on the way', () => {
    const w = world('h');
    w.quality = [2, true]; w.settle();
    const one = memory();
    for (let i = 0; i < 400; i++) {
      w.cam.x = map.size / 2 + Math.sin(i / 60) * 1500; w.cam.y = map.size / 2 + Math.cos(i / 47) * 1200;
      if (i % 9 === 0) w.quality = [i % 2 ? 2 : 1.25, i % 4 < 2];
      w.frame();
      expect(w.ground.past.size).toBeLessThanOrEqual(64);
      expect(memory()).toBeLessThan(one * 2.6);
    }
    w.settle();
    expect(memory()).toBeLessThanOrEqual(46);
  });
});
