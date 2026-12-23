import { describe, it, expect } from 'vitest';
import { generateMap, VEHICLES, BOMB, MAP_TILES, TILE_SIZE, SOLID_KINDS, RULES, skippedAbilities } from '@zd/shared';
import { PSTATE } from '../src/game/Player.js';
import { makeRoom, P, run, idle, place, give, act, zombieOf, step } from './gameplay.helpers.js';

/** A clear spot far from everything (the server pushes players out of walls anyway). */
const openSpot = (room, near) => {
  for (let r = 0; r < 600; r += 24)
    for (let a = 0; a < 6.28; a += 0.5) {
      const x = near.x + Math.cos(a) * r, y = near.y + Math.sin(a) * r;
      if (!room.move.circleBlocked(x, y, 40)) return { x, y };
    }
  throw new Error('no open spot');
};

describe('map: wrecks, crates only indoors, arena', () => {
  it('the world has car wrecks to search and no crates outside houses', () => {
    const map = generateMap(42, 'coop');
    const wrecks = map.objects.filter((o) => o.kind === 'wreck');
    expect(wrecks.length).toBeGreaterThanOrEqual(12);
    expect(wrecks.every((w) => w.w && w.h && [0, 1, 2].includes(w.variant))).toBe(true);
    expect(map.objects.filter((o) => o.kind === 'crate').every((c) => c.house !== undefined)).toBe(true);
    expect(MAP_TILES * TILE_SIZE).toBe(4800);
    expect(SOLID_KINDS.has('wreck')).toBe(true);
  });

  it('searching a wreck gives car parts and refills later', () => {
    const room = makeRoom('coop', 1);
    const w = room.map.objects.find((o) => o.kind === 'wreck');
    const p = P(room);
    place(room, 0, w.x, w.y - w.h / 2 - 16);
    const before = room.poolOf(p).res.iron;
    const c = room.resources.nearestCrate(p, RULES.interactRange);
    expect(c?.o.id).toBe(w.id);
    room.resources.search(p, c);
    expect(room.poolOf(p).res.iron).toBeGreaterThan(before);
    expect(room.resources.nearestCrate(p, RULES.interactRange)).toBeFalsy(); // already searched
  });

  it('bomb mode builds a fenced arena with two sites and two team spawns', () => {
    const map = generateMap(7, 'bomb');
    expect(map.arena).toBeTruthy();
    expect(map.sites.map((s) => s.name)).toEqual(['A', 'B']);
    expect(map.spawnZones.map((z) => z.side)).toEqual(['t', 'ct']);
    expect(map.objects.some((o) => o.kind === 'fence')).toBe(true);
    expect(map.objects.some((o) => o.kind === 'crate')).toBe(false);
    for (const z of map.spawnZones) expect(z.x > map.arena.x0 && z.x < map.arena.x1).toBe(true);
  });
});

describe('vehicle seats', () => {
  const driving = (room, item) => {
    const d = P(room, 0);
    d.vehicles[item] = VEHICLES[item].hp;
    const spot = openSpot(room, { x: d.x, y: d.y });
    place(room, 0, spot.x, spot.y);
    expect(act(room, 0, { t: 'vehicle', what: 'ride', item })).toMatchObject({ ok: true, riding: item });
    return d;
  };

  it('a car takes the driver and 3 passengers; the 5th is refused', () => {
    const room = makeRoom('coop', 5);
    const d = driving(room, 'car');
    for (let i = 1; i <= 3; i++) {
      place(room, i, d.x + 30, d.y);
      expect(act(room, i, { t: 'vehicle', what: 'ride' })).toMatchObject({ ok: true, seat: 'p0' });
    }
    expect(d.passengers).toHaveLength(3);
    place(room, 4, d.x + 30, d.y);
    expect(act(room, 4, { t: 'vehicle', what: 'ride' }).ok).toBe(false); // no seat and no vehicle of their own
    expect(P(room, 4).seatOf).toBe(null);
  });

  it('a motorcycle takes one passenger', () => {
    const room = makeRoom('coop', 3);
    const d = driving(room, 'motorcycle');
    place(room, 1, d.x + 30, d.y);
    expect(act(room, 1, { t: 'vehicle', what: 'ride' }).ok).toBe(true);
    place(room, 2, d.x + 30, d.y);
    expect(act(room, 2, { t: 'vehicle', what: 'ride' }).ok).toBe(false);
  });

  it('passengers move with the driver, can shoot, and get off when the driver does', () => {
    const room = makeRoom('coop', 2);
    const d = driving(room, 'car');
    const q = P(room, 1);
    place(room, 1, d.x + 30, d.y);
    act(room, 1, { t: 'vehicle', what: 'ride' });
    const x0 = d.x;
    for (let i = 0; i < 20; i++) { room.handleInput('p1', { seq: 1000 + i, mx: 0, my: 1, aim: 0, fire: true }); step(room, 'p0', { mx: 1, my: 0, aim: 0 }); }
    expect(d.x).toBeGreaterThan(x0 + 40);
    expect(Math.hypot(q.x - d.x, q.y - d.y)).toBeLessThan(40); // still in the car
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'shot' && e.p === 'p1' && e.x > x0 + 100)).toBe(true); // from where the car is, not where they got on
    expect(act(room, 0, { t: 'vehicle', what: 'ride' })).toMatchObject({ ok: true, riding: null });
    expect(q.seatOf).toBe(null);
    expect(d.passengers).toHaveLength(0);
  });

  it('a passenger can hop off by themselves', () => {
    const room = makeRoom('coop', 2);
    const d = driving(room, 'car');
    place(room, 1, d.x + 30, d.y);
    act(room, 1, { t: 'vehicle', what: 'ride' });
    expect(act(room, 1, { t: 'vehicle', what: 'ride' })).toMatchObject({ ok: true });
    expect(P(room, 1).seatOf).toBe(null);
    expect(d.riding).toBe('car');
  });
});

describe('infection, antidote and turning', () => {
  it('zombie hits can infect; an antidote cures it', () => {
    const room = makeRoom('coop', 2, { infectChance: 1 });
    const p = P(room);
    expect(room.maybeInfect(p)).toBe(true);
    expect(p.infected).toBe(RULES.infectSeconds);
    expect(act(room, 0, { t: 'cure' }).error).toBe('no_antidote');
    p.gear.antidote = 1;
    expect(act(room, 0, { t: 'cure' }).ok).toBe(true);
    expect(p.infected).toBe(0);
    expect(p.gear.antidote).toBe(0);
    expect(act(room, 0, { t: 'cure' }).error).toBe('not_infected');
  });

  it('no infection when playing alone, or in bomb mode', () => {
    const solo = makeRoom('coop', 1, { infectChance: 1 });
    expect(solo.maybeInfect(P(solo))).toBe(false);
    const bomb = makeRoom('bomb', 2, { infectChance: 1 });
    expect(bomb.maybeInfect(P(bomb))).toBe(false);
  });

  it('antidotes are crafted at a Crafting Station', () => {
    const room = makeRoom('coop', 1);
    room.craftingNear = () => true;
    give(room, 0, { iron: 30, gold: 10 });
    expect(act(room, 0, { t: 'buy', what: 'gear', item: 'antidote' }).ok).toBe(true);
    expect(P(room).gear.antidote).toBe(1);
  });

  it('an untreated bite turns you; you hunt friends, zombies ignore you, and dying makes you human again', () => {
    const room = makeRoom('coop', 2, { infectChance: 1, infectSeconds: 1 });
    const p = P(room, 0), friend = P(room, 1);
    room.maybeInfect(p);
    idle(room, 25);
    expect(p.zombie).toBe(true);
    expect(p.cur).toBe('claws');
    expect(room.events.some((e) => e.k === 'turned' && e.id === 'p0')).toBe(true);
    expect(room.hostile(p, friend)).toBe(true);
    // AI zombies don't chase a turned player
    const z = zombieOf(room, 'walker', p.x + 60, p.y);
    expect(room.zsys.preys(z, p)).toBe(false);
    expect(room.zsys.preys(z, friend)).toBe(true);
    // zombie players can't build or loot
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: 10, ty: 10, rot: 0 }).ok).toBe(false);
    // a friend shoots them down: they come back as a human
    p.invuln = 0;
    room.combat.damagePlayer(p, 9999, 'p1');
    idle(room, 1);
    expect(p.zombie).toBe(false);
    expect(p.state).toBe(PSTATE.DEAD);
    expect(room.events.some((e) => e.k === 'cured' && e.id === 'p0' && e.by === 'p1')).toBe(true);
  });

  it('the zombie time runs out', () => {
    const room = makeRoom('coop', 2, { infectChance: 1, infectSeconds: 0.05, zombieSeconds: 0.5 });
    const p = P(room);
    room.maybeInfect(p);
    idle(room, 4);
    expect(p.zombie).toBe(true);
    idle(room, 20);
    expect(p.zombie).toBe(false);
  });
});

describe('home defense', () => {
  it('every player gets their own crystal and a starter house', () => {
    const room = makeRoom('homes', 2);
    const a = P(room, 0), b = P(room, 1);
    expect(a.team).not.toBe(b.team);
    const ca = room.buildings.coreOf(a.team), cb = room.buildings.coreOf(b.team);
    expect(ca && cb).toBeTruthy();
    expect(ca).not.toBe(cb);
    const walls = [...room.buildings.list.values()].filter((x) => x.team === a.team && (x.type === 'wood_wall' || x.type === 'wood_gate'));
    expect(walls.length).toBeGreaterThan(8);
    expect(walls.some((x) => x.type === 'wood_gate')).toBe(true);
    expect(room.hostile(a, b)).toBe(false); // PvE: no friendly fire
  });
});

describe('zombie brawl', () => {
  it('players are hostile to each other and kills score points', () => {
    const room = makeRoom('brawl', 2);
    const a = P(room, 0), b = P(room, 1);
    expect(room.hostile(a, b)).toBe(true);
    b.invuln = 0;
    room.combat.damagePlayer(b, 9999, 'p0');
    expect(a.score).toBeGreaterThanOrEqual(10);
    expect(b.state).toBe(PSTATE.DEAD);
    idle(room, 20 * 6);
    expect(b.state).toBe(PSTATE.ALIVE); // back in the fight
  });

  it('zombies hunt every player and killing them scores', () => {
    const room = makeRoom('brawl', 2);
    const a = P(room, 0);
    const z = zombieOf(room, 'walker', a.x + 50, a.y, '*');
    expect(room.zsys.preys(z, a)).toBe(true);
    expect(room.zsys.preys(z, P(room, 1))).toBe(true);
    const before = a.score;
    room.killZombie(z, a);
    expect(a.score).toBeGreaterThan(before);
  });
});

describe('bomb defusal', () => {
  const bombRoom = () => {
    const room = makeRoom('bomb', 2);
    return { room, t: P(room, 0), ct: P(room, 1), rules: room.rules };
  };

  it('two teams, no zombies, no building; money buys guns in your spawn', () => {
    const { room, t, ct } = bombRoom();
    expect(t.team).toBe('t');
    expect(ct.team).toBe('ct');
    expect(t.bomb).toBe(true);
    expect(room.zombies.size).toBe(0);
    expect(t.money).toBe(BOMB.startMoney);
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: 10, ty: 10, rot: 0 }).ok).toBe(false);
    expect(act(room, 0, { t: 'buy', what: 'weapon', item: 'smg' }).error).toBe('cannot_afford'); // $800 to start
    expect(act(room, 0, { t: 'buy', what: 'weapon', item: 'grenade' }).ok).toBe(true);
    expect(act(room, 0, { t: 'buy', what: 'gear', item: 'armor' }).error).toBe('cannot_afford');
    expect(t.money).toBe(BOMB.startMoney - BOMB.prices.grenade);
    t.money = 5000;
    expect(act(room, 0, { t: 'buy', what: 'gear', item: 'armor' }).ok).toBe(true);
    expect(t.armor).toBe(true);
    place(room, 0, room.map.sites[0].x, room.map.sites[0].y); // away from your spawn: shop closed
    expect(act(room, 0, { t: 'buy', what: 'weapon', item: 'smg' }).error).toBe('shop_closed');
  });

  it('planting at a site and letting it blow wins the round for the attackers', () => {
    const { room, t, rules } = bombRoom();
    const site = room.map.sites[0];
    place(room, 0, site.x, site.y);
    run(room, Math.ceil(BOMB.plantSeconds * 20) + 4, 'p0', { use: true });
    expect(rules.bomb.state).toBe('planted');
    expect(t.bomb).toBe(false);
    idle(room, Math.ceil(BOMB.bombSeconds * 20) + 4);
    expect(rules.score.t).toBe(1);
  });

  it('a blast that catches a whole team still counts as one round', () => {
    for (const near of [[1], [0], [0, 1]]) { // the last defender, the last attacker, everyone
      const { room, rules } = bombRoom();
      const site = room.map.sites[0];
      place(room, 0, site.x, site.y);
      run(room, Math.ceil(BOMB.plantSeconds * 20) + 4, 'p0', { use: true });
      expect(rules.bomb.state).toBe('planted');
      const far = room.map.sites[1];
      for (const i of [0, 1]) { if (near.includes(i)) place(room, i, rules.bomb.x + 20, rules.bomb.y); else place(room, i, far.x, far.y); P(room, i).invuln = 0; }
      idle(room, Math.ceil(BOMB.bombSeconds * 20) + 4);
      for (const i of near) expect(P(room, i).alive).toBe(false);
      expect(rules.score).toEqual({ t: 1, ct: 0 });
    }
  });

  it('a defender can defuse the planted bomb', () => {
    const { room, rules } = bombRoom();
    const site = room.map.sites[1];
    place(room, 0, site.x, site.y);
    run(room, Math.ceil(BOMB.plantSeconds * 20) + 4, 'p0', { use: true });
    expect(rules.bomb.state).toBe('planted');
    place(room, 1, rules.bomb.x + 20, rules.bomb.y);
    run(room, Math.ceil(BOMB.defuseSeconds * 20) + 4, 'p1', { use: true });
    expect(rules.score.ct).toBe(1);
  });

  it('killing the whole other team wins the round, and the next round starts', () => {
    const { room, ct, rules } = bombRoom();
    ct.invuln = 0;
    room.combat.damagePlayer(ct, 9999, 'p0');
    expect(rules.score.t).toBe(1);
    expect(P(room, 0).money).toBeGreaterThan(BOMB.startMoney);
    idle(room, Math.ceil(BOMB.postSeconds * 20) + 4);
    expect(rules.round).toBe(2);
    expect(ct.state).toBe(PSTATE.ALIVE);
  });
});

describe('stages: start from a wave you have cleared', () => {
  it('a match can start at a later wave, with a bigger bag and materials', async () => {
    const { stageKit, slotsUsed, bagSlots } = await import('@zd/shared');
    const room = makeRoom('coop', 1, { firstPrepSeconds: 0.05 }, 42);
    const late = new (room.constructor)({ code: 'STG', mode: 'coop', seed: 42, stage: 8, members: [{ id: 'p0', name: 'A' }], emit: () => {}, config: { latePrepSeconds: 0.05 } });
    const kit = stageKit(8);
    expect(kit.bagLv).toBeGreaterThan(1);
    expect(slotsUsed(kit.res)).toBeLessThanOrEqual(bagSlots(kit.bagLv));
    expect(late.poolOf(late.players.get('p0')).res.wood).toBe(kit.res.wood);
    late.tick(); late.tick();
    expect(late.waves.get('coop').wave).toBe(8); // the first wave played is wave 8
  });

  it('a late start gives three minutes to build and the abilities of the bosses you skipped', () => {
    const at = (stage, n = 1, opts = {}) => makeRoom('coop', n, { firstPrepSeconds: RULES.firstPrepSeconds, latePrepSeconds: RULES.latePrepSeconds }, 42, [], { stage, ...opts });
    expect([1, 5, 6, 10, 11, 16, 21].map(skippedAbilities)).toEqual([0, 0, 1, 1, 2, 3, 4]);
    expect(at(1).waves.get('coop').timer).toBe(60);
    expect(P(at(1)).perkOffer).toBe(null);
    const r = at(16, 2);
    expect(r.waves.get('coop').timer).toBe(180);
    for (const p of r.players.values()) {
      expect([p.perkPending, p.perkOffer.length]).toEqual([3, 3]);
      for (let i = 0; i < 3; i++) expect(act(r, Number(p.id[1]), { t: 'perk', id: p.perkOffer[0] }).ok).toBe(true);
      expect(Object.values(p.perks).reduce((a, n) => a + n, 0)).toBe(3);
      expect(p.perkOffer).toBe(null);
    }
    // everybody ready: no need to wait for three minutes
    act(r, 0, { t: 'start', on: true }); act(r, 1, { t: 'start', on: true });
    r.tick();
    expect(r.waves.get('coop').timer).toBeLessThanOrEqual(RULES.earlySeconds);
    for (const id of ['p0', 'p1']) expect(at(9, 2, { ranked: true }).players.get(id).perkPending).toBe(1); // the same for everybody
  });

  it('brawl and bomb ignore stages', () => {
    const b = new (makeRoom('coop', 1).constructor)({ code: 'STG', mode: 'bomb', seed: 3, stage: 9, members: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], emit: () => {} });
    expect(b.stage).toBe(1);
  });

  it('clearing a wave is what counts', () => {
    const room = makeRoom('coop', 1, { firstPrepSeconds: 0.05 });
    expect(room.cleared).toBe(0);
    const w = room.waves.get('coop');
    w.start(); w.queue.length = 0;
    room.removeTeamZombies('coop');
    w.end();
    expect(room.cleared).toBe(1);
  });

  it('ranked points follow the wave cleared, wherever you started', async () => {
    const { rankDelta } = await import('@zd/shared');
    const from1 = rankDelta({ mode: 'coop', wave: 9, cleared: 8, stage: 1 }, 0);
    const from6 = rankDelta({ mode: 'coop', wave: 9, cleared: 8, stage: 6 }, 0);
    expect(from6).toBe(from1);
    expect(rankDelta({ mode: 'coop', wave: 12, cleared: 12 }, 0)).toBeGreaterThan(rankDelta({ mode: 'coop', wave: 5, cleared: 5 }, 0));
    expect(rankDelta({ mode: 'coop', wave: 10, cleared: 0, stage: 10 }, 0)).toBeLessThan(rankDelta({ mode: 'coop', wave: 11, cleared: 10, stage: 10 }, 0));
  });
});
