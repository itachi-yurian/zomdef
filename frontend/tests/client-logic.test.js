import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import icons from '../src/assets/art/icons.json';
import { AMMO, BAG, CollisionWorld, TICK_MS, TICK_DT, PLAYER, SKILLS, VEHICLES, WEAPONS, WORLD_SIZE, stepPlayer, tickDash, DASH } from '@zd/shared';
import { Camera } from '../src/core/Camera.js';
import { Interpolation, rideAlong } from '../src/multiplayer/Interpolation.js';
import { Prediction } from '../src/multiplayer/Prediction.js';

describe('what the shop says about a price', () => {
  it('tells you when your bag is too small to save up for it', async () => {
    const { bagNote } = await import('../src/ui/format.js'), none = { wood: 0, stone: 0, iron: 0, gold: 0 };
    expect(bagNote(none, VEHICLES.car.cost, BAG.slots[0])).toBe('Needs 14 bag slots, you have 6');
    expect(bagNote(none, VEHICLES.motorcycle.cost, BAG.slots[0])).toBe('Needs 8 bag slots, you have 6');
    expect(bagNote(none, VEHICLES.motorcycle.cost, BAG.slots[1])).toBe(''); // (the way to the helicopter: one bigger bag is enough)
    expect(bagNote(none, VEHICLES.car.cost, BAG.slots.at(-1))).toBe('');
    expect(bagNote(VEHICLES.car.cost, VEHICLES.car.cost, BAG.slots[0])).toBe(''); // a Storage broke down, but you have it all
    for (const x of [...Object.values(WEAPONS), ...Object.values(AMMO)]) if (x.cost) expect(bagNote(none, x.cost, BAG.slots[0]), x.name).toBe('');
  });
});

describe('Camera', () => {
  it('never shows outside the world when the view is smaller than the world', () => {
    const c = new Camera();
    c.resize(1280, 720);
    for (const [x, y] of [[0, 0], [WORLD_SIZE, WORLD_SIZE], [10, 2000]]) {
      c.snapNext = true;
      c.follow(x, y, 0.016);
      expect(c.x - c.worldViewW / 2).toBeGreaterThanOrEqual(-1e-6);
      expect(c.x + c.worldViewW / 2).toBeLessThanOrEqual(WORLD_SIZE + 1e-6);
      expect(c.y - c.worldViewH / 2).toBeGreaterThanOrEqual(-1e-6);
      expect(c.y + c.worldViewH / 2).toBeLessThanOrEqual(WORLD_SIZE + 1e-6);
    }
  });
  it('follows smoothly (does not teleport after the first frame)', () => {
    const c = new Camera();
    c.resize(800, 600);
    c.follow(1000, 1000, 0.016);
    c.follow(1100, 1000, 0.016);
    expect(c.x).toBeGreaterThan(1000);
    expect(c.x).toBeLessThan(1100);
  });
  it('round-trips screen/world coordinates and scales UI independently on phones', () => {
    const c = new Camera();
    c.resize(390, 844);
    expect(c.scale).toBeGreaterThanOrEqual(0.45);
    c.follow(1200, 1300, 0.016);
    expect(c.screenToWorldX(c.worldToScreenX(1234))).toBeCloseTo(1234, 6);
    expect(c.worldViewW).toBeGreaterThan(400); // still shows a useful slice of the world
  });
  it('culls', () => {
    const c = new Camera();
    c.resize(800, 600);
    c.follow(1280, 1280, 0.016);
    expect(c.sees(1280, 1280, 10)).toBe(true);
    expect(c.sees(200, 200, 10)).toBe(false);
  });
});

describe('Passengers of the car you drive', () => {
  const was = { x: 100, y: 100, aim: 0 }, now = { x: 160, y: 100, aim: Math.PI / 2 };
  it('stay in their seat although the server shows them a moment behind', () => {
    const p = { x: 100 - 12, y: 100 + 7 }; // back right
    expect(rideAlong(p, was, now)).toBe(true);
    expect(p.x).toBeCloseTo(160 - 7); expect(p.y).toBeCloseTo(100 - 12); // turned with the car
  });
  it('are left alone when they sit in another car', () => {
    const p = { x: 300, y: 120 };
    expect(rideAlong(p, was, now)).toBe(false);
    expect(p).toEqual({ x: 300, y: 120 });
  });
});

describe('Interpolation', () => {
  const snap = (t, x) => ({ t, p: [['a', x, 0, 0, 100, 1]] });
  it('blends between two snapshots at the render time', () => {
    const it = new Interpolation(100);
    it.push(snap(10, 100), 1000); // st=500ms
    it.push(snap(11, 110), 1050); // st=550ms ; offset = -500
    const out = new Map();
    it.sample(1000 + 75 + 100, out); // render server time = 1175-500-100 = 575 -> beyond newest: clamp
    expect(out.get('a').x).toBe(110);
    it.sample(1000 + 25 + 100, out); // rt = 525 -> halfway
    expect(out.get('a').x).toBeCloseTo(105, 5);
  });
  it('interpolates angles the short way round', () => {
    const it = new Interpolation(0);
    it.push({ t: 1, p: [['a', 0, 0, 3.0, 100, 1]] }, 0);
    it.push({ t: 2, p: [['a', 0, 0, -3.0, 100, 1]] }, TICK_MS);
    const out = new Map();
    it.sample(TICK_MS / 2 + 0 + (it.offset ?? 0) * 0, out);
    const a = out.get('a').aim;
    expect(Math.abs(Math.abs(a) - Math.PI)).toBeLessThan(0.2); // passes near +-PI, not through 0
  });
  it('drops entities that left and ignores out-of-order snapshots', () => {
    const it = new Interpolation(0);
    it.push({ t: 5, p: [['a', 1, 1, 0, 1, 1], ['b', 2, 2, 0, 1, 1]] }, 0);
    it.push({ t: 4, p: [['a', 9, 9, 0, 1, 1]] }, 10);
    expect(it.buf).toHaveLength(1);
    it.push({ t: 6, p: [['a', 1, 1, 0, 1, 1]] }, TICK_MS);
    const out = new Map();
    it.sample(100, out);
    expect(out.has('b')).toBe(false);
  });
});

describe('Prediction', () => {
  const world = new CollisionWorld();
  world.add({ id: 1, x: 640, y: 500, r: 30 });

  it('predicted state equals what the server would compute (no correction needed)', () => {
    const p = new Prediction(world, 500, 500);
    const server = { x: 500, y: 500 };
    for (let i = 0; i < 10; i++) {
      const cmd = p.apply(1, 0, 0);
      stepPlayer(world, server, cmd, TICK_DT);
    }
    // server has processed 6 of the 10 commands when the snapshot is taken
    const s2 = { x: 500, y: 500 };
    for (let i = 0; i < 6; i++) stepPlayer(world, s2, { mx: 1, my: 0 }, TICK_DT);
    const before = { ...p.pos };
    expect(p.reconcile(s2.x, s2.y, 5)).toBe(0);
    expect(p.pos).toEqual(before);
    expect(p.pending).toHaveLength(4);
  });
  it('corrects when the server disagrees (e.g. a blocked move) and hides the jump visually', () => {
    const p = new Prediction(world, 500, 500);
    for (let i = 0; i < 4; i++) p.apply(1, 0, 0);
    const predicted = p.pos.x;
    const err = p.reconcile(500, 500, 3); // server says: you never moved (e.g. dropped inputs)
    expect(err).toBeGreaterThan(0.5);
    expect(p.pos.x).toBeCloseTo(500, 5);
    expect(p.errX).toBeCloseTo(predicted - 500, 5); // rendered offset keeps the picture continuous
    p.decayError(1);
    expect(Math.abs(p.errX)).toBeLessThan(0.01);
  });
  it('snaps on teleport-sized disagreement and respects collisions on replay', () => {
    const p = new Prediction(world, 500, 500);
    p.apply(1, 0, 0);
    p.reconcile(100, 100, 0);
    expect(p.pos.x).toBe(100);
    const q = new Prediction(world, 600, 500);
    for (let i = 0; i < 30; i++) q.apply(1, 0, 0);
    expect(q.pos.x).toBeLessThanOrEqual(640 - 30 - PLAYER.radius + 1e-6); // blocked by the rock
  });
  it('dash: predicted exactly like the server, asks the server only for dashes it shows', () => {
    const p = new Prediction(world, 120, 200);
    const server = { x: 120, y: 200, dashT: 0, dashCd: 0, dashX: 1, dashY: 0 };
    const cmds = [];
    for (let i = 0; i < 70; i++) {
      const cmd = p.apply(1, 0.3, 0.5, i === 2 || i === 10 || i === 60);
      if (i === 2) expect(p.dashed).toBe(true);
      cmds.push(cmd);
      tickDash(server);
      stepPlayer(world, server, cmd, TICK_DT);
      expect(p.pos.x).toBeCloseTo(server.x, 9);
      expect(p.pos.y).toBeCloseTo(server.y, 9);
    }
    expect(cmds[2].dash).toBe(true);
    expect(cmds[10].dash).toBeUndefined(); // still recharging: not sent
    expect(cmds[60].dash).toBe(true); // recharged (60 - 2 > DASH.cooldownTicks commands later)
  });
  it('dash: a snapshot mid-dash replays the rest of the dash from the saved timers', () => {
    const p = new Prediction(world, 120, 200);
    const s = { x: 120, y: 200, dashT: 0, dashCd: 0, dashX: 1, dashY: 0 };
    const cmds = [];
    for (let i = 0; i < 8; i++) cmds.push(p.apply(0, 1, 0, i === 1));
    for (let i = 0; i <= 2; i++) { tickDash(s); stepPlayer(world, s, cmds[i], TICK_DT); } // the server is mid-dash
    const before = { x: p.pos.x, y: p.pos.y, cd: p.pos.dashCd };
    expect(p.reconcile(s.x, s.y, 2)).toBe(0);
    expect(p.pos.x).toBeCloseTo(before.x, 9);
    expect(p.pos.y).toBeCloseTo(before.y, 9);
    expect(p.pos.dashCd).toBe(before.cd);
    expect(p.pos.y - 200).toBeCloseTo(DASH.speed * TICK_DT * DASH.ticks + PLAYER.speed * TICK_DT * (8 - DASH.ticks), 6);
  });
  it('continues numbering after a resume', () => {
    const p = new Prediction(world, 0, 0);
    p.reset(10, 10, 57);
    expect(p.apply(0, 0, 0).seq).toBe(57);
  });
});

describe('Icon sheet', () => {
  it('is as big in the styles as it is on disk (or every icon is squeezed)', () => {
    const css = readFileSync(new URL('../css/main.css', import.meta.url), 'utf8');
    expect(css.match(/icons\.webp'\) 0 0 \/ (\d+)% (\d+)%/).slice(1).map(Number)).toEqual([icons.cols * 100, icons.rows * 100]);
    expect(Math.ceil(icons.names.length / icons.cols)).toBeLessThanOrEqual(icons.rows);
    expect(Object.values(SKILLS).map((s) => s.icon).filter((n) => !icons.names.includes(n))).toEqual([]); // every skill has its picture
  });
});
