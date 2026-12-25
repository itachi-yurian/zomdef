import { describe, it, expect } from 'vitest';
import { BUILDINGS, RULES, TILE_SIZE, WEAPONS, XP, buildXp, repairCost } from '@zd/shared';
import { actionSchema } from '@zd/shared/schemas';
import { makeRoom, P, idle, place, give, core, BASE_TILE, act, zombieOf } from './gameplay.helpers.js';

const T = BASE_TILE, MUCH = { wood: 900, stone: 900, iron: 900, gold: 900 };
const setup = (n = 1, who = [], mode = 'coop') => {
  const room = makeRoom(mode, n, {}, 42, who);
  const c = core(room, room.teamOf(P(room)));
  if (c) for (let i = 0; i < n; i++) place(room, i, c.x + 150, c.y + i * 30);
  for (let i = 0; i < n; i++) give(room, i, MUCH);
  return room;
};
const bag = (room, i = 0) => ({ ...room.poolOf(P(room, i)).res });
/** `n` free places next to each other for something, the `k`-th such line near the base. */
const line = (room, n, k = 0, type = 'wood_wall') => {
  const [w, h] = BUILDINGS[type].size;
  for (let ty = T.ty - 8; ty < T.ty + 10; ty += h) for (let tx = T.tx - 7; tx < T.tx + 6; tx++) {
    const at = Array.from({ length: n }, (_, i) => [tx + i * w, ty]);
    if (at.every(([x, y]) => room.buildings.check(P(room), { type, tx: x, ty: y }).ok && Math.hypot((x + w / 2) * TILE_SIZE - P(room).x, (y + h / 2) * TILE_SIZE - P(room).y) > 60) && k-- <= 0) return at;
  }
  throw new Error('no room');
};

/** A turret on the `k`-th place that is good for one. */
const turret = (room, k = 0) => { const [[tx, ty]] = line(room, 1, k, 'basic_turret'); return act(room, 0, { t: 'build', type: 'basic_turret', tx, ty }); };

describe('a row of walls', () => {
  it('goes up with one stroke, for the price of each of them', () => {
    const room = setup(), was = bag(room), at = line(room, 6);
    const r = act(room, 0, { t: 'row', type: 'wood_wall', at });
    expect(r.ok).toBe(true);
    expect(r.ids).toHaveLength(6);
    expect(was.wood - bag(room).wood).toBe(60);
    expect(at.every(([x, y]) => room.buildings.occupied(x, y))).toBe(true);
    expect(P(room).built).toBe(6);
  });
  it('leaves out what cannot stand there, and stops when the bag is empty', () => {
    const room = setup(), at = line(room, 6), build = (row) => act(room, 0, { t: 'row', type: 'wood_wall', at: row });
    act(room, 0, { t: 'build', type: 'wood_wall', tx: at[2][0], ty: at[2][1] });
    expect(build(at).ids).toHaveLength(5);
    room.poolOf(P(room)).res.wood = 35;
    expect(build(line(room, 6)).ids).toHaveLength(3);
    expect(bag(room).wood).toBe(5);
    expect(build(line(room, 6))).toEqual({ ok: false, error: 'cannot_afford' });
    expect(act(room, 0, { t: 'row', type: 'wood_wall', at: [[1, 1], [2, 1]] }).ok).toBe(false); // (far away)
  });
  it('has the same rules as building one by one', () => {
    const room = setup(), at = line(room, 3);
    P(room).health = 0; P(room).state = 2;
    expect(act(room, 0, { t: 'row', type: 'wood_wall', at }).error).toBe('not_alive');
    expect(act(makeRoom('bomb', 2), 0, { t: 'row', type: 'wood_wall', at }).error).toBe('no_building_in_this_mode');
  });
  it('is not longer than a stroke can be', () => {
    const at = (n) => Array.from({ length: n }, (_, i) => [i, 0]);
    expect(actionSchema.safeParse({ t: 'row', type: 'wood_wall', at: at(RULES.rowMost) }).success).toBe(true);
    for (const bad of [at(RULES.rowMost + 1), [], [[1]], [[1, 2, 3]], [[-1, 0]], [[0.5, 0]], [[1e6, 0]]]) expect(actionSchema.safeParse({ t: 'row', type: 'wood_wall', at: bad }).success).toBe(false);
  });
});

describe('taking back what you have just built', () => {
  it('gives the full price back, once', () => {
    const room = setup(), was = bag(room);
    const { ids } = act(room, 0, { t: 'row', type: 'stone_wall', at: line(room, 4) });
    const t = turret(room);
    expect(act(room, 0, { t: 'undo', ids: [...ids, t.id] })).toEqual({ ok: true, n: 5 });
    expect(bag(room)).toEqual(was);
    expect(P(room).built).toBe(0);
    expect([...room.buildings.list.values()].filter((b) => b.type !== 'core')).toHaveLength(0);
    expect(act(room, 0, { t: 'undo', ids })).toEqual({ ok: false, error: 'not_found' });
    idle(room, 1);
    expect(room.events.filter((e) => e.k === 'b-' && e.why === 'undo')).toHaveLength(5);
  });
  it('an Engineer gets back what they paid, not more', () => {
    const room = setup(1, [{ cls: 'engineer' }]), was = bag(room);
    const { id } = turret(room);
    expect(was.wood - bag(room).wood).toBeLessThan(BUILDINGS.basic_turret.build.wood);
    act(room, 0, { t: 'undo', ids: [id] });
    expect(bag(room)).toEqual(was);
  });
  it('only for a few seconds, only what is as new, and only your own', () => {
    const room = setup(2), at = line(room, 4), put = (i, k) => act(room, i, { t: 'build', type: 'stone_wall', tx: at[k][0], ty: at[k][1] }).id;
    const late = put(0, 0);
    idle(room, RULES.undoSeconds * 20 + 2);
    const hurt = put(0, 1), better = put(0, 2), theirs = put(1, 3);
    room.buildings.damage(room.buildings.list.get(hurt), 5);
    act(room, 0, { t: 'upgrade', id: better });
    for (const id of [late, hurt, better, theirs]) expect(act(room, 0, { t: 'undo', ids: [id] })).toEqual({ ok: false, error: 'too_late' });
    expect(act(room, 1, { t: 'undo', ids: [hurt, theirs] })).toEqual({ ok: true, n: 1 });
    expect(act(room, 0, { t: 'undo', ids: [[...room.buildings.list.values()].find((b) => b.type === 'core').id] }).ok).toBe(false);
  });
  it('a turret that has fired stays', () => {
    const room = setup(), { id } = turret(room);
    const b = room.buildings.list.get(id), z = zombieOf(room, 'walker', b.x + 120, b.y);
    z.hp = z.maxHp = 1e5; z.speed = 0;
    idle(room, 30);
    expect(act(room, 0, { t: 'undo', ids: [id] }).error).toBe('too_late');
  });
  it('so does a Crafting Station that has sold something', () => {
    const room = setup();
    room.cfg.craftRange = RULES.buildRange; // (near enough wherever it stands)
    const put = () => { const [[tx, ty]] = line(room, 1, 0, 'crafting_station'); return act(room, 0, { t: 'build', type: 'crafting_station', tx, ty }).id; };
    const id = put();
    expect(act(room, 0, { t: 'buy', what: 'weapon', item: 'nothing' }).ok).toBe(false); // (no sale)
    expect(act(room, 0, { t: 'undo', ids: [id] }).ok).toBe(true);
    for (const sale of [{ t: 'buy', what: 'weapon', item: 'shotgun' }, { t: 'buy', what: 'ammo', item: WEAPONS.shotgun.ammo }, { t: 'vehicle', what: 'buy', item: 'motorcycle' }]) {
      const shop = put();
      expect(act(room, 0, sale)).toMatchObject({ ok: true });
      expect(act(room, 0, { t: 'undo', ids: [shop] })).toEqual({ ok: false, error: 'too_late' });
      room.buildings.remove(room.buildings.list.get(shop), 'test');
      give(room, 0, MUCH);
    }
  });
  it('and a Repair Station that has mended something', () => {
    const room = setup(), put = () => { const [[tx, ty]] = line(room, 1, 0, 'repair_station'); return act(room, 0, { t: 'build', type: 'repair_station', tx, ty }).id; };
    const first = put();
    idle(room, 40); // nothing is broken
    expect(act(room, 0, { t: 'undo', ids: [first] }).ok).toBe(true);
    const id = put(), b = room.buildings.list.get(id), wall = act(room, 0, { t: 'build', type: 'stone_wall', tx: b.tx + 2, ty: b.ty }).id;
    room.buildings.damage(room.buildings.list.get(wall), 30);
    idle(room, 40);
    expect(act(room, 0, { t: 'undo', ids: [id] }).error).toBe('too_late');
  });
  it('building and taking back again and again brings no XP', () => {
    const room = setup(), p = P(room), one = buildXp(BUILDINGS.basic_turret.build);
    p.xpEarned = 0; p.xpPart = 0;
    const cycle = (i) => { const r = turret(room, i); expect(r.ok).toBe(true); return r.id; };
    for (let i = 0; i < 12; i++) act(room, 0, { t: 'undo', ids: [cycle(i)] });
    expect(p.xpEarned + p.xpPart).toBeCloseTo(one);
    const keep = cycle(0); // the last one stays: it has been paid for already
    expect(p.xpEarned + p.xpPart).toBeCloseTo(one);
    expect(p.xpOwed).toBeCloseTo(0);
    cycle(3);
    expect(p.xpEarned + p.xpPart).toBeCloseTo(one * 2);
    expect(room.buildings.list.has(keep)).toBe(true);
    expect(XP.match).toBeGreaterThan(one * 2);
  });
});

describe('repairing everything around you', () => {
  const hurt = (room, id, part) => { const b = room.buildings.list.get(id); b.hp = b.maxHp * part; return b; };
  it('mends all of it for the usual price', () => {
    const room = setup(), { ids } = act(room, 0, { t: 'row', type: 'stone_wall', at: line(room, 4) });
    const bs = ids.map((id, i) => hurt(room, id, 0.2 + i * 0.2)), was = bag(room);
    const cost = bs.reduce((a, b) => a + repairCost(b.type, b.hp, b.maxHp).stone, 0);
    expect(act(room, 0, { t: 'mend' })).toEqual({ ok: true, n: 4 });
    for (const b of bs) expect(b.hp).toBe(b.maxHp);
    expect(was.stone - bag(room).stone).toBe(cost);
    expect(act(room, 0, { t: 'mend' })).toEqual({ ok: false, error: 'full_health' });
  });
  it('starts with the worst when the bag does not hold enough', () => {
    const room = setup(), { ids } = act(room, 0, { t: 'row', type: 'wood_wall', at: line(room, 3) });
    const [a, b, c] = ids.map((id, i) => hurt(room, id, [0.9, 0.05, 0.5][i])), pool = room.poolOf(P(room));
    pool.res.wood = repairCost('wood_wall', b.hp, b.maxHp).wood;
    expect(act(room, 0, { t: 'mend' })).toEqual({ ok: true, n: 1 });
    expect([a.hp < a.maxHp, b.hp === b.maxHp, c.hp < c.maxHp]).toEqual([true, true, true]);
    expect(act(room, 0, { t: 'mend' })).toEqual({ ok: false, error: 'cannot_afford' });
  });
  it('leaves alone what is out of reach or belongs to somebody else', () => {
    const room = setup(2, [], 'competitive'), p = P(room), q = P(room, 1), mine = core(room, room.teamOf(p)), theirs = core(room, room.teamOf(q));
    mine.hp = mine.maxHp / 2; theirs.hp = theirs.maxHp / 2;
    place(room, 0, theirs.x + 60, theirs.y);
    expect(act(room, 0, { t: 'mend' }).ok).toBe(false);
    place(room, 0, mine.x + RULES.buildRange - TILE_SIZE, mine.y);
    expect(act(room, 0, { t: 'mend' })).toEqual({ ok: true, n: 1 });
    expect(theirs.hp).toBe(theirs.maxHp / 2);
  });
});
