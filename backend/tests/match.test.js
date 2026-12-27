import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { startServer, TestClient, startedMatch, sleep } from './helpers.js';
import { generateMap, mapChecksum, CollisionWorld, stepPlayer, PLAYER, TICK_DT } from '@zd/shared';
import { GameRoom } from '../src/game/GameRoom.js';

let server;
const clients = [];
afterEach(() => { clients.splice(0).forEach((c) => c.close()); });
beforeAll(async () => { server = await startServer(); });
afterAll(async () => { await server.close(); });
const track = (...cs) => { clients.push(...cs); return cs; };

/** Send `n` movement commands at the real 20 Hz rate. */
async function sendInputs(c, startSeq, n, mx, my, aim = 0) {
  for (let i = 0; i < n; i++) {
    c.socket.emit('game:input', { seq: startSeq + i, mx, my, aim });
    await sleep(50);
  }
}

describe('multiplayer match (two real socket clients)', () => {
  it('both clients receive the same init data and see both players', async () => {
    const { a, b } = await startedMatch(server);
    track(a, b);
    expect(a.init.seed).toBe(b.init.seed);
    expect(a.init.checksum).toBe(b.init.checksum);
    expect(a.init.you).toBe(a.session.id);
    expect(b.init.you).toBe(b.session.id);
    expect(a.init.players.map((p) => p.name).sort()).toEqual(['Alice', 'Bobby']);
    // The client can regenerate the exact same world from the seed alone.
    expect(mapChecksum(generateMap(a.init.seed))).toBe(a.init.checksum);
    const sa = await a.nextSnapshot((s) => s.p.length === 2);
    const sb = await b.nextSnapshot((s) => s.p.length === 2);
    expect(sa.p.map((r) => r[0]).sort()).toEqual(sb.p.map((r) => r[0]).sort());
  });

  it('streams snapshots at about 20 Hz', async () => {
    const { a, b } = await startedMatch(server);
    track(a, b);
    const n0 = a.snapshots.length;
    await sleep(1000);
    const rate = a.snapshots.length - n0;
    expect(rate).toBeGreaterThanOrEqual(15);
    expect(rate).toBeLessThanOrEqual(25);
  });

  it("synchronises Alice's movement to Bobby and acks sequence numbers", async () => {
    const { a, b } = await startedMatch(server);
    track(a, b);
    const start = a.me(await a.nextSnapshot());
    await sendInputs(a, 0, 20, 1, 0, 0.5);
    await sleep(150);
    const sa = a.me(a.snapshots.at(-1));
    const bSeesA = b.snapshots.at(-1).p.find((r) => r[0] === a.session.id);
    expect(sa[1]).toBeGreaterThan(start[1] + 100); // ~1s at 170u/s, minus collisions
    expect(bSeesA[1]).toBeCloseTo(sa[1], 0);       // same authoritative state on both clients
    expect(bSeesA[2]).toBeCloseTo(sa[2], 0);
    expect(bSeesA[3]).toBeCloseTo(0.5, 1);
    expect(a.snapshots.at(-1).a[a.session.id]).toBe(19);
    expect(b.snapshots.at(-1).a[b.session.id]).toBe(-1); // everybody hears about their own commands (Bobby has given none)
  });

  it('server result equals the shared deterministic simulation (what the client predicts)', async () => {
    const { a, b } = await startedMatch(server);
    track(a, b);
    const start = a.me(await a.nextSnapshot());
    const world = CollisionWorld.fromMap(generateMap(a.init.seed));
    const local = { x: start[1], y: start[2] };
    for (let i = 0; i < 12; i++) stepPlayer(world, local, { mx: 0.6, my: -0.8 }, TICK_DT);
    await sendInputs(a, 0, 12, 0.6, -0.8);
    await sleep(200);
    const end = a.me(a.snapshots.at(-1));
    expect(end[1]).toBeCloseTo(local.x, 0);
    expect(end[2]).toBeCloseTo(local.y, 0);
  });

  it('ignores invalid, duplicate and out-of-order inputs', async () => {
    const { a, b } = await startedMatch(server);
    track(a, b);
    const start = a.me(await a.nextSnapshot());
    for (const bad of [
      { seq: 0, mx: 99, my: 0, aim: 0 },        // out of range
      { seq: 1, mx: 'x', my: 0, aim: 0 },       // wrong type
      { seq: -5, mx: 1, my: 0, aim: 0 },        // negative seq
      { seq: 2, mx: 1, my: 0, aim: 0, x: 5000 }, // unknown field (position injection attempt)
      { x: 2000, y: 2000 },
      null, 'hello',
    ]) a.socket.emit('game:input', bad);
    await sleep(250);
    const s = a.me(a.snapshots.at(-1));
    expect([s[1], s[2]]).toEqual([start[1], start[2]]);
    // duplicates: same seq sent twice only moves once
    a.socket.emit('game:input', { seq: 10, mx: 1, my: 0, aim: 0 });
    a.socket.emit('game:input', { seq: 10, mx: 1, my: 0, aim: 0 });
    await sleep(250);
    const s2 = a.me(a.snapshots.at(-1));
    expect(s2[1] - start[1]).toBeCloseTo(PLAYER.speed * TICK_DT, 0);
  });

  it('anti speed-hack: flooding inputs cannot move faster than the tick rate allows', async () => {
    const { a, b } = await startedMatch(server);
    track(a, b);
    const start = a.me(await a.nextSnapshot());
    const t0 = Date.now();
    for (let i = 0; i < 400; i++) a.socket.emit('game:input', { seq: i, mx: 1, my: 0, aim: 0 });
    await sleep(1000);
    const elapsed = (Date.now() - t0) / 1000;
    const end = a.me(a.snapshots.at(-1));
    const maxLegit = PLAYER.speed * (elapsed + 4 * TICK_DT); // small burst allowance
    expect(end[1] - start[1]).toBeLessThanOrEqual(maxLegit);
    expect(a.snapshots.at(-1).a[a.session.id]).toBeLessThan(60); // most of the flood was dropped
  });

  it('isolates rooms: other rooms never receive this match\'s snapshots', async () => {
    const { a, b } = await startedMatch(server);
    const [c, d] = track(await TestClient.connect(server.url, 'Carol'), await TestClient.connect(server.url, 'Dave'));
    track(a, b);
    const r = await c.call('lobby:create', { mode: 'coop', isPrivate: true });
    await d.call('lobby:join', { code: r.room.code });
    await d.call('lobby:ready', { ready: true });
    await c.call('lobby:start');
    await c.waitFor('match:init');
    await sleep(200);
    for (const s of c.snapshots) {
      const ids = s.p.map((p) => p[0]);
      expect(ids).not.toContain(a.session.id);
      expect(ids).not.toContain(b.session.id);
    }
    // And a client outside any match cannot inject input into someone else's.
    const outsider = track(await TestClient.connect(server.url, 'Eve'))[0];
    outsider.socket.emit('game:input', { seq: 0, mx: 1, my: 0, aim: 0 });
    await sleep(120);
    expect(a.me(a.snapshots.at(-1))[0]).toBe(a.session.id);
  });

  it('competitive spawns players in separate zones; coop shares the base', async () => {
    const comp = await startedMatch(server, 'competitive');
    track(comp.a, comp.b);
    const s = await comp.a.nextSnapshot((x) => x.p.length === 2);
    const dist = Math.hypot(s.p[0][1] - s.p[1][1], s.p[0][2] - s.p[1][2]);
    expect(dist).toBeGreaterThan(500);
    const coop = await startedMatch(server, 'coop');
    track(coop.a, coop.b);
    const c = await coop.a.nextSnapshot((x) => x.p.length === 2);
    expect(Math.hypot(c.p[0][1] - c.p[1][1], c.p[0][2] - c.p[1][2])).toBeLessThan(200);
  });
});

describe('disconnects and reconnection', () => {
  it('a player who loses connection can resume the match with their token', async () => {
    const { a, b } = await startedMatch(server);
    track(a);
    await sendInputs(b, 0, 10, 0, 1);
    await sleep(100);
    const before = b.me(b.snapshots.at(-1));
    const token = b.session.token;
    b.socket.disconnect(); // simulated network drop
    const flagged = await a.nextSnapshot((s) => s.p.find((r) => r[0] === b.session.id)[5] % 2 === 0);
    expect(flagged).toBeTruthy(); // others see connected=false
    const lobby = await a.waitFor('room:state', (s) => s.members.some((m) => !m.connected));
    expect(lobby.members.find((m) => m.name === 'Bobby').connected).toBe(false);

    const b2 = (await TestClient.connect(server.url, undefined, { reconnectToken: token }));
    track(b2);
    expect(b2.session.id).toBe(b.session.id);
    const init = await b2.waitFor('match:init');
    expect(init.you).toBe(b.session.id);
    expect(init.seed).toBe(a.init.seed);
    expect(init.resumeSeq).toBe(10); // client continues numbering after the 10 commands already processed
    const snap = await b2.nextSnapshot();
    const after = b2.me(snap);
    expect([after[1], after[2]]).toEqual([before[1], before[2]]); // position preserved
    expect(after[5] & 1).toBe(1);
    await a.nextSnapshot((s) => s.p.find((r) => r[0] === b.session.id)[5] & 1);
  });

  it('after the grace period an absent player is removed from the match', async () => {
    const { a, b } = await startedMatch(server);
    track(a);
    b.socket.disconnect();
    await sleep(700); // grace is 400ms in tests
    const snap = await a.nextSnapshot();
    expect(snap.p).toHaveLength(1);
    await a.waitFor('match:playerLeft', (p) => p.id === b.session.id);
  });

  it('the last player leaving destroys the room and stops its loop', async () => {
    const { a, b, code } = await startedMatch(server);
    await a.call('lobby:leave');
    await b.call('lobby:leave');
    expect(server.rooms.rooms.has(code)).toBe(false);
    track(a, b);
  });

  it('opening a second tab with the same token replaces the first socket', async () => {
    const [a] = track(await TestClient.connect(server.url, 'Alice'));
    const a2 = (track(await TestClient.connect(server.url, undefined, { reconnectToken: a.session.token })))[0];
    expect(a2.session.id).toBe(a.session.id);
    await a.waitFor('session:replaced');
    expect(server.sessions.get(a.session.id).connected).toBe(true);
  });
});

describe('GameRoom unit', () => {
  const mk = (mode, n = 2) => new GameRoom({
    code: 'TEST22', mode, seed: 42, emit: () => {},
    members: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })),
  });
  it('spawns players on free ground', () => {
    for (const mode of ['coop', 'competitive']) {
      const g = mk(mode, 6);
      for (const p of g.players.values()) expect(g.move.circleBlocked(p.x, p.y, PLAYER.radius)).toBe(false);
    }
  });
  it('moves only through the server tick and caps the number of unprocessed commands', () => {
    const g = mk('coop');
    const p = g.players.get('p0');
    for (let i = 0; i < 50; i++) g.handleInput('p0', { seq: i, mx: 1, my: 0, aim: 0 });
    expect(p.queue.length).toBeLessThanOrEqual(6);
    const x0 = p.x;
    g.tick();
    expect(p.x - x0).toBeCloseTo(PLAYER.speed * TICK_DT * 1, 5); // exactly one step (budget = 1)
  });
  it('never lets players walk into trees or leave the world', () => {
    const g = mk('coop');
    const p = g.players.get('p0');
    let seq = 0;
    for (let t = 0; t < 400; t++) {
      g.handleInput('p0', { seq: seq++, mx: Math.cos(t / 20), my: Math.sin(t / 7), aim: 0 });
      g.tick();
      expect(g.move.circleBlocked(p.x, p.y, PLAYER.radius - 0.01)).toBe(false);
    }
  });
});
