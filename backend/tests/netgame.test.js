import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { startServer, TestClient, startedMatch, sleep } from './helpers.js';
import { RULES, STARTING_RESERVE } from '@zd/shared';

let server;
const clients = [];
beforeAll(async () => { server = await startServer({ resultsLingerMs: 300, gameRules: { firstPrepSeconds: 9999 } }); });
afterAll(async () => { await server.close(); });
afterEach(() => { clients.splice(0).forEach((c) => c.close()); });
const roomOf = (code) => server.rooms.rooms.get(code).game;

describe('gameplay over the wire', () => {
  it('build requests are validated server-side, acked, and broadcast to everyone in the room', async () => {
    const { a, b, code } = await startedMatch(server);
    clients.push(a, b);
    const game = roomOf(code);
    const pa = game.players.get(a.session.id);
    const c = game.buildings.coreOf('coop');
    pa.x = c.x + 150; pa.y = c.y; // standing next to the base (server-side test setup)
    game.poolOf(pa).res.wood = 100;

    const ok = await a.call('game:action', { t: 'build', type: 'wood_wall', tx: 81, ty: 75 });
    expect(ok).toMatchObject({ ok: true });
    const ev = await b.waitFor('match:events', (evs) => evs.some((e) => e.k === 'b+' && e.b.type === 'wood_wall'));
    const built = ev.find((e) => e.k === 'b+').b;
    expect(built).toMatchObject({ tx: 81, ty: 75, team: 'coop', lv: 1, hp: 150 });

    expect((await a.call('game:action', { t: 'build', type: 'wood_wall', tx: 81, ty: 75 })).error).toBe('overlap_building');
    // co-op: a teammate may build from their own bag too (stand them in range first: spawn spots vary)
    const pb = game.players.get(b.session.id);
    pb.x = c.x + 150; pb.y = c.y + 60;
    expect(await b.call('game:action', { t: 'build', type: 'wood_wall', tx: 81, ty: 74 })).toMatchObject({ ok: true }); // (still on the plaza: further out a bush may be in the way)
  });

  it('rejects malformed or hostile actions and non-members', async () => {
    const { a, b } = await startedMatch(server);
    clients.push(a, b);
    for (const bad of [{ t: 'setHealth', value: 1e9 }, { t: 'build', type: 'wood_wall', tx: 1, ty: 1, hp: 1e9 }, { t: 'upgrade', id: -1 }, null, 'x']) {
      expect((await a.call('game:action', bad)).error).toBe('invalid_request');
    }
    const outsider = await TestClient.connect(server.url, 'Eve');
    clients.push(outsider);
    expect((await outsider.call('game:action', { t: 'reload' })).error).toBe('not_in_match');
  });

  it('sends each player their private state (resources, ammo) — and only to them', async () => {
    const { a, b } = await startedMatch(server);
    clients.push(a, b);
    const you = await a.waitFor('match:you');
    expect(you.res).toMatchObject(RULES.startResources);
    expect(you.bag).toMatchObject({ lv: 1 });
    expect(you.owned).toEqual(['pistol', 'bat', 'axe', 'pickaxe']);
    expect(you.mags.pistol).toBe(12);
    expect(you.reserve.pistol).toBe(STARTING_RESERVE.pistol);
    expect(a.init.youState.hp).toBe(100);
    expect(a.init.buildings.some((x) => x.type === 'core')).toBe(true);
    // snapshots carry wave info for the HUD
    const snap = await a.nextSnapshot((s) => !!s.w);
    expect(snap.w).toMatchObject({ n: 1, ph: 0 });
  });

  it('a reconnecting player receives the full current state (buildings, node state)', async () => {
    const { a, b, code } = await startedMatch(server);
    clients.push(a);
    const game = roomOf(code);
    const node = [...game.resources.nodes.values()][0];
    game.resources.hit(game.players.get(a.session.id), { ...node }, 'bat');
    node.hp = 0; node.alive = false; game.removeNodeCollider(node.o);
    const token = b.session.token;
    b.socket.disconnect();
    const b2 = await TestClient.connect(server.url, undefined, { reconnectToken: token });
    clients.push(b2);
    const init = await b2.waitFor('match:init');
    expect(init.nodes.some(([id, hp]) => id === node.o.id && hp === 0)).toBe(true);
    expect(init.buildings.length).toBeGreaterThan(0);
  });

  it('match end: results are broadcast, then the room returns to the lobby for a rematch', async () => {
    const { a, b, code } = await startedMatch(server);
    clients.push(a, b);
    let persisted = null;
    server.rooms.hooks = { onMatchEnd: (r) => { persisted = r; } };
    const game = roomOf(code);
    game.buildings.damage(game.buildings.coreOf('coop'), 1e6, null);
    const end = await a.waitFor('match:end');
    expect(end).toMatchObject({ mode: 'coop', reason: 'core_destroyed', outcome: 'defeat' });
    expect(end.players.map((p) => p.name).sort()).toEqual(['Alice', 'Bobby']);
    await b.waitFor('match:end');
    expect(persisted.reason).toBe('core_destroyed');
    for (let i = 0; i < 30 && server.rooms.rooms.get(code).status !== 'lobby'; i++) await sleep(50);
    expect(server.rooms.rooms.get(code).status).toBe('lobby');
    await sleep(100);
    expect(a.room.status).toBe('lobby');
    expect(a.room.members.every((m) => m.id === a.room.leaderId || !m.ready)).toBe(true);
    // they can start again
    await b.call('lobby:ready', { ready: true });
    expect((await a.call('lobby:start')).ok).toBe(true);
  });

  it('competitive over sockets: separate bases and a winner', async () => {
    const { a, b, code } = await startedMatch(server, 'competitive');
    clients.push(a, b);
    const game = roomOf(code);
    game.combat.damagePlayer(game.players.get(b.session.id), 1e6, a.session.id);
    const end = await a.waitFor('match:end');
    expect(end).toMatchObject({ reason: 'last_standing', winnerId: a.session.id });
    const state = await b.waitFor('match:you', (y) => y.st === 3);
    expect(state.st).toBe(3); // eliminated
  });
});
