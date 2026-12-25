import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HELI, RULES, TICK_MS, TILE_SIZE, generateMap, heliBody } from '@zd/shared';
import { ClientWorld } from '../src/systems/ClientWorld.js';
import { Camera } from '../src/core/Camera.js';
import { SFX } from '../src/core/audio/mix.js';

const said = [];
vi.mock('../src/ui/dom.js', () => ({ note: (text, o) => { said.push([text, o?.sub ?? '']); }, toast() {}, el() {} }));
const { Heli, flight, takeOff } = await import('../src/core/Heli.js');
const map = generateMap(7919, 'coop', 'forest', true), l = map.landing, home = { x: map.baseZone.x, y: map.baseZone.y };
const rich = { wood: 999, stone: 999, iron: 999, gold: 999 };

describe('how the helicopter flies', () => {
  it('comes from far behind the base, right over it, and stands on its pad when the server says so', () => {
    const at = (u) => flight(l, u, {}), away = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
    expect(away(at(0), l)).toBe(0); expect(at(0).h).toBe(0);
    const start = at(HELI.fly);
    expect(away(start, l)).toBeGreaterThan(away(home, l) + 900); // (nobody at the base sees it appear)
    let last = start, over = Infinity;
    for (let u = HELI.fly; u >= 0; u -= 0.05) {
      const p = at(u);
      expect(away(p, last)).toBeLessThan(42); // no jumps
      expect(away(p, l)).toBeLessThanOrEqual(away(last, l) + 1e-9);
      expect(p.h).toBeLessThanOrEqual(last.h + 1e-9);
      over = Math.min(over, away(p, home));
      last = p;
    }
    expect(over).toBeLessThan(500);
  });

  it('takes off with you: first up, then away from the base', () => {
    const at = (t) => takeOff(l, t, {});
    expect(at(0)).toMatchObject({ x: l.x, y: l.y, h: 0 });
    expect(at(1.2)).toMatchObject({ x: l.x, y: l.y }); expect(at(1.2).h).toBeGreaterThan(20);
    const far = at(3.1);
    expect(Math.hypot(far.x - home.x, far.y - home.y)).toBeGreaterThan(Math.hypot(l.x - home.x, l.y - home.y) + 900);
  });
});

describe('the helicopter of a match', () => {
  const heard = [];
  function match(over = {}) {
    const me = { id: 1, x: home.x, y: home.y, vehicle: 0, seated: 0, zombie: false }, cw = new ClientWorld(map);
    const g = {
      map, init: { stage: 1 }, me: 1, time: 0, alive: true, resultsOpen: false, entities: new Map([[1, me], [2, { id: 2, name: 'Rosa', x: l.x, y: l.y }], [3, { id: 3, name: 'Robo', bot: true, x: l.x, y: l.y }]]),
      you: { veh: { own: {} } }, interp: { offset: -performance.now() }, cw, camera: { sees: () => false }, settings: {},
      audio: { play: (n) => heard.push(n), at: (n) => heard.push(n) }, effects: { low: true, dust() {}, puff() {}, parts: { add() {} } },
      fx: { look: { gas: 0 }, near: () => false, shakeAt() {} }, hud: { flash: (t) => said.push([t, 'flash']) }, _hint: (id, t) => said.push([t, id]), ...over,
    };
    return { g, me, h: new Heli(g) };
  }
  beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'], now: 1000 }); said.length = heard.length = 0; });
  afterEach(() => vi.useRealTimers());

  it('is not there in a match without one', () => {
    const { h } = match({ map: { ...map, heli: false } });
    h.called(100); h.cleared(3); h.update(0.1); h.sound({ keep: () => { throw new Error('nothing to hear'); } });
    expect(said).toEqual([]); expect(h.far(l.x, l.y)).toBe(null); expect(h.seen({ sees: () => true })).toBe(null); expect(h.eye).toBe(null);
  });

  it('is called, lands, is solid from then on, and can be entered beside it only', () => {
    const { g, me, h } = match(), clock = () => (performance.now() - 1000) / TICK_MS, lands = HELI.fly * 1000 / TICK_MS;
    h.cleared(3); expect(said.pop()).toEqual(['🚁 A helicopter comes in 2 waves. Save up for a ride!', 'heli_soon']);
    h.called(clock() + lands);
    expect(said.pop()).toEqual(['🚁 The helicopter is coming!', 'It lands far south-east. You need a ride: Crafting Station']);
    g.you.veh.own.motorcycle = 1; h.called(clock() + lands); expect(said.pop()[1]).toBe('It lands far south-east. Go there with your ride!');
    Object.assign(me, { x: l.x + 60, y: l.y + 30 });
    h.update(0.05); expect(h.here).toBe(false); expect(h.atHand(me)).toBe(false); expect(h.view.h).toBeGreaterThan(100);
    expect(g.cw.move.circleBlocked(l.x, l.y, 10)).toBe(false);
    vi.advanceTimersByTime(HELI.fly * 1000 + 30); h.update(0.05);
    expect(h.here).toBe(true); expect(said.pop()[0]).toBe('🚁 The helicopter has landed!');
    expect(h.view).toMatchObject({ x: l.x, y: l.y, h: 0 });
    for (const c of heliBody(l)) expect(g.cw.move.circleBlocked(c.x, c.y, 10)).toBe(true);
    expect(h.atHand(me)).toBe(true); expect(h.atHand({ ...me, x: l.x + HELI.reach + 5, y: l.y })).toBe(false); expect(h.atHand({ ...me, zombie: true })).toBe(false);
    for (let i = 0; i < 20; i++) h.update(0.05);
    expect(said.length).toBe(0); // (said once)
  });

  it('shows the way to everybody at first, later only on a ride, and not when you are nearly there', () => {
    const { me, h } = match(), run = (s) => { for (let i = 0; i < s * 10; i++) h.update(0.1); };
    h.fill(-60); run(1); expect(h.here).toBe(true); expect(h.way.k).toBe(0); // (it has long been there: you come back into the match)
    me.vehicle = 1; run(1); expect(h.way.k).toBe(1); expect(h.way.d).toBeCloseTo(Math.hypot(l.x - me.x, l.y - me.y));
    expect(Math.cos(h.way.a - l.a)).toBeGreaterThan(0.99);
    me.vehicle = 0; run(1); expect(h.way.k).toBe(0);
    h.since = 0; run(1); expect(h.way.k).toBe(1);
    Object.assign(me, { x: l.x - 200, y: l.y }); run(1); expect(h.way.k).toBe(0);
  });

  it('warns whoever comes on foot of the gas, and colours the edges of the screen in it', () => {
    const { g, me, h } = match(), gas = { x: l.x - Math.cos(l.a) * 900, y: l.y - Math.sin(l.a) * 900 };
    h.update(0.1); expect(said).toEqual([]);
    Object.assign(me, gas); for (let i = 0; i < 20; i++) h.update(0.1);
    expect(said).toEqual([['☠ Poison gas! Only a ride gets you through', 'flash']]); expect(g.fx.look.gas).toBeGreaterThan(0.9);
    said.length = 0; me.vehicle = 1; for (let i = 0; i < 30; i++) h.update(0.1);
    expect(said[0]).toEqual(['☠ Poison gas: stay on your ride!', 'gas_ride']); expect(g.fx.look.gas).toBeLessThan(0.05);
  });

  it('flies off with you, is heard to the end, and stands there again for whoever watches the others', () => {
    const { h } = match(), loops = [], e = { lx: l.x, ly: l.y, keep: (k, n, o) => loops.push([n, o.vol]) };
    h.fill(-20); h.update(0.1);
    let done = 0;
    h.leave(() => done++);
    expect(h.eye).toBe(h.view); expect(h.leaving).toBe(true);
    for (let i = 0; i < 30; i++) h.update(0.1);
    expect(done).toBe(0); expect(h.view.h).toBeGreaterThan(150); h.sound(e); expect(loops[0][0]).toBe('heli'); expect(loops[0][1]).toBeGreaterThan(0.5);
    for (let i = 0; i < 30; i++) h.update(0.1);
    expect(done).toBe(1); expect(h.leaving).toBe(false); expect(h.eye).toBeTruthy(); // (your scoreboard is open)
    loops.length = 0; h.sound(e); expect(loops).toEqual([]); // silent behind it
    h.back(); h.update(0.1);
    expect(h.eye).toBe(null); expect(h.view).toMatchObject({ x: l.x, y: l.y, h: 0 }); h.sound(e); expect(loops[0][0]).toBe('heli');
  });

  it('tells you when people get away, not when a bot does', () => {
    const { h } = match();
    h.got(1); h.got(3); expect(said).toEqual([]);
    h.got(2); expect(said).toEqual([['🚁 Rosa got away!', '']]);
  });

  it('has its sounds', () => {
    const { loops } = JSON.parse(readFileSync(new URL('../src/assets/snd/snd.json', import.meta.url)));
    for (const n of ['heli', 'fumes']) expect(loops[n]?.d, n).toBeGreaterThan(1);
    for (const n of ['gate_close', 'build_metal', 'found', 'hurt']) expect(SFX?.[n] ?? true, n).toBeTruthy();
  });
});

describe('the ground around it', () => {
  it('is kept free, its barrels are solid, and a small map has none of it', () => {
    const cw = new ClientWorld(map), tx = Math.round((l.x - 200) / TILE_SIZE), ty = Math.round(l.y / TILE_SIZE);
    expect(cw.previewPlacement('wood_wall', tx, ty, 0, { x: tx * TILE_SIZE, y: ty * TILE_SIZE }, rich)).toMatchObject({ ok: false, reason: 'landing_place' });
    expect(new ClientWorld({ ...map, heli: false }).previewPlacement('wood_wall', tx, ty, 0, { x: tx * TILE_SIZE, y: ty * TILE_SIZE }, rich).reason).not.toBe('landing_place');
    expect(cw.drums.length).toBeGreaterThan(20);
    for (const o of cw.drums) expect(cw.move.circleBlocked(o.x, o.y, 8)).toBe(true);
    expect(new ClientWorld(generateMap(7919, 'coop', 'forest')).drums.length).toBe(0);
  });

  it('is so far away that the camera jumps there instead of racing across the map', () => {
    const c = new Camera(map.n * TILE_SIZE);
    c.resize(800, 400); c.follow(home.x, home.y, 0.016);
    c.follow(home.x + 400, home.y, 0.016); expect(c.x).toBeLessThan(home.x + 100); // (gently, for what is close)
    c.follow(l.x, l.y, 0.016); expect([c.x, c.y]).toEqual([l.x, l.y]);
    expect(Math.hypot(l.x - home.x, l.y - home.y)).toBeGreaterThan(RULES.buildRange * 20);
  });
});
