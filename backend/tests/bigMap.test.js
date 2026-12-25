import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { BIG_MAP_TILES, MAP_TILES, SOLID_KINDS, THEME_IDS, TILE_SIZE as T, WORLDS_VERSION, generateMap, mapChecksum } from '@zd/shared';
import { FlowField, WINDOW, buildBlockedTiles } from '../src/game/FlowField.js';
import { openArea } from '../src/game/Pockets.js';
import { makeRoom, P, core, give, idle, zombieOf } from './gameplay.helpers.js';
import { startServer, TestClient } from './helpers.js';

const N = BIG_MAP_TILES, big = (mode = 'coop', n = 1, config = {}, seed = 42, opts = {}) => makeRoom(mode, n, config, seed, [], { big: true, ...opts });
const tileOf = (o) => Math.floor(o.y / T) * N + Math.floor(o.x / T);
const free = (room, x, y, r = 14) => { const p = { x, y }; room.move.resolveCircle(x, y, r, p); return p; };

describe('a match on the big map', () => {
  it('is played in the middle, and the page hears that the map is big', () => {
    const room = big(), init = room.initPayload('p0'), C = (N * T) / 2;
    expect(init).toMatchObject({ big: true, worldSize: N * T });
    expect(mapChecksum(generateMap(init.seed, init.mode, init.theme, init.big))).toBe(init.checksum);
    expect(Math.hypot(core(room).x - C, core(room).y - C)).toBeLessThan(40);
    expect(Math.hypot(P(room).x - C, P(room).y - C)).toBeLessThan(200);
    expect(makeRoom().initPayload('p0').big).toBeUndefined();
    expect(big('brawl', 2).big).toBe(true); // (which modes are played on it is up to the lobby)
    expect(big('coop', 1, {}, 42, { tutorial: true }).big).toBe(false);
  });

  it('everything out there can be reached from the base', () => {
    for (const theme of THEME_IDS) {
      const map = generateMap(99, 'coop', theme, true), main = openArea(buildBlockedTiles(map, SOLID_KINDS));
      for (const [name, o] of [['base', map.baseZone], ['landing', map.landing], ...map.spawnZones.map((z) => ['home', z]), ...map.towns.filter((t) => t.far).map((t) => ['town', t]), ...map.places.map((p) => [p.kind, p])]) {
        let open = false;
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) open ||= !!main[tileOf(o) + y * N + x];
        expect(open, `${theme}: ${name}`).toBe(true);
      }
    }
  });

  it('the waves come from as far away as ever, and reach the crystal', () => {
    const small = makeRoom('coop', 1, { firstPrepSeconds: 0.1 }), room = big('coop', 1, { firstPrepSeconds: 0.1 });
    for (const a of [0.3, 1.9, 3.5, 5.2]) {
      const [p, q] = [room, small].map((r) => { const e = [...r.waves.values()][0].edgePoint(a); return Math.hypot(e.x - core(r).x, e.y - core(r).y); });
      expect(p).toBeCloseTo(q, 5);
    }
    const p = P(room), hp = core(room).hp;
    p.maxHealth = p.health = 1e6;
    p.x += 60;
    let most = 0;
    for (let i = 0; i < 20 * 100 && core(room).hp === hp && p.health === 1e6; i++) { room.tick(); for (const z of room.zombies.values()) most = Math.max(most, Math.hypot(z.x - core(room).x, z.y - core(room).y)); }
    expect(core(room).hp < hp || p.health < 1e6).toBe(true);
    expect(most).toBeLessThan(3400);
  });

  it('the last zombies of a wave go for you, but not to the end of the world', () => {
    const room = big(), p = P(room), C = core(room);
    const away = (d) => { const l = room.map.landing, a = Math.atan2(l.y - C.y, l.x - C.x); return free(room, C.x + Math.cos(a) * d, C.y + Math.sin(a) * d); };
    const goes = (d) => {
      for (const z of [...room.zombies.values()]) room.removeZombie(z, false);
      Object.assign(p, away(d));
      const at = away(700), z = zombieOf(room, 'walker', at.x, at.y);
      z.hunt = true;
      const was = Math.hypot(z.x - p.x, z.y - p.y);
      for (let i = 0; i < 160; i++) room.tick();
      return was - Math.hypot(z.x - p.x, z.y - p.y);
    };
    expect(goes(1900)).toBeGreaterThan(80);
    expect(goes(7000)).toBeLessThan(-80); // (to the crystal)
  });

  it('zombies find their way to somebody who is far out, too', () => {
    const room = big('homes', 1), p = P(room), town = room.map.towns.find((t) => t.far), h = room.map.houses.reduce((a, b) => (Math.hypot(b.x - town.x, b.y - town.y) < Math.hypot(a.x - town.x, a.y - town.y) ? b : a));
    p.maxHealth = p.health = 1e6;
    p.x = h.x; p.y = h.y; // in a house; the zombie stands behind it
    const z = zombieOf(room, 'walker', h.x, h.y - h.h / 2 - 40, 'p0');
    expect(room.zsys.preys(z, p)).toBe(true);
    for (let i = 0; i < 20 * 30 && p.health === 1e6; i++) { room.tick(); p.x = h.x; p.y = h.y; }
    expect(p.health).toBeLessThan(1e6);
    const f = room.zsys.fields.get('p:p0');
    expect(f.dist).toHaveLength(WINDOW * WINDOW); // (no bigger than on the small map)
  });

  it('what grows, lies and can be searched out there works like everywhere else', () => {
    const room = big('coop', 1), p = P(room), far = (o) => Math.hypot(o.x - core(room).x, o.y - core(room).y) > 4000;
    const n = [...room.resources.nodes.values()].find((q) => q.kind === 'tree' && far(q.o));
    expect(room.resources.nearestInCone(n.o.x - 40, n.o.y, 0, 60, 1)).toBe(n);
    give(room, 0, { wood: 0 });
    const crate = room.map.objects.find((o) => o.kind === 'crate' && far(o));
    Object.assign(p, free(room, crate.x, crate.y));
    expect(room.resources.nearestCrate(p, 70)?.o.kind).toBe('crate');
    for (let i = 0; i < 60 && n.alive; i++) room.resources.hit(p, n, 'axe');
    expect([n.alive, room.resources.gone.has(n)]).toEqual([false, true]);
    expect(room.solid.circleBlocked(n.o.x, n.o.y, 1)).toBe(false);
    n.respawnAt = 0;
    idle(room, 1);
    expect([n.alive, room.resources.gone.size]).toEqual([true, 0]);
    expect(room.solid.circleBlocked(n.o.x, n.o.y, 1)).toBe(true);
  });

  it('you can build out there', () => {
    const room = big('coop', 1), p = P(room), t = room.map.towns.find((q) => q.far);
    Object.assign(p, free(room, t.x, t.y));
    give(room, 0, { wood: 100 });
    const tx = Math.floor(p.x / T) + 2, ty = Math.floor(p.y / T);
    expect(room.handleAction('p0', { t: 'build', type: 'wood_wall', tx, ty, rot: 0 }).ok).toBe(true);
    expect(room.buildings.navCost()[ty * N + tx]).toBeGreaterThan(0);
  });
});

describe('way-finding on a piece of the map', () => {
  const flow = new FlowField(N), blocked = new Uint8Array(N * N), extra = new Uint16Array(N * N), mid = (N - MAP_TILES) / 2;
  it('for the crystal it is always the middle; for a player it moves along', () => {
    const at = (x, y) => y * N + x;
    expect(flow.field(blocked, extra, [at(240, 240)])).toMatchObject({ ox: mid, oy: mid });
    expect(flow.field(blocked, extra, [at(240, 240)], 40)).toMatchObject({ ox: mid, oy: mid });
    const right = flow.field(blocked, extra, [at(330, 240)], 40);
    expect(right).toMatchObject({ ox: 330 + 41 - WINDOW, oy: mid });
    expect(right.dist[(240 - mid) * WINDOW + 330 - right.ox]).toBe(0);
    expect(right.dist[(240 - mid) * WINDOW + 320 - right.ox]).toBe(100);
    expect(flow.field(blocked, extra, [at(3, 476)], 40)).toMatchObject({ ox: 0, oy: N - WINDOW });
  });
  it('steps lead around what is in the way, and outside of it there is no answer', () => {
    const b = blocked.slice();
    for (let y = 230; y < 250; y++) b[y * N + 300] = 1;
    const f = flow.field(b, extra, [240 * N + 310], 40), out = {}, pos = { x: 290.5 * T, y: 240.5 * T };
    let n = 0;
    while (Math.hypot(pos.x - 310.5 * T, pos.y - 240.5 * T) > 1 && n++ < 60) { expect(flow.step(f, b, pos.x, pos.y, out)).toBe(true); expect(b[Math.floor(out.y / T) * N + Math.floor(out.x / T)]).toBe(0); Object.assign(pos, out); }
    expect(n).toBeLessThan(40);
    expect(flow.step(f, b, 20 * T, 20 * T, out)).toBe(false);
  });
  it('on the small map it is the whole map', () => {
    const map = generateMap(7), b = buildBlockedTiles(map, SOLID_KINDS), one = new FlowField(map.n), e = new Uint16Array(map.n ** 2), goal = [75 * map.n + 75];
    const f = one.field(b, e, goal, 40);
    expect(f).toMatchObject({ ox: 0, oy: 0 });
    expect(f.dist).toEqual(one.compute(b, e, goal));
  });
  it('what buildings cost is forgotten when they are gone', () => {
    const room = big('coop', 1), sys = room.buildings;
    const c = core(room), i = c.ty * N + c.tx + 6;
    give(room, 0, { wood: 50 });
    const { id } = room.handleAction('p0', { t: 'build', type: 'wood_wall', tx: c.tx + 6, ty: c.ty, rot: 0 }), w = sys.list.get(id);
    expect(sys.navCost()[i]).toBe(60 + Math.round(w.hp / 8));
    sys.remove(w, 'demolish');
    expect(sys.navCost()[i]).toBe(0);
    expect(sys.navCost()[c.ty * N + c.tx]).toBeGreaterThan(0);
  });
});

describe('who plays on the big map', () => {
  let server;
  const clients = [];
  const connect = async (name, worlds = WORLDS_VERSION) => { const c = await TestClient.connect(server.url, name, { maps: 1, worlds }); clients.push(c); return c; };
  beforeAll(async () => { server = await startServer(); });
  afterAll(async () => { await server.close(); });
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });

  for (const [mode, is] of [['coop', true], ['homes', true], ['competitive', true], ['brawl', false], ['bomb', false]]) it(`${mode}: ${is ? 'yes' : 'no'}`, async () => {
    const a = await connect('Alice');
    const { room } = await a.call('lobby:create', { mode, isPrivate: true, bots: true });
    expect(room.small).toBeUndefined();
    expect((await a.call('lobby:start')).ok).toBe(true);
    const init = await a.waitFor('match:init');
    expect(!!init.big).toBe(is);
    expect(init.worldSize).toBe((is ? N : MAP_TILES) * T);
    expect(mapChecksum(generateMap(init.seed, mode, init.theme, !!init.big))).toBe(init.checksum);
  });

  it('with somebody on a page from before, everybody plays on the small one, and the lobby says so', async () => {
    const a = await connect('Alice'), old = await connect('Oldie', 2);
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    const { room: both } = await old.call('lobby:join', { code: room.code });
    expect(both).toMatchObject({ small: true, worlds: 2 });
    expect(both.forestOnly).toBeUndefined();
    await old.call('lobby:ready', { ready: true });
    await a.call('lobby:start');
    const init = await old.waitFor('match:init');
    expect(init.big).toBeUndefined();
    expect(mapChecksum(generateMap(init.seed, 'coop', init.theme))).toBe(init.checksum);
  });
});
