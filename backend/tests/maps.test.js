import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { CHILL, BURN, PONDS, ZOMBIES, THEMES, TILE_SIZE, WORLDS_VERSION, generateMap, mapChecksum, xpForLevel, mapHardness, zombieXp, waveSpec } from '@zd/shared';
import { makeRoom, P, idle, place, give, act, zombieOf, core, step } from './gameplay.helpers.js';
import { startServer, TestClient } from './helpers.js';

const CHILLED = 4096, ON_FIRE = 65536;
const you = (room, i = 0) => P(room, i).toYou(room.poolOf(P(room, i)), 0);
/** A zombie next to the player that goes for them. */
const biter = (room, type, dx) => { const p = P(room), z = zombieOf(room, type, p.x + dx, p.y); z.tp = p; z.retarget = 99; return z; };

describe('the special zombies', () => {
  it('a Frostbiter chills whoever it bites: slower for a moment, seen by everybody, gone again', () => {
    const room = makeRoom('coop', 1), p = P(room);
    biter(room, 'freezer', 24);
    for (let i = 0; i < 60 && !p.chill; i++) room.tick();
    expect(p.chill).toBeGreaterThan(0);
    expect(p.speedMult).toBeCloseTo(CHILL.mult);
    expect(p.toNet().find((v) => typeof v === 'number' && (v & CHILLED))).toBeTruthy();
    expect(you(room).cold).toBe(true);
    room.tick();
    expect(room.events.filter((e) => e.k === 'fx' && e.f === 'chilled')).toHaveLength(1);
    for (const z of [...room.zombies.values()]) room.zombies.delete(z.id);
    idle(room, Math.ceil(CHILL.seconds * 20) + 2);
    expect(p.chill).toBe(0);
    expect(p.speedMult).toBe(1);
    expect(you(room).cold).toBeUndefined();
  });

  it('a Frostbiter bursts into cold when it dies; whoever dashes or stands back is spared', () => {
    const room = makeRoom('coop', 3), z = zombieOf(room, 'freezer', 2700, 2400), R = ZOMBIES.freezer.chill.radius;
    place(room, 0, 2700 + R - 10, 2400); place(room, 1, 2700 + R + 40, 2400); place(room, 2, 2700, 2400 + R - 20);
    P(room, 2).invuln = 0.3; // in the middle of a dash
    room.combat.damageZombie(z, 9999, 'p1', 0);
    expect([0, 1, 2].map((i) => P(room, i).chill > 0)).toEqual([true, false, false]);
    room.tick();
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'frostburst' && e.r === R)).toBe(true);
  });

  it('a Hazmat leaves a cloud of gas that hurts whoever stays in it, for a while', () => {
    const room = makeRoom('coop', 2), G = ZOMBIES.toxic.gas, z = zombieOf(room, 'toxic', 2700, 2400);
    place(room, 0, 2700, 2430); place(room, 1, 2700 + G.radius + 60, 2400);
    room.combat.damageZombie(z, 9999, 'p1', 0);
    const [a, b] = [P(room, 0).health, P(room, 1).health];
    idle(room, 20);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'gas' && e.r === G.radius && e.t === G.seconds)).toBe(true);
    expect(P(room, 0).health).toBeLessThan(a);
    expect(P(room, 1).health).toBe(b);
    idle(room, G.seconds * 20);
    expect(room.zsys.clouds).toHaveLength(0);
    const later = P(room, 0).health; idle(room, 30);
    expect(P(room, 0).health).toBeGreaterThanOrEqual(later);
  });

  it('a Burrower digs in at a wall and comes up behind it, without hurting the wall', () => {
    const room = makeRoom('coop', 1, {}, 42), c = core(room), tx = Math.floor(c.x / TILE_SIZE) + 5, ty = Math.floor(c.y / TILE_SIZE);
    give(room, 0, { wood: 900, stone: 900 });
    place(room, 0, c.x + 60, c.y + 60);
    for (let d = -3; d <= 3; d++) act(room, 0, { t: 'build', type: 'wood_wall', tx, ty: ty + d });
    const walls = [...room.buildings.list.values()].filter((b) => b.type === 'wood_wall'), wall = (tx + 0.5) * TILE_SIZE;
    expect(walls.length).toBeGreaterThan(4);
    P(room).invuln = 999; place(room, 0, c.x - 900, c.y); // nobody near: it goes for the core
    const z = zombieOf(room, 'digger', wall + 60, (ty + 0.5) * TILE_SIZE);
    let dug = false;
    for (let i = 0; i < 160 && !(z.x < wall - 20 && !z.under); i++) { room.tick(); dug ||= z.dig > 0 || z.under > 0; }
    expect(dug).toBe(true);
    expect(z.x).toBeLessThan(wall - 20);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'erupt')).toBe(true);
    for (const w of walls) expect(w.hp).toBe(w.maxHp);
  });

  it('a Drowned falls into the mud and gets up again, once', () => {
    const room = makeRoom('coop', 1), z = zombieOf(room, 'drowned', 2700, 2400), R = ZOMBIES.drowned.rise;
    place(room, 0, 2700, 2700);
    room.combat.damageZombie(z, z.hp + 1, 'p0', 0);
    expect(room.zombies.has(z.id)).toBe(true);
    expect(P(room).kills).toBe(0);
    room.tick();
    expect(room.zsys.toNet(z)[5]).toBe(9); // lying there
    const at = [z.x, z.y];
    idle(room, R.wait * 20 - 4);
    expect([z.x, z.y]).toEqual(at);
    idle(room, 6);
    expect(room.zsys.toNet(z)[5]).not.toBe(9);
    expect(z.hp).toBeCloseTo(z.maxHp * R.hp - 1);
    expect(room.events.filter((e) => e.k === 'fx' && (e.f === 'fall' || e.f === 'rise')).map((e) => e.f)).toEqual(['fall', 'rise']);
    room.combat.damageZombie(z, z.hp + 1, 'p0', 0); // the second time it is over
    expect(room.zombies.has(z.id)).toBe(false);
    expect(P(room).kills).toBe(1);
  });

  it('...unless somebody finishes it while it is down, or hits it hard enough the first time', () => {
    const room = makeRoom('coop', 1), z = zombieOf(room, 'drowned', 2700, 2400), hard = zombieOf(room, 'drowned', 2760, 2400);
    place(room, 0, 2700, 2700);
    room.combat.damageZombie(z, z.hp + 1, 'p0', 0);
    room.tick();
    room.combat.damageZombie(z, z.maxHp, 'p0', 0);
    expect(room.zombies.has(z.id)).toBe(false);
    room.combat.damageZombie(hard, hard.maxHp * (1 + ZOMBIES.drowned.rise.hp) + 1, 'p0', 0);
    expect(room.zombies.has(hard.id)).toBe(false);
    expect(P(room).kills).toBe(2);
  });

  it('a Cinder sets whoever it hits on fire: it burns for a while, and a dash puts it out', () => {
    const room = makeRoom('coop', 1), p = P(room);
    biter(room, 'cinder', 24);
    for (let i = 0; i < 60 && !p.burn; i++) room.tick();
    expect(p.burn).toBeGreaterThan(0);
    expect(p.toNet().find((v) => typeof v === 'number' && (v & ON_FIRE))).toBeTruthy();
    expect(you(room).hot).toBe(true);
    for (const z of [...room.zombies.values()]) room.zombies.delete(z.id);
    const hp = p.health;
    idle(room, Math.ceil(BURN.seconds * 20) + 2);
    expect(hp - p.health).toBeGreaterThanOrEqual(BURN.dmg * (BURN.seconds / BURN.every - 1));
    expect(p.burn).toBe(0);
    expect(you(room).hot).toBeUndefined();
    p.invuln = 0;
    room.ignite(p);
    expect(p.burn).toBeGreaterThan(0);
    step(room, 'p0', { mx: 1, dash: true });
    expect(p.burn).toBe(0);
    room.tick();
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'doused')).toBe(true);
  });

  it('a Cinder falls apart in a burst of fire; whoever dashes, stands back or drives is spared', () => {
    const room = makeRoom('coop', 4), z = zombieOf(room, 'cinder', 2700, 2400), R = ZOMBIES.cinder.fire.radius;
    place(room, 0, 2700 + R - 10, 2400); place(room, 1, 2700 + R + 40, 2400); place(room, 2, 2700, 2400 + R - 20); place(room, 3, 2700, 2400 - R + 20);
    P(room, 2).invuln = 0.3;
    P(room, 3).vehicles.motorcycle = 200; P(room, 3).ride('motorcycle');
    room.combat.damageZombie(z, 9999, 'p1', 0);
    expect([0, 1, 2, 3].map((i) => P(room, i).burn > 0)).toEqual([true, false, false, false]);
    room.tick();
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'fireburst' && e.r === R)).toBe(true);
  });
});

describe('the ground of the two hardest maps', () => {
  const at = (room, i, q) => { place(room, i, q.x, q.y); P(room, i).invuln = 0; };
  it('mud slows everybody but the Drowned', () => {
    const room = makeRoom('coop', 1, {}, 42, [], { theme: 'swamp' }), q = room.map.ponds.find((p) => !room.move.circleBlocked(p.x, p.y, 40) && !room.move.circleBlocked(p.x + 30, p.y, 30));
    at(room, 0, q);
    const x = P(room).x;
    step(room, 'p0', { mx: 1 });
    expect(P(room).x - x).toBeCloseTo(170 * 0.05 * PONDS.bog.slow);
    P(room).invuln = 999;
    const walk = (type) => { const z = zombieOf(room, type, q.x, q.y); place(room, 0, q.x + 400, q.y); const before = z.x; for (let i = 0; i < 6; i++) room.tick(); const d = Math.hypot(z.x - before, z.y - q.y); room.zombies.delete(z.id); return d / ZOMBIES[type].speed; };
    expect(walk('walker') / walk('drowned')).toBeCloseTo(PONDS.bog.slow, 1);
  });

  it('lava burns players and zombies, but no Cinder, and nobody can build in it', () => {
    const room = makeRoom('coop', 2, {}, 42, [], { theme: 'volcano' }), q = room.map.ponds[0], p = P(room);
    at(room, 0, q);
    const hp = p.health;
    room.tick();
    expect(p.health).toBeCloseTo(hp - PONDS.lava.dmg);
    expect(p.burn).toBeGreaterThan(0);
    idle(room, 21);
    expect(hp - p.health).toBeGreaterThan(PONDS.lava.dmg * 2);
    place(room, 0, q.x + q.r * 1.3, q.y);
    const out = p.health;
    idle(room, Math.ceil(BURN.seconds * 20) + 2);
    expect(p.health).toBeLessThan(out); // it goes on burning for a moment outside
    expect(p.burn).toBe(0);
    place(room, 0, 400, 400); place(room, 1, 400, 460);
    const w = zombieOf(room, 'walker', q.x, q.y), c = zombieOf(room, 'cinder', q.x, q.y - 20);
    idle(room, 3);
    expect(w.hp).toBeCloseTo(w.maxHp * (1 - PONDS.lava.zombies));
    expect(c.hp).toBe(c.maxHp);
    give(room, 0, { wood: 500 });
    place(room, 0, q.x + q.r + 20, q.y);
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: Math.floor(q.x / TILE_SIZE), ty: Math.floor(q.y / TILE_SIZE) })).toMatchObject({ ok: false, error: 'in_lava' });
  });

  it('harder maps have more, tougher and stronger zombies, and a kill there pays what it does elsewhere', () => {
    const forest = makeRoom('coop', 1), hot = makeRoom('coop', 1, {}, 42, [], { theme: 'volcano' }), H = mapHardness('volcano');
    const spec = (room) => [...room.waves.values()][0].specOf(9);
    expect(spec(hot).hpMult / spec(forest).hpMult).toBeCloseTo(H.hp);
    expect(spec(hot).dmgMult / spec(forest).dmgMult).toBeCloseTo(H.dmg);
    expect(spec(hot).total).toBeGreaterThan(spec(forest).total);
    expect(spec(forest)).toEqual(waveSpec(9, 1));
    const kill = (room) => { const s = spec(room), z = zombieOf(room, 'walker', 2700, 2400, 'coop', { hpMult: s.hpMult, dmgMult: s.dmgMult }); place(room, 0, 2700, 2700); const xp = P(room).totalXp; room.combat.damageZombie(z, 9999, 'p0', 0); return P(room).totalXp - xp; };
    expect(kill(hot)).toBeCloseTo(kill(forest));
    expect(Math.abs(kill(forest) - zombieXp(ZOMBIES.walker.xp, spec(forest).dmgMult))).toBeLessThan(1); // (whole points are paid out)
    expect(makeRoom('coop', 1, {}, 42, [], { theme: 'volcano', ranked: true }).hard).toEqual(mapHardness('volcano', true));
    expect(makeRoom('bomb', 2, {}, 42, [], { theme: 'volcano' }).hard).toEqual({ count: 1, hp: 1, dmg: 1 });
  });
});

describe('choosing a map', () => {
  let server;
  const clients = [];
  const connect = async (name, level = 30, extra = { maps: 1, worlds: WORLDS_VERSION }) => { const c = await TestClient.connect(server.url, name, extra); clients.push(c); setLevel(c, level); return c; };
  const setLevel = (c, level) => { server.sessions.get(c.session.id).xp = xpForLevel(level); };
  beforeAll(async () => { server = await startServer(); });
  afterAll(async () => { await server.close(); });
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });

  it('the match takes place in the world the leader picked, and only the leader picks', async () => {
    const a = await connect('Alice'), b = await connect('Bobby');
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true, theme: 'desert' });
    expect(room.theme).toBe('desert');
    await b.call('lobby:join', { code: room.code });
    expect((await b.call('lobby:setTheme', { theme: 'snow' })).ok).toBe(false);
    expect((await a.call('lobby:setTheme', { theme: 'moon' })).ok).toBe(false);
    expect(await a.call('lobby:setTheme', { theme: 'snow' })).toMatchObject({ ok: true, theme: 'snow' });
    await b.waitFor('room:state', (r) => r.theme === 'snow');
    await b.call('lobby:ready', { ready: true });
    expect((await a.call('lobby:start')).ok).toBe(true);
    const init = await b.waitFor('match:init');
    expect(init.theme).toBe('snow');
    expect(mapChecksum(generateMap(init.seed, 'coop', 'snow', init.big))).toBe(init.checksum);
    expect((await a.call('lobby:setTheme', { theme: 'city' })).ok).toBe(false); // not in the middle of a match
  });

  it('a surprise is one of the worlds', async () => {
    const a = await connect('Alice', 6);
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect(room).toMatchObject({ theme: 'random', mapLv: 6 });
    await a.call('lobby:start');
    const init = await a.waitFor('match:init');
    expect(THEMES[init.theme].level).toBeLessThanOrEqual(6);
    expect(mapChecksum(generateMap(init.seed, 'coop', init.theme, init.big))).toBe(init.checksum);
  });

  it('with somebody on an older version of the game everybody plays in the forest', async () => {
    const a = await connect('Alice'), old = await connect('Oldie', 30, {});
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true, theme: 'city' });
    expect(room.forestOnly).toBeUndefined();
    expect(room.worlds).toBeUndefined();
    const joined = await old.call('lobby:join', { code: room.code });
    expect(joined.room).toMatchObject({ theme: 'random', forestOnly: true, worlds: 0 });
    await old.call('lobby:ready', { ready: true });
    await a.call('lobby:start');
    expect((await a.waitFor('match:init')).theme).toBe('forest');
  });

  it('a page that knows only the first four worlds never meets the newer ones', async () => {
    const a = await connect('Alice'), old = await connect('Oldie', 30, { maps: 1 });
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: false, theme: 'swamp' });
    expect(room.theme).toBe('swamp');
    expect((await old.call('lobby:list', {})).rooms.some((r) => r.code === room.code)).toBe(false);
    const { room: joined } = await old.call('lobby:join', { code: room.code });
    expect(joined).toMatchObject({ theme: 'random', worlds: 1 });
    expect(joined.forestOnly).toBeUndefined();
    await old.call('lobby:ready', { ready: true });
    await a.call('lobby:start');
    expect(THEMES[(await a.waitFor('match:init')).theme].since).toBeLessThan(2);
    await old.call('lobby:leave');
  });

  it('a map needs a level: whoever leads must have it, and friends may come along', async () => {
    const low = await connect('Lowly', 5), high = await connect('Highly', 15);
    const { room: mine } = await low.call('lobby:create', { mode: 'coop', isPrivate: true, theme: 'city' }); // (asks for a locked one: gets a surprise)
    expect(mine).toMatchObject({ theme: 'random', mapLv: 5 });
    expect(await low.call('lobby:setTheme', { theme: 'desert' })).toEqual({ ok: false, error: 'level_too_low' });
    expect(await low.call('lobby:setTheme', { theme: 'snow' })).toMatchObject({ ok: true });
    await low.call('lobby:leave');
    const { room } = await high.call('lobby:create', { mode: 'coop', isPrivate: true, theme: 'swamp' });
    expect(room).toMatchObject({ theme: 'swamp', mapLv: 15 });
    expect(await high.call('lobby:setTheme', { theme: 'volcano' })).toMatchObject({ ok: false, error: 'level_too_low' });
    const came = await low.call('lobby:join', { code: room.code });
    expect(came.room).toMatchObject({ theme: 'swamp', mapLv: 15 });
    await high.call('lobby:leave'); // now it is up to the friend, who hasn't opened it yet
    await low.waitFor('room:state', (r) => r.code === room.code && r.members.length === 1 && r.theme === 'random' && r.mapLv === 5);
    await low.call('lobby:start');
    expect(THEMES[(await low.waitFor('match:init')).theme].level).toBeLessThanOrEqual(5);
  });

  it('in ranked everybody needs the level', () => {
    const { rooms, sessions } = server, player = (name, level) => { const s = sessions.create(name, { accountId: `acc-${name}` }); Object.assign(s, { xp: xpForLevel(level), worlds: WORLDS_VERSION, connected: true }); return s; };
    const a = player('RankA', 20), b = player('RankB', 9), c = player('RankC', 10);
    const { room } = rooms.createRoom(a, { mode: 'coop', isPrivate: false, ranked: true, theme: 'city' });
    expect(room.theme).toBe('city');
    expect(rooms.joinRoom(b, room.code)).toEqual({ ok: false, error: 'level_too_low' });
    expect(rooms.quickMatch(b, 'coop', true).room.code).not.toBe(room.code);
    expect(rooms.quickMatch(c, 'coop', true, 1, false, 'city').room.code).toBe(room.code);
    expect(rooms.lobbyState(rooms.rooms.get(room.code)).mapLv).toBe(10); // the lowest of them
    expect(rooms.setTheme(a, 'swamp')).toEqual({ ok: false, error: 'level_too_low' });
    for (const s of [a, b, c]) { rooms.leave(s); sessions.delete(s); }
  });

  it('a quick match never lands on a map above your level', async () => {
    const [a, b, c] = [await connect('Alice', 20), await connect('Bobby', 3), await connect('Carol', 1)];
    const ra = await a.call('lobby:quick', { mode: 'brawl', theme: 'volcano' });
    expect(ra.room.theme).toBe('volcano');
    const rb = await b.call('lobby:quick', { mode: 'brawl' });
    expect(rb.room.code).not.toBe(ra.room.code);
    const rc = await c.call('lobby:quick', { mode: 'brawl', theme: 'volcano' }); // a wish they can't have yet: any map they have will do
    expect(rc.room.code).toBe(rb.room.code);
    expect((await c.call('lobby:list', { mode: 'brawl' })).rooms.find((r) => r.code === ra.room.code)?.theme).toBe('volcano'); // (it is on the list, with a lock)
  });

  it('a quick match looks for a room in the chosen world', async () => {
    const [a, b, c, d] = await Promise.all(['Alice', 'Bobby', 'Carol', 'Danny'].map((n) => connect(n)));
    const ra = await a.call('lobby:quick', { mode: 'homes', theme: 'desert' });
    const rb = await b.call('lobby:quick', { mode: 'homes', theme: 'snow' });
    expect(rb.room.code).not.toBe(ra.room.code);
    expect((await c.call('lobby:quick', { mode: 'homes', theme: 'desert' })).room.code).toBe(ra.room.code);
    expect([ra.room.code, rb.room.code]).toContain((await d.call('lobby:quick', { mode: 'homes' })).room.code); // no wish: any room will do
    const { rooms } = await d.call('lobby:list', { mode: 'homes' });
    expect(rooms.find((r) => r.code === ra.room.code)?.theme).toBe('desert');
  });
});
