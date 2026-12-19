import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startServer, TestClient, sleep } from './helpers.js';

let server;
beforeAll(async () => { server = await startServer({ gameRules: { firstPrepSeconds: 0.5 }, resultsLingerMs: 100 }); });
afterAll(async () => { await server.close(); });

describe('load: a full 6-player co-op room over real sockets', () => {
  it('keeps the tick rate, streams snapshots to everyone and survives hostile spam', async () => {
    const names = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];
    const clients = [];
    for (const n of names) clients.push(await TestClient.connect(server.url, n));
    const created = await clients[0].call('lobby:create', { mode: 'coop', isPrivate: true });
    for (const c of clients.slice(1)) { await c.call('lobby:join', { code: created.room.code }); await c.call('lobby:ready', { ready: true }); }
    expect((await clients[0].call('lobby:start')).ok).toBe(true);
    await Promise.all(clients.map((c) => c.waitFor('match:init')));
    const game = server.rooms.rooms.get(created.room.code).game;
    for (const p of game.players.values()) p.invuln = 9999; // keep everyone alive for the measurement

    // every client sends 20 inputs/s (random walk + firing); one also spams invalid/oversized junk
    let seq = 0;
    const timers = clients.map((c, i) => setInterval(() => {
      c.socket.volatile.emit('game:input', { seq: ++seq, mx: Math.sin(seq / 7 + i), my: Math.cos(seq / 9 + i), aim: (seq / 10) % 6, fire: seq % 3 === 0 });
    }, 50));
    const spam = setInterval(() => { clients[5].socket.emit('game:input', { seq: 'x', mx: 99 }); clients[5].socket.emit('game:action', { t: 'nope' }); }, 5);

    const t0 = performance.now();
    const ticks0 = game.tick_n;
    const snaps0 = clients.map((c) => c.snapshots.length);
    await sleep(4000);
    const secs = (performance.now() - t0) / 1000;
    timers.forEach(clearInterval); clearInterval(spam);

    const tickRate = (game.tick_n - ticks0) / secs;
    expect(tickRate).toBeGreaterThan(17); // target 20 Hz
    for (let i = 0; i < clients.length; i++) expect((clients[i].snapshots.length - snaps0[i]) / secs).toBeGreaterThan(15);
    expect(game.zombies.size).toBeGreaterThan(0); // the wave is running
    expect(server.rooms.stats().rooms).toBe(1);
    clients.forEach((c) => c.close());
  }, 20000);
});
