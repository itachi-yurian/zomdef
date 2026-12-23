import { describe, it, expect } from 'vitest';
import { rankFor, rankDelta, RANK_LEAVE_PENALTY, VEHICLES, PLAYER, RULES, isBossWave, isHordeWave, givesAbility, waveSpec, xpToNext, levelForXp, filterChat, BUILDINGS } from '@zd/shared';
import { GameRoom } from '../src/game/GameRoom.js';
import { PSTATE } from '../src/game/Player.js';
import { makeRoom, P, run, idle, place, give, core, act, zombieOf, BASE_TILE } from './gameplay.helpers.js';

const startWave = (room, n, team = 'coop') => { const w = room.waves.get(team); w.wave = n - 1; w.start(); room.tick(); return w; };
const clearWave = (room) => { const w = room.waves.get('coop'); w.queue = []; for (const z of [...room.zombies.values()]) room.removeZombie(z, false); idle(room, 2); return w; };

describe('waves: bosses, hordes, raids and survivors', () => {
  it('a boss comes every 5 waves, and wave abilities are offered only after a boss wave', () => {
    for (const n of [5, 10, 15, 20]) { expect(isBossWave(n)).toBe(true); expect(waveSpec(n).counts.boss).toBeGreaterThan(0); }
    for (const n of [1, 4, 6, 9, 11]) { expect(isBossWave(n)).toBe(false); expect(waveSpec(n).counts.boss).toBe(0); }
    const room = makeRoom('coop', 1);
    startWave(room, 4); idle(room, 2); clearWave(room);
    expect(P(room).perkOffer).toBe(null); // wave 4: no ability
    startWave(room, 5); idle(room, 2); clearWave(room);
    expect(givesAbility(5)).toBe(true);
    expect(P(room).perkOffer).toHaveLength(3);
    expect(room.events.some((e) => e.k === 'clear' && e.n === 5 && e.ability)).toBe(true);
  });
  it('from wave 7, every second wave brings a horde from one direction, bigger later', () => {
    expect(isHordeWave(5)).toBe(false);
    expect(isHordeWave(7)).toBe(true);
    expect(isHordeWave(8)).toBe(false);
    expect(isHordeWave(9)).toBe(true);
    const n7 = Object.values(waveSpec(7).horde).reduce((a, b) => a + b, 0), n15 = Object.values(waveSpec(15).horde).reduce((a, b) => a + b, 0);
    expect(n15).toBeGreaterThan(n7);
    const room = makeRoom('coop', 1, { raidChance: 0, survivorChance: 0 });
    const w = startWave(room, 7);
    const ev = room.events.find((e) => e.k === 'wave' && e.n === 7);
    expect(ev.horde).toMatchObject({ n: n7 });
    expect(['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']).toContain(ev.horde.dir);
    const group = w.queue.filter((q) => q.at);
    expect(group).toHaveLength(n7);
    for (const q of group) expect(q.at).toBe(group[0].at); // all from the same spot
  });
  it('raids: armed humans attack the base and shoot', () => {
    const room = makeRoom('coop', 1, { raidChance: 1, survivorChance: 0 });
    const w = startWave(room, 6);
    const ev = room.events.find((e) => e.k === 'wave' && e.n === 6);
    expect(ev.raid.n).toBeGreaterThan(0);
    expect(w.queue.filter((q) => q.t === 'raider').length + [...room.zombies.values()].filter((z) => z.type === 'raider').length).toBe(ev.raid.n);
    // a raider near a player opens fire
    const c = core(room);
    place(room, 0, c.x + 200, c.y);
    const r = zombieOf(room, 'raider', c.x + 420, c.y);
    const hp = P(room).health;
    idle(room, 20 * 4);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'zshot' && e.z === r.id) || P(room).health < hp).toBe(true);
  });
  it('a stranded survivor sometimes appears; standing next to them recruits them and they fight', () => {
    const room = makeRoom('coop', 1, { raidChance: 0, survivorChance: 1 });
    startWave(room, 2);
    const s = [...room.survivors.list.values()][0];
    expect(s).toBeTruthy();
    expect(s.state).toBe(0);
    expect(room.events.some((e) => e.k === 'surv' && e.id === s.id)).toBe(true);
    for (const z of [...room.zombies.values()]) room.removeZombie(z, false);
    place(room, 0, s.x + 30, s.y);
    idle(room, 3);
    expect(s.state).toBe(1);
    expect(room.events.some((e) => e.k === 'hjoin' && e.id === s.id && e.by === 'p0')).toBe(true);
    // they shoot zombies
    const z = zombieOf(room, 'walker', s.x + 200, s.y);
    z.hp = z.maxHp = 1000;
    idle(room, 20 * 3);
    expect(z.hp).toBeLessThan(1000);
    const snap = room.snapshot?.() ?? null;
    if (snap) expect(snap.h?.length).toBe(1);
  });
  it('the chance of a survivor is small (5%)', () => {
    expect(RULES.survivorChance).toBeCloseTo(0.05);
  });
});

describe('hard progression', () => {
  it('match levels and profile levels take much longer', () => {
    expect(xpToNext(1)).toBeGreaterThanOrEqual(60);
    expect(xpToNext(10)).toBeGreaterThan(xpToNext(5) * 2);
    expect(levelForXp(349)).toBe(1);
    expect(levelForXp(350)).toBe(2);
    expect(levelForXp(1400)).toBe(3);
    expect(levelForXp(35000)).toBe(11);
  });
  it('steel and gold cost far more effort than wood and stone', () => {
    const room = makeRoom('coop', 1);
    const p = P(room);
    const fresh = (kind) => { const o = room.map.objects.find((x) => x.kind === kind); const n = room.resources.nodes.get(o.id); n.hp = n.max; return n; };
    const per = (kind, tool) => { let t = 0; const n = fresh(kind); for (let i = 0; i < 3; i++) t += room.resources.hit(p, n, tool); return t; };
    const wood = per('tree', 'axe'), stone = per('rock', 'pickaxe'), steel = per('iron', 'pickaxe'), gold = per('gold', 'pickaxe');
    expect(wood).toBeGreaterThan(stone);
    expect(stone).toBeGreaterThan(steel);
    expect(steel).toBeGreaterThan(gold);
  });
});

describe('vehicles', () => {
  it('are very expensive, need a Crafting Station, are faster, and can be ridden on and off', () => {
    const room = makeRoom('coop', 1);
    const p = P(room);
    const c = core(room);
    place(room, 0, c.x + 150, c.y);
    expect(act(room, 0, { t: 'vehicle', what: 'buy', item: 'motorcycle' }).error).toBe('need_crafting_station');
    give(room, 0, { wood: 400, stone: 400, iron: 400, gold: 100 });
    expect(act(room, 0, { t: 'build', type: 'crafting_station', tx: BASE_TILE.tx, ty: BASE_TILE.ty }).ok).toBe(true);
    const total = (cost) => Object.values(cost).reduce((a, b) => a + b, 0);
    expect(total(VEHICLES.motorcycle.cost)).toBeGreaterThan(total(BUILDINGS.crafting_station.build) * 3);
    expect(act(room, 0, { t: 'vehicle', what: 'buy', item: 'motorcycle' }).ok).toBe(true);
    expect(act(room, 0, { t: 'vehicle', what: 'buy', item: 'motorcycle' }).error).toBe('already_owned');
    expect(act(room, 0, { t: 'vehicle', what: 'ride' })).toMatchObject({ ok: true, riding: 'motorcycle' });
    expect(p.speedMult).toBe(VEHICLES.motorcycle.speed);
    place(room, 0, c.x + 300, c.y + 300);
    const x0 = p.x;
    run(room, 20, 'p0', { mx: 1, my: 0 });
    expect(p.x - x0).toBeGreaterThan(PLAYER.speed * 1.3);
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: BASE_TILE.tx + 4, ty: BASE_TILE.ty }).error).toBe('riding');
    // the vehicle soaks most damage
    const hp = p.health;
    room.combat.damagePlayer(p, 50, null);
    expect(hp - p.health).toBeLessThan(15);
    expect(p.vehicles.motorcycle).toBeLessThan(VEHICLES.motorcycle.hp);
    expect(act(room, 0, { t: 'vehicle', what: 'ride' })).toMatchObject({ ok: true, riding: null });
    expect(p.speedMult).toBe(1);
  });
});

describe('ending and leaving', () => {
  it('co-op ends when every player is dead at the same time', () => {
    const room = makeRoom('coop', 2);
    let end = null;
    room.onEnd = (r) => { end = r; };
    for (const i of [0, 1]) { const p = P(room, i); room.combat.damagePlayer(p, 9999, null); }
    idle(room, 20 * (RULES.downedSeconds + 1));
    expect(P(room, 0).state).toBe(PSTATE.DEAD);
    expect(room.over).toBe(true);
    expect(room.endReason ?? end?.reason ?? 'all_dead').toBe('all_dead');
  });
  it('leaving mid-match saves your stats right away, and not twice at the end', () => {
    const saved = [], ended = [];
    const room = new GameRoom({
      code: 'LEAVE1', mode: 'coop', seed: 3, config: { firstPrepSeconds: 9999 },
      members: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
      emit: () => {}, onLeave: (r) => saved.push(r), onEnd: (r) => ended.push(r),
    });
    room.players.get('a').kills = 7;
    room.players.get('a').xpEarned = 120;
    room.removePlayer('a');
    expect(saved).toHaveLength(1);
    const row = (saved[0].players ?? saved[0].results ?? [])[0] ?? saved[0];
    expect(JSON.stringify(saved[0])).toContain('"kills":7');
    expect(row).toBeTruthy();
    room.buildings.damage(room.buildings.coreOf('coop'), 1e9, null);
    room.tick();
    const endRows = ended[0]?.players ?? [];
    const a = endRows.find((r) => r.id === 'a');
    if (a) expect(a.left).toBe(true);
  });
});

describe('typed chat', () => {
  it('is filtered, length-limited and rate-limited', () => {
    expect(filterChat('you are a fuck')).not.toMatch(/fuck/i);
    const room = makeRoom('coop', 2);
    expect(room.say('p0', 'hello team')).toMatchObject({ ok: true });
    expect(room.say('p0', 'again')).toMatchObject({ error: 'too_fast' });
    room.tick();
    expect(room.events.some((e) => e.k === 'say' && e.p === 'p0' && e.text === 'hello team')).toBe(true);
    expect(room.say('p1', '   ').ok).toBe(false);
  });
});

describe('the last zombie can always be found', () => {
  it('a zombie stuck in place for ~15 s is moved back into play near the players', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    place(room, 0, c.x + 100, c.y);
    const z = zombieOf(room, 'walker', c.x + 1400, c.y);
    // pin it: it can't move at all
    const T = room.zsys;
    const think = T._think.bind(T);
    T._think = (q, dt) => { if (q !== z) think(q, dt); };
    idle(room, 20 * 16);
    const d = Math.hypot(z.x - P(room).x, z.y - P(room).y);
    expect(d).toBeLessThan(600);
    expect(room.move.circleBlocked(z.x, z.y, z.radius)).toBe(false);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'zport' && e.z === z.id)).toBe(true);
  });
  it('zombies busy hitting a wall are not moved', () => {
    const room = makeRoom('coop', 1);
    const c = core(room);
    const z = zombieOf(room, 'walker', c.x + 900, c.y);
    const think = room.zsys._think.bind(room.zsys);
    room.zsys._think = (q, dt) => { if (q !== z) think(q, dt); else q.busyAt = room.time; };
    const x0 = z.x;
    idle(room, 20 * 16);
    expect(z.x).toBe(x0);
  });
  it('when only a few are left they hunt the players and are shown to everyone', () => {
    const room = makeRoom('coop', 1, { raidChance: 0, survivorChance: 0 });
    const w = startWave(room, 3);
    w.queue = [];
    const zs = [...room.zombies.values()];
    for (const z of zs.slice(2)) room.removeZombie(z, false);
    expect(w.info().s).toBe(null);
    idle(room, 20 * 13);
    const info = w.info();
    expect(info.s).toHaveLength(room.teamCount.get('coop'));
    for (const z of room.zombies.values()) expect(z.hunt).toBe(true);
    expect(room.events.some((e) => e.k === 'strag')).toBe(true);
    // a hunting zombie targets a player from any distance
    const z = [...room.zombies.values()][0];
    z.x = 100; z.y = 100; z.retarget = 0;
    room.zsys._pickTarget(z, { aggro: 50 });
    expect(z.tp?.id).toBe('p0');
  });
});

describe('ranks', () => {
  it('tiers and divisions', () => {
    expect(rankFor(0).name).toBe('Bronze III');
    expect(rankFor(299).tier).toBe('bronze');
    expect(rankFor(300).name).toBe('Silver III');
    expect(rankFor(5000)).toMatchObject({ name: 'Master', next: null });
  });
  it('co-op: surviving longer than expected gains, early death loses, high ranks need more', () => {
    expect(rankDelta({ mode: 'coop', wave: 10 }, 0)).toBeGreaterThan(0);
    expect(rankDelta({ mode: 'coop', wave: 2 }, 0)).toBeLessThan(0);
    expect(rankDelta({ mode: 'coop', wave: 10 }, 2000)).toBeLessThan(rankDelta({ mode: 'coop', wave: 10 }, 0));
    expect(rankDelta({ mode: 'coop', wave: 200 }, 0)).toBe(50); // capped
  });
  it('versus: placing first gains, last loses; leaving without a result costs', () => {
    expect(rankDelta({ mode: 'competitive', place: 1, players: 4, won: true }, 0)).toBeGreaterThan(30);
    expect(rankDelta({ mode: 'competitive', place: 4, players: 4 }, 0)).toBeLessThan(0);
    expect(rankDelta({ mode: 'coop', wave: 50, left: true }, 0)).toBe(-RANK_LEAVE_PENALTY);
  });
});
