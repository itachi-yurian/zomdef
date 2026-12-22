import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { CHILL, ZOMBIES, THEMES, TILE_SIZE, generateMap, mapChecksum } from '@zd/shared';
import { makeRoom, P, idle, place, give, act, zombieOf, core } from './gameplay.helpers.js';
import { startServer, TestClient } from './helpers.js';

const CHILLED = 4096;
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
});

describe('choosing a map', () => {
  let server;
  const clients = [];
  const connect = async (name, extra = { maps: 1 }) => { const c = await TestClient.connect(server.url, name, extra); clients.push(c); return c; };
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
    expect(mapChecksum(generateMap(init.seed, 'coop', 'snow'))).toBe(init.checksum);
    expect((await a.call('lobby:setTheme', { theme: 'city' })).ok).toBe(false); // not in the middle of a match
  });

  it('a surprise is one of the worlds', async () => {
    const a = await connect('Alice');
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect(room.theme).toBe('random');
    await a.call('lobby:start');
    const init = await a.waitFor('match:init');
    expect(THEMES[init.theme]).toBeTruthy();
    expect(mapChecksum(generateMap(init.seed, 'coop', init.theme))).toBe(init.checksum);
  });

  it('with somebody on an older version of the game everybody plays in the forest', async () => {
    const a = await connect('Alice'), old = await connect('Oldie', {});
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true, theme: 'city' });
    expect(room.forestOnly).toBeUndefined();
    const joined = await old.call('lobby:join', { code: room.code });
    expect(joined.room).toMatchObject({ theme: 'city', forestOnly: true });
    await old.call('lobby:ready', { ready: true });
    await a.call('lobby:start');
    expect((await a.waitFor('match:init')).theme).toBe('forest');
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
