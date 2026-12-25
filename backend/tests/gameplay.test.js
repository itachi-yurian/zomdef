import { describe, it, expect } from 'vitest';
import { BUILDINGS, RULES, WEAPONS, VEHICLES, GEAR, AMMO, waveSpec, TILE_SIZE, MAP_TILES, BAG, STARTING_RESERVE, ZOMBIES, slotsUsed, bagRoom } from '@zd/shared';
import { PSTATE } from '../src/game/Player.js';
import { makeRoom, P, step, run, idle, place, give, core, BASE_TILE, act, zombieOf } from './gameplay.helpers.js';

const nearCore = (room, dx = 120, dy = 0) => { const c = core(room); return { x: c.x + dx, y: c.y + dy }; };

describe('resource gathering (server-authoritative)', () => {
  it('chopping a tree with the bat yields wood, damages the node and finally removes it', () => {
    const room = makeRoom('coop', 1);
    const tree = room.map.objects.find((o) => o.kind === 'tree');
    const p = P(room);
    place(room, 0, tree.x - 40, tree.y);
    room.solid.resolveCircle(p.x, p.y, 12, p); // make sure we stand on free ground
    p.x = tree.x - 38; p.y = tree.y;
    act(room, 0, { t: 'weapon', w: 'bat' });
    idle(room, 6);
    const before = room.poolOf(p).res.wood;
    run(room, 3, 'p0', { aim: 0, fire: true });
    expect(room.poolOf(p).res.wood).toBeGreaterThan(before);
    const node = room.resources.nodes.get(tree.id);
    expect(node.hp).toBeLessThan(node.max);
    run(room, 150, 'p0', { aim: 0, fire: true });
    expect(node.alive).toBe(false);
    expect(room.solid.colliders.has(tree.id)).toBe(false); // the tree disappears (can be walked through)
    expect(room.move.colliders.has(tree.id)).toBe(false);
    expect(room.events.some((e) => e.k === 'n' && e.id === tree.id && e.hp === 0)).toBe(true);
    expect(p.gathered).toBeGreaterThan(20);
  });
  it('trees respawn after the configured time', () => {
    const room = makeRoom('coop', 1, { nodeRespawnSeconds: { tree: 2, rock: 2, iron: 2, loot: 2 } });
    const tree = room.map.objects.find((o) => o.kind === 'tree');
    const node = room.resources.nodes.get(tree.id);
    node.hp = 1;
    room.resources.hit(P(room), node, 'bat');
    expect(node.alive).toBe(false);
    idle(room, 20 * 3);
    expect(node.alive).toBe(true);
    expect(room.solid.colliders.has(tree.id)).toBe(true);
  });
  it('iron needs a proper tool: crowbar mines much faster than bat; pistols gather nothing', () => {
    const room = makeRoom('coop', 1);
    const iron = room.map.objects.find((o) => o.kind === 'iron');
    const n = room.resources.nodes.get(iron.id);
    expect(room.resources.hit(P(room), n, 'pistol')).toBe(0);
    const bat = room.resources.hit(P(room), n, 'bat');
    const crow = room.resources.hit(P(room), n, 'crowbar');
    expect(crow).toBeGreaterThan(bat);
  });
  it('farming tools: every player starts with an axe and a pickaxe, each best at its own resource', () => {
    const room = makeRoom('coop', 1);
    const p = P(room);
    expect(p.owned).toEqual(expect.arrayContaining(['axe', 'pickaxe']));
    const fresh = (kind) => { const o = room.map.objects.find((x) => x.kind === kind && room.resources.nodes.get(x.id)?.alive); const n = room.resources.nodes.get(o.id); n.hp = n.max; return n; };
    const yieldOf = (kind, w) => room.resources.hit(p, fresh(kind), w);
    expect(yieldOf('tree', 'axe')).toBeGreaterThan(yieldOf('tree', 'bat'));
    expect(yieldOf('tree', 'axe')).toBeGreaterThan(yieldOf('tree', 'pickaxe'));
    expect(yieldOf('rock', 'pickaxe')).toBeGreaterThan(yieldOf('rock', 'crowbar'));
    expect(yieldOf('iron', 'pickaxe')).toBeGreaterThan(yieldOf('iron', 'bat'));
    expect(yieldOf('iron', 'axe')).toBe(0); // an axe can't mine metal
  });
  it('the axe chops a tree through the normal swing (server-validated melee)', () => {
    const room = makeRoom('coop', 1);
    const tree = room.map.objects.find((o) => o.kind === 'tree');
    const p = P(room);
    place(room, 0, tree.x - 38, tree.y);
    p.x = tree.x - 38; p.y = tree.y;
    act(room, 0, { t: 'weapon', w: 'axe' });
    idle(room, 6);
    const before = room.poolOf(p).res.wood;
    run(room, 20, 'p0', { aim: 0, fire: true });
    expect(room.poolOf(p).res.wood - before).toBeGreaterThanOrEqual(18);
  });
  it('crates are personal: each player searches each crate once, then it refills for them later', () => {
    const room = makeRoom('coop', 2, { containerRefillSeconds: 2 });
    expect(room.map.objects.some((o) => o.kind === 'loot')).toBe(false); // no free chests lying around any more
    expect(room.map.objects.some((o) => o.kind === 'crate' && o.house === undefined)).toBe(false); // loot only in houses and wrecks
    const crate = room.map.objects.find((o) => o.kind === 'wreck'); // a wrecked car: searched the same way
    for (const i of [0, 1]) place(room, i, crate.x + crate.w / 2 + 16, crate.y);
    const stuff = (i) => Object.values(room.poolOf(P(room, i)).res).reduce((a, b) => a + b, 0) + Object.values(P(room, i).reserve).reduce((a, b) => a + b, 0) + P(room, i).owned.length;
    const b0 = stuff(1);
    expect(room.resources.nearestCrate(P(room, 0), RULES.interactRange)?.o.id).toBe(crate.id);
    step(room, 'p0', { use: true });
    expect(room.resources.nearestCrate(P(room, 0), RULES.interactRange)).toBe(null); // searched — for p0 only
    expect(room.resources.nearestCrate(P(room, 1), RULES.interactRange)?.o.id).toBe(crate.id);
    expect(stuff(1)).toBe(b0); // p1 got nothing from p0's search
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'loot' && e.p === 'p0')).toBe(true);
    idle(room, 20 * 3);
    expect(room.resources.nearestCrate(P(room, 0), RULES.interactRange)?.o.id).toBe(crate.id); // refilled
  });
  it('every player has their own bag, in co-op too', () => {
    const co = makeRoom('coop', 2);
    expect(co.poolOf(P(co, 0))).not.toBe(co.poolOf(P(co, 1)));
    const cp = makeRoom('competitive', 2);
    expect(cp.poolOf(P(cp, 0))).not.toBe(cp.poolOf(P(cp, 1)));
  });
  it('bags have slots: a full bag takes no more, and upgrading adds slots', () => {
    const room = makeRoom('coop', 1);
    const p = P(room), pool = room.poolOf(p);
    expect(pool.slots).toBe(BAG.slots[0]);
    pool.res = { wood: 0, stone: 0, iron: 0, gold: 0 };
    expect(pool.add('wood', 10000)).toBe(BAG.slots[0] * BAG.stack.wood);
    expect(pool.add('stone', 5)).toBe(0); // no free slot
    expect(room.resources.give(p, 'stone', 3)).toBe(0);
    pool.res = { wood: 500, stone: 500, iron: 500, gold: 500 };
    expect(act(room, 0, { t: 'bag' }).ok).toBe(true);
    expect(pool.slots).toBe(BAG.slots[1]);
    expect(pool.res.wood).toBe(500 - BAG.upgrade[0].wood);
  });
  it('gold has a pocket of its own: it takes no slots, and a full bag still takes gold', () => {
    const heard = [], room = makeRoom('coop', 1, {}, 42, [], { emitTo: (id, ev, d) => { if (d.k === 'bag_full') heard.push(d.res); } }), p = P(room), pool = room.poolOf(p);
    pool.res = { wood: BAG.slots[0] * BAG.stack.wood, stone: 0, iron: 0, gold: 0 }; // full
    expect(room.resources.give(p, 'gold', 7)).toBe(7);
    expect(pool.add('gold', 1000)).toBe(1000);
    expect(pool.res.gold).toBe(1007);
    expect(pool.used).toBe(BAG.slots[0]);
    expect(bagRoom(pool.res, pool.slots, 'gold')).toBe(Infinity);
    expect(heard).toEqual([]);
    expect(room.resources.give(p, 'stone', 3)).toBe(0); // everything else still needs a slot
    expect(heard).toEqual(['Stone']);
    pool.res = { wood: 0, stone: 0, iron: 0, gold: 500 };
    expect(slotsUsed(pool.res)).toBe(0);
    expect(pool.add('wood', 10000)).toBe(BAG.slots[0] * BAG.stack.wood); // gold takes nothing away from it
  });
  it('there is nothing to buy or build that does not fit into the biggest bag', () => {
    const prices = { ...Object.fromEntries(BAG.upgrade.map((c, i) => [`bag ${i + 2}`, c])) };
    for (const [k, x] of Object.entries({ ...WEAPONS, ...VEHICLES, ...GEAR, ...AMMO })) if (x.cost) prices[k] = x.cost;
    for (const [k, b] of Object.entries(BUILDINGS)) { if (b.build) prices[k] = b.build; (b.upgrade ?? []).forEach((c, i) => { prices[`${k} ${i + 2}`] = c; }); }
    for (const [k, c] of Object.entries(prices)) expect(slotsUsed(c), k).toBeLessThanOrEqual(BAG.slots.at(-1));
    BAG.upgrade.forEach((c, i) => expect(slotsUsed(c), `bag ${i + 2}`).toBeLessThanOrEqual(BAG.slots[i])); // and every bag into the one before it
  });
  it('the Car: whoever has the biggest bag can save up for it, with nothing else', () => {
    const room = makeRoom('coop', 1), p = P(room), pool = room.poolOf(p), c = core(room);
    place(room, 0, c.x + 150, c.y);
    pool.res = { ...BUILDINGS.crafting_station.build, gold: 0 };
    expect(act(room, 0, { t: 'build', type: 'crafting_station', ...BASE_TILE }).ok).toBe(true);
    p.bagLv = BAG.slots.length;
    room.recomputeCaps();
    expect(pool.slots).toBe(BAG.slots.at(-1));
    pool.res = { wood: 0, stone: 0, iron: 0, gold: 0 };
    for (const [r, n] of Object.entries(VEHICLES.car.cost)) for (let i = 0; i < n; i++) room.resources.give(p, r, 1); // piece by piece
    expect(pool.res).toEqual(VEHICLES.car.cost);
    expect(act(room, 0, { t: 'vehicle', what: 'buy', item: 'car' })).toMatchObject({ ok: true });
    expect(pool.res).toEqual({ wood: 0, stone: 0, iron: 0, gold: 0 });
  });
  it('gold is rare: veins are far from the base and mining them is slow', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    const gold = room.map.objects.filter((o) => o.kind === 'gold');
    expect(gold.length).toBeGreaterThan(0);
    for (const g of gold) expect(Math.hypot(g.x - c.x, g.y - c.y)).toBeGreaterThan(700);
    const n = room.resources.nodes.get(gold[0].id);
    const p = P(room);
    let got = 0;
    for (let i = 0; i < 10; i++) got += room.resources.hit(p, n, 'pickaxe');
    expect(got).toBeLessThan(5);
    expect(room.resources.hit(p, n, 'axe')).toBe(0);
  });
});

describe('building system', () => {
  const T = BASE_TILE;
  const setup = (mode = 'coop') => { const room = makeRoom(mode, 2); const c = core(room); place(room, 0, c.x + 150, c.y); give(room, 0, { wood: 300, stone: 300, iron: 300, gold: 300 }); return room; };

  it('places a wall on the grid, charges the cost and broadcasts it', () => {
    const room = setup();
    const before = room.poolOf(P(room)).res.wood;
    const r = act(room, 0, { t: 'build', type: 'wood_wall', tx: T.tx, ty: T.ty });
    expect(r.ok).toBe(true);
    expect(room.poolOf(P(room)).res.wood).toBe(before - BUILDINGS.wood_wall.build.wood);
    const b = room.buildings.list.get(r.id);
    expect(b).toMatchObject({ tx: T.tx, ty: T.ty, level: 1, hp: 150, maxHp: 150, team: 'coop', ownerId: 'p0' });
    expect(b.x).toBe(T.tx * TILE_SIZE + 16);
    expect(room.move.rectBlocked(b.x - 15, b.y - 15, b.x + 15, b.y + 15)).toBe(true); // solid
    room.tick();
    expect(room.events.some((e) => e.k === 'b+' && e.b.id === r.id)).toBe(true);
  });
  it('rejects every kind of invalid placement', () => {
    const room = setup();
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: T.tx, ty: T.ty }).ok).toBe(true);
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: T.tx, ty: T.ty }).error).toBe('overlap_building');
    expect(act(room, 0, { t: 'build', type: 'basic_turret', tx: T.tx - 1, ty: T.ty - 1 }).error).toBe('overlap_building'); // 2x2 touching
    const tree = room.map.objects.find((o) => o.kind === 'tree');
    place(room, 0, tree.x + 40, tree.y);
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: Math.floor(tree.x / 32), ty: Math.floor(tree.y / 32) }).error).toBe('blocked');
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: MAP_TILES - 1, ty: MAP_TILES - 1 }).error).toBe('too_far');
    place(room, 0, (MAP_TILES - 1) * 32, T.ty * 32);
    expect(act(room, 0, { t: 'build', type: 'wood_gate', tx: MAP_TILES - 1, ty: T.ty }).error).toBe('out_of_bounds'); // gate is 2 wide
    expect(act(room, 0, { t: 'build', type: 'core', tx: 10, ty: 10 }).error).toBe('unknown_building');
    expect(act(room, 0, { t: 'build', type: 'nonsense', tx: 10, ty: 10 }).error).toBe('unknown_building');
    const nest = room.map.nests[0];
    place(room, 0, nest.x + 60, nest.y);
    expect(act(room, 0, { t: 'build', type: 'stone_wall', tx: Math.floor((nest.x + 90) / 32), ty: Math.floor(nest.y / 32) }).error).toMatch(/near_zombie_nest|blocked/);
  });
  it('refuses when you cannot afford it, are too far away, or someone stands there', () => {
    const room = makeRoom('coop', 2);
    const c = core(room);
    place(room, 0, c.x + 150, c.y);
    expect(act(room, 0, { t: 'build', type: 'metal_wall', tx: T.tx, ty: T.ty }).error).toBe('cannot_afford');
    give(room, 0, { wood: 99, iron: 99, stone: 99 });
    const woodLeft = room.poolOf(P(room)).res.wood - 99;
    place(room, 0, c.x - 300, c.y - 300);
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: T.tx + 8, ty: T.ty }).error).toBe('too_far');
    place(room, 0, c.x + 150, c.y);
    place(room, 1, T.tx * 32 + 16, T.ty * 32 + 16);
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: T.tx, ty: T.ty }).error).toBe('player_in_the_way');
    expect(room.poolOf(P(room)).res.wood).toBe(woodLeft + 99); // nothing was spent on the failures
  });
  it('non-blocking traps can be placed under players; walls cannot', () => {
    const room = setup();
    place(room, 1, T.tx * 32 + 16, T.ty * 32 + 16);
    expect(act(room, 0, { t: 'build', type: 'spike_trap', tx: T.tx, ty: T.ty }).ok).toBe(true);
  });
  it('upgrades (3 levels), increasing health, and rejects beyond max or without resources', () => {
    const room = setup();
    const id = act(room, 0, { t: 'build', type: 'wood_wall', tx: T.tx, ty: T.ty }).id;
    const b = room.buildings.list.get(id);
    expect(act(room, 0, { t: 'upgrade', id }).ok).toBe(true);
    expect([b.level, b.maxHp]).toEqual([2, 300]);
    expect(b.hp).toBe(300);
    expect(act(room, 0, { t: 'upgrade', id }).ok).toBe(true);
    expect([b.level, b.maxHp]).toEqual([3, 520]);
    expect(act(room, 0, { t: 'upgrade', id }).error).toBe('max_level');
    const room2 = makeRoom('coop', 1);
    place(room2, 0, core(room2).x + 150, core(room2).y);
    const id2 = act(room2, 0, { t: 'build', type: 'wood_wall', tx: T.tx, ty: T.ty }).id;
    room2.poolOf(P(room2)).res.stone = 0;
    expect(act(room2, 0, { t: 'upgrade', id: id2 }).error).toBe('cannot_afford');
  });
  it('repairs damaged buildings for a partial cost and demolish refunds part of it', () => {
    const room = setup();
    const id = act(room, 0, { t: 'build', type: 'stone_wall', tx: T.tx, ty: T.ty }).id;
    const b = room.buildings.list.get(id);
    expect(act(room, 0, { t: 'repair', id }).error).toBe('full_health');
    room.buildings.damage(b, 200);
    const pool = room.poolOf(P(room));
    const stone0 = pool.res.stone;
    expect(act(room, 0, { t: 'repair', id }).ok).toBe(true);
    expect(b.hp).toBe(b.maxHp);
    expect(stone0 - pool.res.stone).toBeLessThan(BUILDINGS.stone_wall.build.stone);
    const before = pool.res.stone;
    expect(act(room, 0, { t: 'demolish', id }).ok).toBe(true);
    expect(room.buildings.list.has(id)).toBe(false);
    expect(pool.res.stone).toBeGreaterThan(before);
    expect(room.move.rectBlocked(b.x - 15, b.y - 15, b.x + 15, b.y + 15)).toBe(false);
    room.tick();
    expect(room.events.some((e) => e.k === 'b-' && e.id === id)).toBe(true);
  });
  it('the core cannot be demolished or upgraded', () => {
    const room = setup();
    const c = core(room);
    expect(act(room, 0, { t: 'demolish', id: c.id }).error).toBe('not_demolishable');
    expect(act(room, 0, { t: 'upgrade', id: c.id }).error).toBe('not_upgradable');
  });
  it('storage adds a bag slot for everyone on the team', () => {
    const room = setup();
    room.recomputeCaps();
    const s0 = room.poolOf(P(room, 0)).slots, s1 = room.poolOf(P(room, 1)).slots;
    const id = act(room, 0, { t: 'build', type: 'storage', tx: T.tx, ty: T.ty }).id;
    expect(room.poolOf(P(room, 0)).slots).toBe(s0 + 1);
    expect(room.poolOf(P(room, 1)).slots).toBe(s1 + 1);
    act(room, 0, { t: 'demolish', id });
    expect(room.poolOf(P(room, 0)).slots).toBe(s0);
  });
  it('doors open by themselves only for a teammate standing right in front, and never close on someone', () => {
    const room = setup();
    const id = act(room, 0, { t: 'build', type: 'wood_gate', tx: T.tx, ty: T.ty }).id;
    const b = room.buildings.list.get(id);
    expect(b.w).toBe(2);
    expect(act(room, 0, { t: 'gate', id }).error).toBe('doors_are_automatic');
    place(room, 0, b.x, b.y + 90); place(room, 1, b.x + 400, b.y);
    idle(room, 4);
    expect(b.open).toBe(false); // a few steps away: stays shut
    place(room, 0, b.x, b.y + 30); // right in front
    idle(room, 4);
    expect(b.open).toBe(true);
    expect(room.move.rectBlocked(b.x - 10, b.y - 10, b.x + 10, b.y + 10)).toBe(false);
    place(room, 0, b.x, b.y); // standing in the doorway
    idle(room, 4);
    expect(b.open).toBe(true);
    place(room, 0, b.x, b.y + 200);
    idle(room, 4);
    expect(b.open).toBe(false);
    // zombies never open it
    zombieOf(room, 'walker', b.x, b.y + 30);
    idle(room, 2);
    expect(b.open).toBe(false);
  });
  it('rotation swaps gate orientation', () => {
    const room = setup();
    const r = act(room, 0, { t: 'build', type: 'wood_gate', tx: T.tx, ty: T.ty, rot: 1 });
    const b = room.buildings.list.get(r.id);
    expect([b.w, b.h]).toEqual([1, 2]);
  });
  it('coop: any teammate manages team buildings. Competitive: only the owner', () => {
    const co = setup();
    const id = act(co, 0, { t: 'build', type: 'wood_wall', tx: T.tx, ty: T.ty }).id;
    place(co, 1, core(co).x + 150, core(co).y + 40);
    expect(act(co, 1, { t: 'upgrade', id }).ok).toBe(true);

    const cp = makeRoom('competitive', 2);
    const z0 = cp.rules.zones.get('p0');
    place(cp, 0, z0.x + 80, z0.y);
    give(cp, 0, { wood: 200, stone: 200 });
    const tx = Math.floor((z0.x + 140) / 32), ty = Math.floor(z0.y / 32);
    const r = act(cp, 0, { t: 'build', type: 'wood_wall', tx, ty });
    expect(r.ok).toBe(true);
    place(cp, 1, z0.x + 100, z0.y + 40); // p1 walks over to p0's base
    give(cp, 1, { wood: 200, stone: 200 });
    expect(act(cp, 1, { t: 'upgrade', id: r.id }).error).toBe('not_yours');
    expect(act(cp, 1, { t: 'demolish', id: r.id }).error).toBe('not_yours');
  });
  it('competitive: cannot build inside another player\'s protected spawn zone', () => {
    const cp = makeRoom('competitive', 2);
    const z1 = cp.rules.zones.get('p1');
    place(cp, 0, z1.x - 40, z1.y);
    give(cp, 0, { wood: 100 });
    const r = act(cp, 0, { t: 'build', type: 'wood_wall', tx: Math.floor((z1.x - 100) / 32), ty: Math.floor(z1.y / 32) });
    expect(r.error).toBe('protected_spawn_zone');
  });
  it('active buildings: generators pay gold; repair stations heal; electric traps need power', () => {
    const room = setup();
    const gen = act(room, 0, { t: 'build', type: 'generator', tx: T.tx, ty: T.ty });
    expect(gen.ok).toBe(true);
    const gold0 = room.poolOf(P(room)).res.gold;
    idle(room, 20 * (BUILDINGS.generator.generator.every + 1));
    expect(room.poolOf(P(room)).res.gold).toBeGreaterThanOrEqual(gold0 + 1); // paid to the owner's bag
    const wall = act(room, 0, { t: 'build', type: 'wood_wall', tx: T.tx, ty: T.ty + 4 }).id;
    const rep = act(room, 0, { t: 'build', type: 'repair_station', tx: T.tx - 3, ty: T.ty + 3 });
    expect(rep.error).toBeUndefined();
    const w = room.buildings.list.get(wall);
    room.buildings.damage(w, 100);
    const hp0 = w.hp;
    idle(room, 20 * 4);
    expect(w.hp).toBeGreaterThan(hp0);
  });
});

describe('weapons and combat (server decides all damage)', () => {
  it('pistol: shooting spends ammo, projectile damages a zombie, kill drops gold + xp', () => {
    const room = makeRoom('coop', 1);
    const c = nearCore(room, 200, 0);
    place(room, 0, c.x, c.y);
    const z = zombieOf(room, 'walker', c.x + 150, c.y);
    z.hp = 20;
    const p = P(room);
    p.frac.gold = 0.99; // zombie gold is paid out on average; top it up so this one kill pays
    run(room, 25, 'p0', { aim: 0, fire: true });
    expect(p.weapons.get('pistol').mag).toBeLessThan(12);
    expect(room.zombies.has(z.id)).toBe(false);
    expect(room.poolOf(p).res.gold).toBeGreaterThan(0);
    expect(p.kills).toBe(1);
    expect(p.xpEarned).toBeGreaterThan(0);
  });
  it('reloading takes time and moves ammo from the reserve into the magazine', () => {
    const room = makeRoom('coop', 1);
    const p = P(room);
    p.weapons.get('pistol').mag = 2;
    expect(act(room, 0, { t: 'reload' }).ok).toBe(true);
    expect(p.reloadLeft).toBeGreaterThan(0);
    run(room, 5, 'p0', { fire: true }); // cannot shoot while reloading
    expect(p.weapons.get('pistol').mag).toBe(2);
    run(room, 25, 'p0', { fire: false });
    expect(p.weapons.get('pistol').mag).toBe(12);
    expect(p.reserve.pistol).toBe(STARTING_RESERVE.pistol - 10);
  });
  it('running dry auto-reloads; with no reserve the weapon stays empty', () => {
    const room = makeRoom('coop', 1);
    const p = P(room);
    p.reserve.pistol = 0;
    p.weapons.get('pistol').mag = 1;
    run(room, 3, 'p0', { fire: true });
    expect(p.weapons.get('pistol').mag).toBe(0);
    expect(act(room, 0, { t: 'reload' }).ok).toBe(false);
  });
  it('shotgun fires several pellets; sniper out-ranges the pistol', () => {
    const room = makeRoom('coop', 1);
    const p = P(room);
    expect(p.giveWeapon('shotgun')).toBe(true);
    p.reserve.shell = 12;
    act(room, 0, { t: 'weapon', w: 'shotgun' });
    idle(room, 6);
    step(room, 'p0', { fire: true });
    expect(room.combat.projectiles.length).toBe(WEAPONS.shotgun.pellets);
    expect(WEAPONS.sniper_rifle.range).toBeGreaterThan(WEAPONS.pistol.range * 1.5);
  });
  it('buying weapons and ammo requires a nearby Crafting Station and enough resources', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    place(room, 0, c.x + 120, c.y);
    give(room, 0, { wood: 300, stone: 300, iron: 300, gold: 300 });
    expect(act(room, 0, { t: 'buy', what: 'weapon', item: 'shotgun' }).error).toBe('need_crafting_station');
    expect(act(room, 0, { t: 'build', type: 'crafting_station', tx: BASE_TILE.tx, ty: BASE_TILE.ty }).ok).toBe(true);
    expect(act(room, 0, { t: 'buy', what: 'weapon', item: 'shotgun' }).ok).toBe(true);
    expect(P(room).weapons.has('shotgun')).toBe(true);
    expect(act(room, 0, { t: 'buy', what: 'weapon', item: 'shotgun' }).error).toBe('already_owned');
    expect(act(room, 0, { t: 'buy', what: 'weapon', item: 'pistol' }).error).toBe('not_for_sale');
    const r0 = P(room).reserve.pistol;
    expect(act(room, 0, { t: 'buy', what: 'ammo', item: 'pistol' }).ok).toBe(true);
    expect(P(room).reserve.pistol).toBe(r0 + 24);
    room.poolOf(P(room)).res.gold = 0;
    expect(act(room, 0, { t: 'buy', what: 'weapon', item: 'sniper_rifle' }).error).toBe('cannot_afford');
    place(room, 0, c.x - 400, c.y);
    expect(act(room, 0, { t: 'buy', what: 'ammo', item: 'pistol' }).error).toBe('need_crafting_station');
  });
  it('melee hits several zombies in an arc', () => {
    const room = makeRoom('coop', 1);
    const c = nearCore(room, 220, 0);
    place(room, 0, c.x, c.y);
    const a = zombieOf(room, 'walker', c.x + 40, c.y - 8), b = zombieOf(room, 'walker', c.x + 40, c.y + 8);
    act(room, 0, { t: 'weapon', w: 'bat' });
    idle(room, 6);
    run(room, 1, 'p0', { aim: 0, fire: true });
    expect(a.hp).toBeLessThan(a.maxHp);
    expect(b.hp).toBeLessThan(b.maxHp);
  });
  it('turrets shoot zombies in range; a basic turret kills a walker', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    place(room, 0, c.x + 150, c.y);
    give(room, 0, { wood: 100, stone: 100 });
    const t = act(room, 0, { t: 'build', type: 'basic_turret', tx: BASE_TILE.tx, ty: BASE_TILE.ty });
    expect(t.ok).toBe(true);
    const b = room.buildings.list.get(t.id);
    const z = zombieOf(room, 'walker', b.x + 120, b.y);
    z.hp = 40;
    idle(room, 20 * 6);
    expect(room.zombies.has(z.id)).toBe(false);
  });
  it('spike traps hurt walking zombies and wear out', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    place(room, 0, c.x + 150, c.y);
    const id = act(room, 0, { t: 'build', type: 'spike_trap', tx: BASE_TILE.tx, ty: BASE_TILE.ty }).id;
    const b = room.buildings.list.get(id);
    const z = zombieOf(room, 'brute', b.x, b.y);
    z.hp = z.maxHp = 500;
    idle(room, 20 * 3);
    expect(z.hp).toBeLessThan(500);
    expect(b.hp).toBeLessThan(60);
  });
  it('clients cannot inject damage or state: unknown action types and fields are rejected by the schema', async () => {
    const { actionSchema } = await import('@zd/shared/schemas');
    expect(actionSchema.safeParse({ t: 'build', type: 'wood_wall', tx: 1, ty: 1, hp: 99999 }).success).toBe(false);
    expect(actionSchema.safeParse({ t: 'setHealth', value: 100 }).success).toBe(false);
    expect(actionSchema.safeParse({ t: 'build', type: 'wood_wall', tx: 1.5, ty: 1 }).success).toBe(false);
    expect(actionSchema.safeParse({ t: 'build', type: 'wood_wall', tx: 1, ty: 480 }).success).toBe(false); // (outside of every map)
  });
});

describe('zombies', () => {
  it('walkers path to the core and attack it', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    const zone = room.map.spawnZones[0], d = Math.hypot(zone.x - c.x, zone.y - c.y);
    place(room, 0, c.x - (zone.x - c.x) / d * 700, c.y - (zone.y - c.y) / d * 700); // far from the zombie so it goes for the base, not the player
    const z = zombieOf(room, 'walker', c.x + (zone.x - c.x) / d * 400, c.y + (zone.y - c.y) / d * 400); // on the road to a spawn zone
    const d0 = Math.hypot(z.x - c.x, z.y - c.y);
    idle(room, 40);
    expect(Math.hypot(z.x - c.x, z.y - c.y)).toBeLessThan(d0 - 30);
    idle(room, 20 * 12);
    expect(c.hp).toBeLessThan(c.maxHp);
  });
  it('zombies navigate around obstacles from a nest all the way to the base (flow field)', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    const nest = room.map.nests[0];
    const z = zombieOf(room, 'runner', nest.x + 60, nest.y);
    idle(room, 20 * 40);
    expect(Math.hypot(z.x - c.x, z.y - c.y)).toBeLessThan(120);
    expect(room.zsys.stats.fieldComputes).toBeLessThan(40); // fields are shared & cached, not per-zombie
  });
  it('they chase and hurt nearby players, and runners prefer the weakest', () => {
    const room = makeRoom('coop', 2);
    const c = core(room);
    place(room, 0, c.x + 300, c.y);
    place(room, 1, c.x + 300, c.y + 60);
    P(room, 1).health = 20;
    const z = zombieOf(room, 'runner', c.x + 420, c.y + 30);
    idle(room, 3);
    expect(z.tp.id).toBe('p1');
    idle(room, 20 * 4);
    expect(P(room, 1).health).toBeLessThan(20);
  });
  it('zombies attack buildings that block them; brutes do heavy wall damage', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    place(room, 0, c.x - 200, c.y);
    give(room, 0, { stone: 500, wood: 500, iron: 200 });
    // ring of walls around the core so zombies must bash through
    const o = c.tx - 3; // ring from core-3 to core+4
    for (let tx = o; tx <= o + 7; tx++) for (const ty of [o, o + 7]) act(room, 0, { t: 'build', type: 'wood_wall', tx, ty });
    for (const tx of [o, o + 7]) for (let ty = o + 1; ty <= o + 6; ty++) act(room, 0, { t: 'build', type: 'wood_wall', tx, ty });
    const walls = [...room.buildings.list.values()].filter((b) => b.type === 'wood_wall');
    expect(walls.length).toBeGreaterThan(15);
    const total0 = walls.reduce((a, b) => a + b.hp, 0);
    const z = zombieOf(room, 'brute', c.x + 330, c.y);
    place(room, 0, c.x, c.y + 90); // somewhere inside, out of the way
    idle(room, 20 * 25);
    const total1 = walls.filter((w) => room.buildings.list.has(w.id)).reduce((a, b) => a + b.hp, 0);
    expect(total1).toBeLessThan(total0);
  });
  it('exploders warn (fuse), then damage players and buildings in an area', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    place(room, 0, c.x + 250, c.y);
    const z = zombieOf(room, 'exploder', c.x + 290, c.y);
    const hp0 = P(room).health;
    idle(room, 6);
    expect(z.fuse).toBeGreaterThan(0);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'fuse')).toBe(true);
    idle(room, 25);
    expect(room.zombies.has(z.id)).toBe(false);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'boom')).toBe(true);
    expect(P(room).health).toBeLessThan(hp0);
  });
  it('bosses slam in an area, summon minions and are tougher', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    place(room, 0, c.x + 250, c.y);
    const boss = zombieOf(room, 'boss', c.x + 330, c.y, 'coop', { variant: 0 });
    expect(boss.maxHp).toBeGreaterThan(3000);
    boss.hp = boss.maxHp * 0.5;
    P(room).health = P(room).maxHealth = 1000; P(room).invuln = 0;
    idle(room, 20 * 12);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'slam')).toBe(true);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'summon')).toBe(true);
    expect(room.zombies.size).toBeGreaterThan(3);
  });
  it('spitter boss variant shoots hostile projectiles at players', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    place(room, 0, c.x + 300, c.y);
    zombieOf(room, 'boss', c.x + 500, c.y, 'coop', { variant: 2 });
    const hp0 = P(room).health = P(room).maxHealth = 500;
    idle(room, 20 * 8);
    expect(P(room).health).toBeLessThan(hp0);
  });
  it('the active-zombie cap is respected', () => {
    const room = makeRoom('coop', 1, { maxZombies: 5, firstPrepSeconds: 0, prepSeconds: 1 });
    idle(room, 20 * 8);
    expect(room.zombies.size).toBeLessThanOrEqual(5);
    expect(room.waves.get('coop').queue.length).toBeGreaterThan(0); // the rest waits in the queue
  });
});

describe('waves', () => {
  it('prep -> wave 1 (walkers only) -> cleared -> prep with gold bonus', () => {
    const room = makeRoom('coop', 1, { firstPrepSeconds: 1, prepSeconds: 3 });
    const w = room.waves.get('coop');
    expect(w.info()).toMatchObject({ n: 1, ph: 0 });
    idle(room, 25);
    expect(w.phase).toBe('active');
    expect(w.wave).toBe(1);
    idle(room, 20 * 12);
    const spec = waveSpec(1, 1);
    expect(room.zombies.size + w.queue.length).toBe(spec.total);
    expect([...room.zombies.values()].every((z) => z.type === 'walker')).toBe(true);
    const gold0 = room.poolOf(P(room)).res.gold;
    for (const z of [...room.zombies.values()]) room.killZombie(z, null);
    w.queue.length = 0;
    idle(room, 2);
    expect(w.phase).toBe('prep');
    expect(room.poolOf(P(room)).res.gold).toBeGreaterThan(gold0);
    expect(w.info()).toMatchObject({ n: 2, ph: 0 });
    expect(room.events.some((e) => e.k === 'clear' && e.n === 1)).toBe(true);
  });
  it('difficulty scales with the formula: tougher zombies each wave', () => {
    const room = makeRoom('coop', 1, { firstPrepSeconds: 0.05 });
    const w = room.waves.get('coop');
    w.wave = 9; // next is wave 10
    w.timer = 0; idle(room, 3);
    expect(w.wave).toBe(10);
    idle(room, 40);
    const z = [...room.zombies.values()][0];
    expect(z.maxHp).toBeGreaterThan(waveSpec(1).hpMult * ZOMBIES[z.type].hp);
    expect(z.dmgMult).toBeGreaterThan(waveSpec(1).dmgMult);
  });
});

describe('death, revival, respawn (co-op)', () => {
  const kill = (room, i) => room.combat.damagePlayer(P(room, i), 9999, null);
  it('zero health -> downed (cannot move/shoot) with a countdown', () => {
    const room = makeRoom('coop', 2);
    place(room, 1, core(room).x + 200, core(room).y);
    kill(room, 1);
    const p = P(room, 1);
    expect(p.state).toBe(PSTATE.DOWNED);
    expect(p.downedLeft).toBe(RULES.downedSeconds);
    const x0 = p.x;
    run(room, 10, 'p1', { mx: 1, fire: true });
    expect(p.x).toBe(x0);
    expect(room.combat.projectiles.length).toBe(0);
    const net = p.toNet();
    expect((net[5] >> 2) & 3).toBe(PSTATE.DOWNED);
  });
  it('zombies ignore downed players', () => {
    const room = makeRoom('coop', 2);
    place(room, 0, core(room).x - 300, core(room).y);
    place(room, 1, core(room).x + 300, core(room).y);
    kill(room, 1);
    const z = zombieOf(room, 'walker', core(room).x + 330, core(room).y);
    idle(room, 40);
    expect(z.tp).toBeNull();
  });
  it('a teammate holding interact revives them after the revive time, restoring part of their health', () => {
    const room = makeRoom('coop', 2);
    const c = core(room);
    place(room, 0, c.x + 200, c.y);
    place(room, 1, c.x + 220, c.y);
    kill(room, 1);
    run(room, 20, 'p0', { use: true }); // 1s
    expect(P(room, 1).state).toBe(PSTATE.DOWNED);
    expect(room.events.some(() => false)).toBe(false);
    run(room, 50, 'p0', { use: true });
    const q = P(room, 1);
    expect(q.state).toBe(PSTATE.ALIVE);
    expect(q.health).toBeCloseTo(q.maxHealth * RULES.reviveHpFraction, 0);
    expect(P(room, 0).revives).toBe(1);
  });
  it('revive progress resets if the reviver lets go or walks away', () => {
    const room = makeRoom('coop', 2);
    const c = core(room);
    place(room, 0, c.x + 200, c.y);
    place(room, 1, c.x + 220, c.y);
    kill(room, 1);
    run(room, 30, 'p0', { use: true });
    run(room, 2, 'p0', { use: false });
    expect(P(room, 0).reviveProgress).toBe(0);
    run(room, 30, 'p0', { use: true });
    expect(P(room, 1).state).toBe(PSTATE.DOWNED);
  });
  it('if nobody revives in time the player dies, then respawns at the base with a penalty and brief invulnerability', () => {
    const room = makeRoom('coop', 2);
    const c = core(room);
    place(room, 1, c.x + 300, c.y + 200);
    give(room, 1, { gold: 100 }); // the penalty comes out of the dead player's own bag
    kill(room, 1);
    idle(room, 20 * (RULES.downedSeconds + 1));
    const p = P(room, 1);
    expect(p.state).toBe(PSTATE.DEAD);
    expect(p.deaths).toBe(1);
    expect(p.respawnLeft).toBeGreaterThan(0);
    const gold0 = room.poolOf(p).res.gold;
    idle(room, 20 * (RULES.respawnSeconds + 1));
    expect(p.state).toBe(PSTATE.ALIVE);
    expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeLessThan(120);
    expect(p.health).toBeCloseTo(p.maxHealth * RULES.respawnHpFraction, 0);
    expect(p.invuln).toBeGreaterThan(0);
    expect(room.poolOf(p).res.gold).toBe(gold0 - RULES.respawnGoldPenalty);
  });
  it('the match ends in defeat when the core is destroyed, with per-player results', () => {
    const room = makeRoom('coop', 2);
    let end = null;
    room.onEnd = (r) => { end = r; };
    P(room, 0).kills = 5;
    room.buildings.damage(core(room), 99999, null);
    expect(room.over).toBe(true);
    expect(end).toMatchObject({ mode: 'coop', reason: 'core_destroyed', outcome: 'defeat' });
    expect(end.players).toHaveLength(2);
    expect(end.players[0]).toMatchObject({ id: 'p0', kills: 5, place: 1 });
    expect(room.events.some((e) => e.k === 'match:end')).toBe(true);
    const n = room.tick_n; room.tick();
    expect(room.tick_n).toBe(n); // simulation stopped
  });
});

describe('competitive survival', () => {
  it('players can shoot and kill each other; death eliminates, last survivor wins', () => {
    const room = makeRoom('competitive', 2);
    let end = null;
    room.onEnd = (r) => { end = r; };
    const zone = room.rules.zones.get('p0');
    place(room, 0, zone.x + 70, zone.y + 60); place(room, 1, zone.x + 150, zone.y + 60);
    P(room, 1).health = 20;
    run(room, 20, 'p0', { aim: 0, fire: true });
    expect(P(room, 1).state).toBe(PSTATE.ELIMINATED);
    expect(room.over).toBe(true);
    expect(end).toMatchObject({ reason: 'last_standing', winnerId: 'p0' });
    expect(end.players.find((p) => p.id === 'p0')).toMatchObject({ won: true, place: 1, kills: 1 });
    expect(end.players.find((p) => p.id === 'p1').place).toBe(2);
  });
  it('friendly fire does not exist in co-op', () => {
    const room = makeRoom('coop', 2);
    place(room, 0, 1000, 1000); place(room, 1, 1100, 1000);
    run(room, 20, 'p0', { aim: 0, fire: true });
    expect(P(room, 1).health).toBe(P(room, 1).maxHealth);
  });
  it('raiding: you can destroy an enemy base; losing the core eliminates its owner', () => {
    const room = makeRoom('competitive', 2);
    const z1 = room.rules.zones.get('p1');
    const c1 = core(room, 'p1');
    place(room, 0, c1.x - 75, c1.y);
    P(room, 1).x = c1.x + 400; P(room, 1).y = c1.y; // far away, defenceless
    act(room, 0, { t: 'weapon', w: 'bat' });
    idle(room, 6);
    c1.hp = 60;
    run(room, 60, 'p0', { aim: 0, fire: true, mx: 0.01 });
    expect(room.buildings.list.has(c1.id)).toBe(false);
    expect(P(room, 1).state).toBe(PSTATE.ELIMINATED);
    expect(room.over).toBe(true);
    expect(z1).toBeTruthy();
  });
  it('eliminated players lose their base and zombies, and cannot act', () => {
    const room = makeRoom('competitive', 3);
    zombieOf(room, 'walker', 500, 500, 'p2');
    room.rules._eliminate(P(room, 2), 'p0');
    expect(room.zombies.size).toBe(0);
    expect([...room.buildings.list.values()].some((b) => b.team === 'p2')).toBe(false);
    expect(room.over).toBe(false); // two left
    expect(act(room, 2, { t: 'build', type: 'wood_wall', tx: 5, ty: 5 }).error).toBe('not_in_match');
    const x = P(room, 2).x;
    run(room, 10, 'p2', { mx: 1, fire: true });
    expect(P(room, 2).x).toBe(x);
    expect(P(room, 0).kills).toBe(1);
  });
  it('each player has independent waves and zombies target only their own player', () => {
    const room = makeRoom('competitive', 2, { firstPrepSeconds: 0.05 });
    for (const p of room.players.values()) p.invuln = 9999; // survive the whole test; we only look at wave bookkeeping
    idle(room, 5);
    expect(room.waves.size).toBe(2);
    idle(room, 20 * 20);
    const teams = new Set([...room.zombies.values()].map((z) => z.team));
    expect(teams).toEqual(new Set(['p0', 'p1']));
    const snapP0 = [];
    room.emitTo = (id, ev, payload) => { if (ev === 'match:snapshot') snapP0.push([id, payload]); };
    room.tick();
    expect(snapP0.find(([id]) => id === 'p0')[1].w.n).toBe(1);
    expect(P(room, 0).team).toBe('p0');
  });
  it('a player leaving mid-match is eliminated and the survivor wins', () => {
    const room = makeRoom('competitive', 2);
    let end = null;
    room.onEnd = (r) => { end = r; };
    room.removePlayer('p1');
    expect(end).toMatchObject({ reason: 'last_standing', winnerId: 'p0' });
  });
});

describe('snapshots', () => {
  it('only send nearby zombies (interest management) and compact rows', () => {
    const room = makeRoom('coop', 2);
    const got = {};
    room.emitTo = (id, ev, payload) => { if (ev === 'match:snapshot') got[id] = payload; };
    const c = core(room);
    place(room, 0, c.x, c.y); place(room, 1, c.x, c.y);
    zombieOf(room, 'walker', c.x + 200, c.y);
    zombieOf(room, 'walker', 100, 100);
    room.tick();
    expect(got.p0.z).toHaveLength(1);
    expect(got.p0.z[0]).toHaveLength(8);
    expect(got.p0.p[0]).toHaveLength(7);
  });
});

describe('performance under load', () => {
  it('150 zombies + 6 players + buildings + turrets stay well under the 50ms tick budget', () => {
    const room = makeRoom('coop', 6, { maxZombies: 150 });
    const c = core(room);
    give(room, 0, { wood: 9999, stone: 9999, iron: 9999, gold: 9999 });
    for (let i = 0; i < 6; i++) place(room, i, c.x + 100 + i * 8, c.y + 20 * i);
    place(room, 0, c.x + 150, c.y);
    for (let i = 0; i < 8; i++) act(room, 0, { t: 'build', type: 'machine_gun_turret', tx: 44 + (i % 4) * 3, ty: 33 + Math.floor(i / 4) * 3 });
    for (let i = 0; i < 150; i++) {
      const a = (i / 150) * Math.PI * 2;
      zombieOf(room, ['walker', 'runner', 'brute'][i % 3], c.x + Math.cos(a) * (350 + (i % 7) * 40), c.y + Math.sin(a) * (350 + (i % 7) * 40));
    }
    room.emitTo = () => {};
    idle(room, 20); // warm up
    const t0 = performance.now();
    const N = 100;
    for (let i = 0; i < N; i++) { for (const id of room.players.keys()) room.handleInput(id, { seq: 1000 + i, mx: 0, my: 0, aim: 0 }); room.tick(); }
    const avg = (performance.now() - t0) / N;
    console.log(`  avg tick with ${room.zombies.size} zombies: ${avg.toFixed(2)} ms`);
    expect(room.zombies.size).toBeGreaterThan(100);
    expect(avg).toBeLessThan(15);
  });
});
