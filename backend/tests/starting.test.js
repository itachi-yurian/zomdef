// A match that starts while others are played: its land is made in small pieces, so nobody else's match stands still.
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { DECOR_KINDS, SOLID_KINDS, THEME_IDS, TILE_SIZE as T, TUTORIAL, WORLDS_VERSION, atOnce, generateMap, mapChecksum, mapSteps } from '@zd/shared';
import { landSteps } from '../src/game/Land.js';
import { Pieces } from '../src/game/Pieces.js';
import { startServer, TestClient } from './helpers.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const through = (steps) => { let n = 0; for (;;) { const s = steps.next(); n++; if (s.done) return [s.value, n]; } };

describe('the land in steps', () => {
  it.each(THEME_IDS)('%s: the same map as ever, in many small steps', (theme) => {
    for (const [mode, big, least] of [['coop', true, 200], ['homes', true, 200], ['brawl', false, 30], ['bomb', false, 1]]) {
      const [map, n] = through(mapSteps(77, mode, theme, big)), same = generateMap(77, mode, theme, big);
      expect(map, mode).toEqual(same);
      expect(n, mode).toBeGreaterThanOrEqual(least);
    }
  });

  it('two maps that are made at the same time do not get mixed up', () => {
    const plans = [[5, 'coop', 'city', true], [6, 'homes', 'swamp', true], [7, 'brawl', 'snow', false]], made = [], going = plans.map((p) => mapSteps(...p));
    while (made.filter(Boolean).length < plans.length) going.forEach((steps, i) => { if (made[i]) return; const s = steps.next(); if (s.done) made[i] = s.value; });
    plans.forEach((p, i) => expect(mapChecksum(made[i]), p.join()).toBe(mapChecksum(generateMap(...p))));
  });

  it('everything on the map stands in the right one of its worlds', () => {
    const { map, checksum, solid, move, decor, blocked, open } = atOnce(landSteps(4242, 'coop', 'forest', false));
    expect(checksum).toBe(mapChecksum(map));
    const ids = (set) => map.objects.filter((o) => set.has(o.kind)).map((o) => o.id).sort((a, b) => a - b), of = (world) => [...world.colliders.keys()].sort((a, b) => a - b);
    expect(of(solid)).toEqual(ids(SOLID_KINDS));
    expect(of(move)).toEqual(ids(SOLID_KINDS));
    expect(of(decor)).toEqual(ids(DECOR_KINDS));
    const tree = map.objects.find((o) => o.kind === 'tree');
    move.remove(tree.id);
    expect([solid.circleBlocked(tree.x, tree.y, 4), move.circleBlocked(tree.x, tree.y, 4)]).toEqual([true, false]); // (each goes its own way)
    const covers = (o, x, y) => { const dx = Math.max(0, Math.abs(x - o.x) - (o.w ? o.w / 2 : o.r)), dy = Math.max(0, Math.abs(y - o.y) - (o.h ? o.h / 2 : o.r)); return dx * dx + dy * dy < (o.w ? 14 : 12) ** 2; };
    const solids = map.objects.filter((o) => SOLID_KINDS.has(o.kind)), wrong = [];
    for (let i = 0; i < blocked.length; i += 7) { const x = ((i % map.n) + 0.5) * T, y = (Math.floor(i / map.n) + 0.5) * T; if (!!blocked[i] !== solids.some((o) => covers(o, x, y))) wrong.push(i); }
    expect(wrong).toEqual([]);
    expect(open.some((v, i) => v && blocked[i])).toBe(false);
    expect(open[Math.floor(map.baseZone.y / T) * map.n + Math.floor(map.baseZone.x / T)]).toBe(1);
  });
});

describe('work in pieces', () => {
  const busy = (ms) => { const end = performance.now() + ms; while (performance.now() < end); };
  const all = (pieces, jobs) => Promise.all(jobs.map((steps) => new Promise((done) => pieces.add(steps, done))));

  it('a little at a time, the first one first, and the others get their turn in between', async () => {
    const log = [], pieces = new Pieces({ work: 3, rest: 1 });
    function* job(name) { for (let i = 0; i < 12; i++) { busy(1); log.push(name); yield; } return name.toUpperCase(); }
    const others = setInterval(() => log.push('.'), 1);
    expect(await all(pieces, [job('a'), job('b')])).toEqual(['A', 'B']);
    clearInterval(others);
    const all12 = log.join('');
    expect(all12.replaceAll('.', '')).toBe('a'.repeat(12) + 'b'.repeat(12));
    expect(Math.max(...all12.split('.').map((x) => x.length))).toBeLessThan(6);
  });

  it('what goes wrong in one does not stop the others', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {}), pieces = new Pieces({ work: 1, rest: 1 });
    function* bad() { yield; throw new Error('no map today'); }
    function* good() { yield; return 7; }
    pieces.add(good(), () => { throw new Error('nobody there'); });
    expect(await all(pieces, [bad(), good()])).toEqual([null, 7]);
    expect(said).toHaveBeenCalledTimes(2);
    said.mockRestore();
  });

  it('stops at once with the server', async () => {
    const done = vi.fn(), pieces = new Pieces({ work: 1, rest: 1 });
    pieces.add((function* () { yield; return 1; })(), done);
    pieces.stop();
    await sleep(30);
    expect(done).not.toHaveBeenCalled();
  });
});

describe('a match starts while others play', () => {
  let server;
  const clients = [], connect = async (name, extra) => { const c = await TestClient.connect(server.url, name, { worlds: WORLDS_VERSION, ...extra }); clients.push(c); return c; };
  const roomOf = (c) => server.rooms.rooms.get(c.room?.code ?? c.init?.code), inits = (c) => c.events.filter(([e]) => e === 'match:init').length;
  const slow = (rest) => { server.rooms.pieces.rest = rest; };
  /** A room with these people in it, all ready. The first one leads. */
  const lobby = async (mode, ...names) => {
    const all = [];
    for (const n of names) all.push(await connect(n));
    const { room } = await all[0].call('lobby:create', { mode, isPrivate: false });
    for (const c of all.slice(1)) { await c.call('lobby:join', { code: room.code }); await c.call('lobby:ready', { ready: true }); }
    return all;
  };
  /** Somebody who plays already. */
  const player = async () => { const [a] = await lobby('coop', 'Alice'); await a.call('lobby:start'); await a.waitFor('match:init'); return a; };

  beforeAll(async () => { server = await startServer({ reconnectGraceMs: 3000, gameRules: { firstPrepSeconds: 9999 } }); });
  afterAll(async () => { await server.close(); });
  beforeEach(() => slow(16));
  afterEach(async () => { for (const c of clients.splice(0)) { if (c.socket.connected) await c.call('lobby:leave'); c.close(); } });

  it('nobody else plays: it is there with the answer', async () => {
    const [a] = await lobby('coop', 'Alice');
    expect(await a.call('lobby:start')).toEqual({ ok: true });
    expect([roomOf(a).status, inits(a)]).toEqual(['playing', 1]);
  });

  it('others play: it takes a moment, and they hear from their match all the time', async () => {
    const a = await player(), [b] = await lobby('homes', 'Bobby');
    expect(await b.call('lobby:start')).toEqual({ ok: true });
    expect([b.room.status, roomOf(b).status, inits(b)]).toEqual(['starting', 'starting', 0]);
    const from = a.snapshots.length, init = await b.waitFor('match:init', undefined, 9000);
    expect(a.snapshots.length - from).toBeGreaterThan(3);
    expect(init).toMatchObject({ mode: 'homes', big: true });
    expect(mapChecksum(generateMap(init.seed, init.mode, init.theme, init.big))).toBe(init.checksum);
    expect(roomOf(b).status).toBe('playing');
    const snap = await b.nextSnapshot((s) => b.me(s));
    expect(snap).toBeTruthy();
  });

  it('START again changes nothing, and nobody can come in or change the match meanwhile', async () => {
    await player();
    const [b] = await lobby('coop', 'Bobby'), c = await connect('Carol'), { code } = b.room;
    for (let i = 0; i < 3; i++) expect(await b.call('lobby:start')).toEqual({ ok: true });
    expect((await c.call('lobby:join', { code })).error).toBe('match_in_progress');
    expect((await c.call('lobby:list')).rooms.map((r) => r.code)).not.toContain(code);
    for (const [e, p] of [['lobby:setMode', { mode: 'brawl' }], ['lobby:setTheme', { theme: 'forest' }], ['lobby:ready', { ready: false }]]) expect((await b.call(e, p)).error, e).toBe('not_in_lobby');
    expect((await c.call('lobby:quick', { mode: 'coop' })).room.code).not.toBe(code);
    await b.waitFor('match:init', undefined, 9000);
    await sleep(120);
    expect(inits(b)).toBe(1);
  });

  it('somebody leaves meanwhile: the others play, with a new leader; too few of them go back to the lobby', async () => {
    await player();
    const [b, c] = await lobby('coop', 'Bobby', 'Carol');
    await b.call('lobby:start');
    await b.call('lobby:leave');
    const init = await c.waitFor('match:init', undefined, 9000);
    expect(init.players.map((p) => p.name)).toEqual(['Carol']);
    expect([roomOf(c).leaderId, inits(b)]).toEqual([c.session.id, 0]);

    const [d, e] = await lobby('competitive', 'Dennis', 'Emily');
    await d.call('lobby:start');
    await e.call('lobby:leave');
    await d.waitFor('room:state', (s) => s.status === 'starting' && s.members.length === 1);
    const back = await new Promise((r) => d.socket.on('room:state', (s) => s.status === 'lobby' && r(s)));
    expect(back.members).toHaveLength(1);
    expect(inits(d)).toBe(0);
    expect((await d.call('lobby:start')).error).toBe('not_enough_players');
    expect((await d.call('lobby:setMode', { mode: 'coop' })).ok).toBe(true); // (a lobby like any other)
  });

  it('everybody leaves meanwhile: the room is gone, and nothing comes of it', async () => {
    await player();
    const [b] = await lobby('coop', 'Bobby'), { code } = b.room;
    await b.call('lobby:start');
    await b.call('lobby:leave');
    expect(server.rooms.rooms.has(code)).toBe(false);
    await vi.waitFor(() => expect(server.rooms.pieces.jobs).toHaveLength(0), { timeout: 5000 });
    expect(inits(b)).toBe(0);
    expect((await b.call('lobby:create', { mode: 'coop', isPrivate: true })).ok).toBe(true);
  });

  it('who loses the connection meanwhile is in the match when they are back', async () => {
    await player();
    const [b, c] = await lobby('coop', 'Bobby', 'Carol'), { id, token } = c.session;
    await b.call('lobby:start');
    c.close();
    await b.waitFor('match:init', undefined, 9000);
    expect(roomOf(b).game.players.get(id)).toMatchObject({ connected: false });
    const again = await connect('Carol', { reconnectToken: token });
    expect(again.session.id).toBe(id);
    expect((await again.waitFor('match:init')).players.map((p) => p.name).sort()).toEqual(['Bobby', 'Carol']);
    expect(roomOf(b).game.players.get(id).connected).toBe(true);
  });

  it('two at the same time: one after the other', async () => {
    await player();
    const [b] = await lobby('brawl', 'Bobby', 'Carol'), [d] = await lobby('brawl', 'Dennis', 'Emily');
    await Promise.all([b.call('lobby:start'), d.call('lobby:start')]);
    const [x, y] = await Promise.all([b.waitFor('match:init', undefined, 9000), d.waitFor('match:init', undefined, 9000)]);
    expect(x.seed).not.toBe(y.seed);
    for (const i of [x, y]) expect(mapChecksum(generateMap(i.seed, i.mode, i.theme, !!i.big))).toBe(i.checksum);
  });

  it('the training, too, also for somebody who taps twice', async () => {
    await player();
    const n = await connect('Newbie');
    slow(40);
    for (let i = 0; i < 2; i++) expect(await n.call('lobby:tutorial')).toEqual({ ok: true });
    expect(n.room).toMatchObject({ status: 'starting', tutorial: true });
    expect(await n.waitFor('match:init', undefined, 9000)).toMatchObject({ tutorial: true, seed: TUTORIAL.seed, theme: 'forest' });
    expect((await n.call('lobby:tutorial')).error).toBe('already_in_room');
  });
});
