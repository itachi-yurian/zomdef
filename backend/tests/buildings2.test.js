import { describe, it, expect } from 'vitest';
import { BUILDINGS, TILE_SIZE } from '@zd/shared';
import { makeRoom, P, idle, place, give, core, BASE_TILE, act, zombieOf } from './gameplay.helpers.js';

const T = BASE_TILE;
const setup = () => { const room = makeRoom('coop', 1); const c = core(room); place(room, 0, c.x + 150, c.y); give(room, 0, { wood: 300, stone: 300, iron: 300, gold: 300 }); return room; };
const at = (tx, ty) => ({ x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 });

describe('landmines and frost towers', () => {
  it('a landmine arms, then blows up once under a zombie, hurting the crowd around it', () => {
    const room = setup();
    const id = act(room, 0, { t: 'build', type: 'landmine', tx: T.tx, ty: T.ty }).id;
    expect(id).toBeTruthy();
    const m = at(T.tx, T.ty);
    const a = zombieOf(room, 'walker', m.x + 2, m.y), b = zombieOf(room, 'walker', m.x + 40, m.y);
    a.hp = b.hp = 2000; a.speed = b.speed = 0;
    idle(room, 5); // not armed yet
    expect(room.buildings.list.has(id)).toBe(true);
    a.x = b.x - 38; a.y = m.y; // keep them on it
    idle(room, Math.ceil(BUILDINGS.landmine.mine.arm * 20) + 2);
    a.x = m.x; a.y = m.y; b.x = m.x + 40; b.y = m.y;
    idle(room, 2);
    expect(room.buildings.list.has(id)).toBe(false);
    expect(a.hp).toBeLessThan(2000);
    expect(b.hp).toBeLessThan(2000);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'boom')).toBe(true);
  });

  it('a frost tower slows zombies in range and does not reach far ones', () => {
    const room = setup();
    const r = act(room, 0, { t: 'build', type: 'frost_tower', tx: T.tx, ty: T.ty + 3 });
    expect(r.ok).toBe(true);
    const f = room.buildings.list.get(r.id);
    const z = zombieOf(room, 'walker', f.x + 80, f.y), far = zombieOf(room, 'walker', f.x + 400, f.y);
    z.hp = far.hp = 2000;
    idle(room, 22);
    expect(z.slowUntil).toBeGreaterThan(room.time);
    expect(z.slowMult).toBe(BUILDINGS.frost_tower.frost.slow[0]);
    expect(far.slowUntil > room.time).toBe(false);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'frost')).toBe(true);
  });
});
