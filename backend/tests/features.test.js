import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { ZOMBIES, WEAPONS, PLAYER, QUICK_CHAT, PERKS, isNameAllowed, sanitizeLook, levelForXp, waveSpec, WAVE_ORDER, UNLOCK } from '@zd/shared';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { makeRoom, P, run, idle, place, core, act, zombieOf } from './gameplay.helpers.js';
import { startServer, startedMatch, TestClient, sleep } from './helpers.js';

const open = (room, dx = 140, dy = 0) => { const c = core(room); return { x: c.x + dx, y: c.y + dy }; };

describe('new zombies', () => {
  it('a shielder takes much less damage from the front than from behind; explosions ignore the shield', () => {
    const room = makeRoom('coop', 1);
    const { x, y } = open(room);
    const z = zombieOf(room, 'shielder', x, y);
    z.aim = 0; // facing +x
    const front = z.hp; room.combat.damageZombie(z, 40, 'p0', 0); const fromFront = front - z.hp;
    const back = z.hp; room.combat.damageZombie(z, 40, 'p0', Math.PI); const fromBack = back - z.hp;
    expect(fromFront).toBeCloseTo(40 * ZOMBIES.shielder.shield.mult);
    expect(fromBack).toBe(40);
    const before = z.hp; room.combat.damageZombie(z, 40, 'p0'); // no direction = blast / trap
    expect(before - z.hp).toBe(40);
  });
  it('a splitter bursts into crawlers that count towards the wave', () => {
    const room = makeRoom('coop', 1);
    const { x, y } = open(room);
    const z = zombieOf(room, 'splitter', x, y);
    const n = room.zombies.size;
    room.combat.damageZombie(z, 1e6, 'p0');
    const crawlers = [...room.zombies.values()].filter((q) => q.type === 'crawler');
    expect(crawlers.length).toBe(ZOMBIES.splitter.split.count);
    expect(room.zombies.size).toBe(n - 1 + crawlers.length);
    expect(room.teamCount.get('coop')).toBe(room.zombies.size);
  });
  it('crawlers are fast and fragile; waves add the new types in later waves only', () => {
    expect(ZOMBIES.crawler.speed).toBeGreaterThan(ZOMBIES.runner.speed);
    expect(ZOMBIES.crawler.hp).toBeLessThan(ZOMBIES.walker.hp);
    for (const [type, from] of Object.entries(UNLOCK)) {
      if (from <= 1) continue;
      expect(waveSpec(from - 1).counts[type] ?? 0).toBe(0);
      expect(waveSpec(from + 2).counts[type]).toBeGreaterThan(0);
    }
    const room = makeRoom('coop', 1);
    const wm = room.waves.get('coop');
    expect(wm.info().c.length).toBe(WAVE_ORDER.length);
  });
});

describe('new weapons', () => {
  const buy = (room, item) => { const p = P(room); p.giveWeapon(item); p.reserve[WEAPONS[item].ammo] = 20; act(room, 0, { t: 'weapon', w: item }); idle(room, 6); };
  it('crossbow bolts pierce through several zombies in a line', () => {
    const room = makeRoom('coop', 1);
    const { x, y } = open(room, 120, 60);
    place(room, 0, x, y);
    buy(room, 'crossbow');
    const line = [0, 1, 2].map((i) => { const z = zombieOf(room, 'walker', x + 60 + i * 30, y); z.hp = z.maxHp = 1000; return z; });
    run(room, 1, 'p0', { aim: 0, fire: true });
    run(room, 12, 'p0', { aim: 0 });
    for (const z of line) expect(z.hp).toBeLessThan(1000);
  });
  it('a grenade explodes on contact and damages every zombie around it', () => {
    const room = makeRoom('coop', 1);
    const { x, y } = open(room, 120, 60);
    place(room, 0, x, y);
    buy(room, 'grenade');
    const group = [[100, 0], [120, 30], [125, -30]].map(([dx, dy]) => { const z = zombieOf(room, 'brute', x + dx, y + dy); z.aim = Math.PI; return z; });
    run(room, 1, 'p0', { aim: 0, fire: true });
    run(room, 15, 'p0', { aim: 0 });
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'boom')).toBe(true);
    for (const z of group) expect(z.hp).toBeLessThan(z.maxHp);
  });
});

describe('perks', () => {
  it('every survivor is offered 3 perks after a cleared wave and can pick one of them only', () => {
    const room = makeRoom('coop', 2);
    const wm = room.waves.get('coop');
    wm.wave = 4; wm.start(); wm.queue = []; idle(room, 2); // wave 5 is a boss wave: abilities come after it
    expect(wm.wave).toBe(5);
    for (const z of [...room.zombies.values()]) room.removeZombie(z, false);
    idle(room, 2);
    const p = P(room);
    expect(p.perkOffer).toHaveLength(3);
    expect(p.perkPending).toBe(1);
    expect(act(room, 0, { t: 'perk', id: 'not_a_perk' }).ok).toBe(false);
    const notOffered = Object.keys(PERKS).find((id) => !p.perkOffer.includes(id));
    expect(act(room, 0, { t: 'perk', id: notOffered }).ok).toBe(false);
    expect(act(room, 0, { t: 'perk', id: p.perkOffer[0] }).ok).toBe(true);
    expect(p.perkOffer).toBe(null);
    expect(Object.values(p.perks)).toEqual([1]);
  });
  it('perks change the numbers: tough raises max HP, regen heals after a while', () => {
    const room = makeRoom('coop', 1);
    const p = P(room);
    const hp = p.maxHealth;
    p.addPerk('tough');
    expect(p.maxHealth).toBe(Math.round(hp * 1.2));
    p.addPerk('regen');
    room.combat.damagePlayer(p, 50, null);
    const hurt = p.health;
    idle(room, 20); // 1 s: too soon
    expect(p.health).toBe(hurt);
    idle(room, 60);
    expect(p.health).toBeGreaterThan(hurt);
  });
});

describe('player collision', () => {
  it('two players standing on each other are pushed apart, but never through walls', () => {
    const room = makeRoom('coop', 2);
    const { x, y } = open(room, 140, 80);
    place(room, 0, x, y); place(room, 1, x + 3, y);
    idle(room, 20);
    const d = Math.hypot(P(room, 0).x - P(room, 1).x, P(room, 0).y - P(room, 1).y);
    expect(d).toBeGreaterThanOrEqual(PLAYER.radius * 2 - 0.5);
  });
  it('walking into another player does not pass through them', () => {
    const room = makeRoom('coop', 2);
    const c = core(room);
    const clear = (yy) => { for (let xx = c.x + 40; xx < c.x + 320; xx += 8) if (room.move.circleBlocked(xx, yy, 30)) return false; return true; };
    let y = c.y + 80;
    for (let dy = 60; dy < 400 && !clear(y); dy += 10) y = c.y + (dy % 20 ? dy : -dy);
    const x = c.x + 60;
    place(room, 0, x, y); place(room, 1, x + 60, y);
    run(room, 40, 'p0', { mx: 1 });
    expect(P(room, 0).x).toBeLessThan(P(room, 1).x);
  });
  it('downed players can be stood on (to revive them)', () => {
    const room = makeRoom('coop', 2);
    const { x, y } = open(room, 140, 80);
    place(room, 0, x, y); place(room, 1, x + 2, y);
    room.combat.damagePlayer(P(room, 1), 1e6, null);
    idle(room, 5);
    expect(Math.abs(P(room, 1).x - (x + 2))).toBeLessThan(0.01);
  });
});

describe('quick chat', () => {
  it('broadcasts a canned message index and limits how fast one player can send', () => {
    const room = makeRoom('coop', 2);
    expect(room.chat('p0', 2).ok).toBe(true);
    expect(room.chat('p0', 3).ok).toBe(false); // cooldown
    expect(room.chat('p0', QUICK_CHAT.length).ok).toBe(false);
    idle(room, 30);
    expect(room.chat('p0', 3).ok).toBe(true);
    idle(room, 1);
    expect(room.events.filter((e) => e.k === 'chat').map((e) => [e.p, e.i])).toEqual([['p0', 2], ['p0', 3]]);
  });
});

describe('name filter', () => {
  it('blocks rude names, including look-alike spellings, and keeps normal ones', () => {
    for (const n of ['fuck', 'F_u_u_c_k', '5h1t', 'big ass', 'b1tch', 'N4zi']) expect(isNameAllowed(n), n).toBe(false);
    for (const n of ['Alice', 'Bobby', 'Assassin', 'Classic', 'Peacock', 'Sniper 42', 'Grape', 'Bass']) expect(isNameAllowed(n), n).toBe(true);
  });
});

describe('looks and progress tokens', () => {
  it('locked looks fall back to the default', () => {
    expect(sanitizeLook({ hat: 'crown', color: 'teal', skin: 'gold' }, 3)).toEqual({ hat: 'none', color: 'teal', skin: 'none', pet: 'none' });
    expect(sanitizeLook({ hat: 'crown', color: 'nope', skin: 'gold', pet: 'none' }, 30)).toEqual({ hat: 'crown', color: 'auto', skin: 'gold', pet: 'none' });
    expect(sanitizeLook({ pet: 'drone' }, 30).pet).toBe('none'); // pets are bought (see petshop.test.js)
    expect(sanitizeLook({ pet: 'drone' }, 1, 0, ['drone']).pet).toBe('drone');
  });
  it('progress tokens round-trip and reject tampering or another secret', () => {
    const t = new ProgressTokens('secret-a');
    const tok = t.sign(1234);
    expect(t.verify(tok)).toBe(1234);
    const [body, sig] = tok.split('.');
    const forged = Buffer.from(JSON.stringify({ v: 1, xp: 999999, iat: 1 })).toString('base64url');
    expect(t.verify(`${forged}.${sig}`)).toBe(null);
    expect(t.verify(`${body}.${sig}x`)).toBe(null);
    expect(new ProgressTokens('secret-b').verify(tok)).toBe(null);
    expect(t.verify('garbage')).toBe(null);
  });
});

describe('over the wire', () => {
  let server;
  const clients = [];
  beforeAll(async () => { server = await startServer({ progressSecret: 'test-secret', resultsLingerMs: 200 }); });
  afterAll(async () => { await server.close(); });
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });

  it('rejects rude names with name_not_allowed', async () => {
    await expect(TestClient.connect(server.url, 'Sh1t Head')).rejects.toThrow('name_not_allowed');
  });
  it('guests earn xp at match end and keep it with the signed token; looks are level-checked', async () => {
    const tokens = new ProgressTokens('test-secret');
    const { a, b, code } = await startedMatch(server);
    clients.push(a, b);
    expect(a.session.level).toBe(1);
    const game = server.rooms.rooms.get(code).game;
    game.players.get(a.session.id).xpEarned = 3200;
    game.buildings.damage(game.buildings.coreOf('coop'), 1e6, null);
    const prog = await a.waitFor('progress');
    expect(prog.xp).toBe(3200);
    expect(prog.level).toBe(levelForXp(3200));
    expect(tokens.verify(prog.token)).toBe(3200);
    expect(prog.unlocked.length).toBeGreaterThan(0);

    // A new connection with that token starts at the same level and may wear level-4 items, not level-18 ones.
    const c = await TestClient.connect(server.url, 'Carol', { progress: prog.token });
    clients.push(c);
    expect(c.session.xp).toBe(3200);
    const r = await c.call('look:set', { hat: 'bandana', color: 'teal', skin: 'gold' });
    expect(r.look).toEqual({ hat: 'bandana', color: 'teal', skin: 'none', pet: 'none' });
    // A forged token is ignored.
    const d = await TestClient.connect(server.url, 'Dave', { progress: 'eyJ2IjoxLCJ4cCI6OTk5OTk5fQ.bad' });
    clients.push(d);
    expect(d.session.xp).toBe(0);
  });
  it('quick chat reaches everyone in the match', async () => {
    const { a, b } = await startedMatch(server);
    clients.push(a, b);
    expect((await a.call('game:chat', { i: 0 })).ok).toBe(true);
    const evs = await b.waitFor('match:events', (list) => list.some((e) => e.k === 'chat'));
    expect(evs.find((e) => e.k === 'chat')).toMatchObject({ p: a.session.id, i: 0 });
    await sleep(10);
  });
  it('the chosen look reaches the match', async () => {
    const a = await TestClient.connect(server.url, 'Erin', { progress: new ProgressTokens('test-secret').sign(250000) });
    clients.push(a);
    await a.call('look:set', { hat: 'crown', color: 'navy', skin: 'neon' });
    await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    await a.call('lobby:start');
    const init = await a.waitFor('match:init');
    expect(init.players[0]).toMatchObject({ hat: 'crown', skin: 'neon', color: '#3d5afe' });
  });
});
