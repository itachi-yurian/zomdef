import { describe, it, expect } from 'vitest';
import { DROP, DROPS, PET, generateMap } from '@zd/shared';
import { Companions } from '../src/core/Companions.js';
import { ClientPlayer } from '../src/entities/Player.js';
import { ClientWorld } from '../src/systems/ClientWorld.js';

const map = generateMap(1234), S = 2400;

/** A match with one or more players and nothing else in it. */
function match(pets = { a: 'dog' }, { mode = 'coop', drops } = {}) {
  const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any()), apply: () => undefined, set: () => true });
  const heard = [];
  const g = {
    init: { mode, drops }, time: 1, me: 'a', camera: { x: S, y: S }, cw: new ClientWorld(map), effects: any(), zombies: new Map(), entities: new Map(), drawPlayers: [], heard,
    audio: { at: (n) => heard.push(n) }, fx: { near: () => true, light() {} },
  };
  for (const [id, pet] of Object.entries(pets)) { const p = Object.assign(new ClientPlayer({ id, name: id, team: 'coop', pet }, 0), { x: S + g.drawPlayers.length * 40, y: S + 120, state: 0 }); g.entities.set(id, p); g.drawPlayers.push(p); }
  g.mates = new Companions(g);
  g.go = (secs, move = null) => { for (let i = 0; i < Math.round(secs * 60); i++) { g.time += 1 / 60; for (const p of g.drawPlayers) move?.(p, 1 / 60, g.time); g.mates.update(1 / 60); } };
  return g;
}
const gap = (q, p) => Math.hypot(q.x - p.x, q.y - p.y);

describe('pets on the screen', () => {
  it('trot after their owner, and sit down next to them', () => {
    for (const pet of ['dog', 'drone']) {
      const g = match({ a: pet }), p = g.entities.get('a');
      g.go(0.1);
      const q = g.mates.pets.get('a');
      expect(q.shown).toBe(true);
      expect(gap(q, p)).toBeLessThan(60);
      let far = 0, ran = 0;
      g.go(4, (o, dt, t) => { o.x += Math.cos(t) * 215 * dt; o.y += Math.sin(t) * 215 * dt; far = Math.max(far, gap(q, o)); ran += q.moving ? 1 : 0; });
      expect(far, pet).toBeLessThan(150);
      expect(ran, pet).toBeGreaterThan(200);
      g.go(1.5);
      expect(q.moving, pet).toBe(false);
      expect(gap(q, p), pet).toBeLessThan(62);
      if (pet === 'dog') expect(g.cw.move.circleBlocked(q.x, q.y, 6) && q.z < 4).toBe(false);
    }
  });

  it('are right behind an owner who comes out somewhere else', () => {
    const g = match(), p = g.entities.get('a');
    g.go(0.5);
    p.x += 1500;
    g.go(0.1);
    expect(gap(g.mates.pets.get('a'), p)).toBeLessThan(60);
  });

  it('stay out of sight without an owner to follow: dead, turned, or in Bomb', () => {
    const g = match(), p = g.entities.get('a');
    g.go(0.2);
    for (const [k, v, back] of [['state', 2, 0], ['zombie', true, false]]) { p[k] = v; g.go(0.1); expect(g.mates.pets.get('a').shown).toBe(false); p[k] = back; g.go(0.1); expect(g.mates.pets.get('a').shown).toBe(true); }
    const none = match({ a: 'none', b: undefined }); // (an older server says nothing about pets)
    none.go(0.2);
    expect(none.mates.pets.size).toBe(0);
    const bomb = match({ a: 'dog' }, { mode: 'bomb' });
    bomb.go(0.2);
    expect(bomb.mates.pets.size).toBe(0);
  });

  it('the dog rides along inside, the drone above', () => {
    const g = match({ a: 'dog', b: 'drone' });
    for (const p of g.drawPlayers) p.vehicle = 'car';
    g.go(0.3);
    expect(g.mates.pets.get('a').inside).toBe(true);
    expect(g.mates.pets.get('b').inside).toBe(false);
    const list = [];
    g.mates.gather(list, { sees: () => true });
    expect(list.map((q) => q.pet)).toEqual(['drone']);
  });

  it('fetch loot in the time the server gives them, and carry it home', () => {
    for (const pet of ['dog', 'drone']) {
      const g = match({ a: pet }), p = g.entities.get('a');
      g.go(0.5);
      const q = g.mates.pets.get('a');
      g.mates.drop({ id: 5, d: 'wood', x: p.x + 180, y: p.y });
      g.mates.go({ p: 'a', d: 5, t: 1 });
      g.go(0.45);
      expect(gap(q, { x: p.x + 180, y: p.y }), pet).toBeLessThan(20);
      g.go(0.25);
      const list = [];
      g.mates.gather(list, { sees: () => true });
      expect(q.has?.id, 'carried').toBe(5);
      expect(list.filter((d) => d._k === 8).length, 'not on the ground any more').toBe(0);
      g.go(0.35);
      expect(gap(q, p), pet).toBeLessThan(62);
      g.mates.gone({ id: 5, p: 'a', r: 'wood', n: 6, pet: 1 });
      expect(g.mates.drops.size).toBe(0);
      expect(g.heard).toContain('pickup');
    }
  });

  it('jump at a zombie and come back, whether it is still there or not', () => {
    for (const pet of ['dog', 'drone']) for (const there of [true, false]) {
      const g = match({ a: pet }), p = g.entities.get('a');
      g.go(0.5);
      const q = g.mates.pets.get('a');
      if (there) g.zombies.set(9, { id: 9, x: p.x + 90, y: p.y + 30 });
      g.mates.strike({ p: 'a', z: 9, x: p.x + 90, y: p.y + 30 });
      let near = 1e9, bit = false;
      g.go(PET.strikeDelay + 0.1, () => { near = Math.min(near, gap(q, { x: p.x + 90, y: p.y + 30 })); bit ||= q.bite > 0; });
      expect(bit, `${pet} ${there}`).toBe(true);
      if (pet === 'dog') expect(near).toBeLessThan(24);
      g.go(1.4);
      expect(gap(q, p)).toBeLessThan(62);
      expect(q.job).toBe(null);
    }
  });
});

describe('loot on the ground', () => {
  it('is there for whoever joins later, and goes when its time is up', () => {
    const g = match({ a: 'dog' }, { drops: [[1, 'ammo', S + 50, S, 12], [2, 'gold', S - 50, S, 0.4]] });
    expect([...g.mates.drops.values()].map((d) => d.d)).toEqual(['ammo', 'gold']);
    g.mates.gone({ id: 2 });
    expect(g.mates.drops.size).toBe(1);
    g.go(16); // its last message never came
    expect(g.mates.drops.size).toBe(0);
  });

  it('knows a picture for every kind, and ignores one it has never heard of', () => {
    const g = match();
    for (const d of Object.keys(DROPS)) g.mates.drop({ id: d, d, x: S, y: S });
    g.mates.drop({ id: 'x', d: 'unicorn', x: S, y: S });
    expect(g.mates.drops.size).toBe(Object.keys(DROPS).length);
    expect(g.mates.drops.get('wood').until - g.time).toBe(DROP.seconds);
    for (const id of Object.keys(DROPS)) g.mates.gone({ id, p: 'a', r: id === 'ammo' ? 'pistol' : id, n: 3 });
    expect(g.mates.drops.size).toBe(0);
  });
});
