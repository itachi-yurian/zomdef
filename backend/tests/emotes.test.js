import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { EMOTES, EMOTE_COOLDOWN, TUNES, canEmote, danceTime, emoteInfo, gestureTime, isDance, lookItem, xpForLevel } from '@zd/shared';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { GameRoom } from '../src/game/GameRoom.js';
import { botMembers } from '../src/game/bots/roster.js';
import { startServer, TestClient } from './helpers.js';
import { makeRoom, P, act, core, idle, place, step, zombieOf } from './gameplay.helpers.js';

const at = (level) => ({ xp: xpForLevel(level) });
const said = (room, id = 'p0') => room.events.filter((e) => e.k === 'emote' && e.p === id).map((e) => e.e);
/** A quiet match: everybody stands by the core and is on this level. */
function quiet(n = 2, level = 100, mode = 'coop', config) {
  const room = makeRoom(mode, n, config, 42, Array.from({ length: n }, () => at(level))), c = mode === 'coop' ? core(room) : null;
  if (c) for (let i = 0; i < n; i++) place(room, i, c.x + 150 + i * 60, c.y);
  idle(room, 60);
  room.events.length = 0;
  return room;
}

describe('the list of emotes', () => {
  it('gestures say how long they take, dances have a tune to dance to', () => {
    for (const e of EMOTES) {
      if (isDance(e)) { expect(TUNES[e.tune], e.id).toBeTruthy(); expect(danceTime(e), e.id).toBeGreaterThan(1); } else expect(gestureTime(e), e.id).toBeGreaterThan(0.5);
      expect(lookItem(e.id), e.id).toMatchObject({ kind: 'emote', name: e.name });
    }
  });
  it('some are there from the first level on, others come with a level, coins or a season', () => {
    expect(EMOTES.filter((e) => canEmote(e.id, 1)).map((e) => e.id)).toEqual(['wave', 'cheer', 'groove']);
    expect([canEmote('robot', 36), canEmote('robot', 37)]).toEqual([false, true]);
    expect([canEmote('popcorn', 100), canEmote('popcorn', 1, ['popcorn'])]).toEqual([false, true]);
    expect([canEmote('sleigh_bells', 100), canEmote('sleigh_bells', 1, ['sleigh_bells'])]).toEqual([false, true]);
    expect([canEmote('nope', 100), canEmote('crown', 100), canEmote('none', 100), canEmote('__proto__', 100)]).toEqual([false, false, false, false]);
  });
});

describe('emotes in a match', () => {
  it('everybody sees who does what, until they move', () => {
    const room = quiet();
    expect(room.emote('p0', 'groove', []).ok).toBe(true);
    idle(room, 200); // (a dance goes on)
    expect(room.emotes.netState()).toEqual({ p0: 'groove' });
    expect(room.initPayload('p1').emotes).toEqual({ p0: 'groove' });
    step(room, 'p0', { mx: 1 });
    idle(room, 1);
    expect(said(room)).toEqual(['groove', null]);
    expect(room.emotes.netState()).toEqual({});
  });

  it('a gesture is over by itself, without a word', () => {
    const room = quiet();
    expect(room.emote('p0', 'wave', []).ok).toBe(true);
    idle(room, Math.ceil(gestureTime(emoteInfo('wave')) * 20) + 1);
    expect(room.emotes.netState()).toEqual({});
    expect(said(room)).toEqual(['wave']);
  });

  it('shooting, using something, dashing, being hurt or going down ends it; opening the bag does not', () => {
    const start = (room) => { expect(room.emote('p0', 'groove', []).ok).toBe(true); idle(room, 20); room.events.length = 0; };
    for (const cmd of [{ fire: true }, { use: true }, { dash: true, mx: 1 }]) {
      const room = quiet();
      start(room);
      step(room, 'p0', cmd);
      idle(room, 2);
      expect(said(room), JSON.stringify(cmd)).toEqual([null]);
    }
    for (const a of [{ t: 'weapon', w: 'axe' }, { t: 'reload' }]) {
      const room = quiet();
      start(room);
      act(room, 0, a);
      idle(room, 1);
      expect(said(room), a.t).toEqual([null]);
    }
    const room = quiet();
    start(room);
    const z = zombieOf(room, 'walker', P(room).x + 22, P(room).y);
    idle(room, 60);
    expect(z && P(room).lastHurt > -Infinity).toBe(true);
    expect(said(room)[0]).toBe(null);
    const still = quiet();
    start(still);
    act(still, 0, { t: 'bag' });
    idle(still, 5);
    expect(said(still)).toEqual([]);
  });

  it('not one that is not yours, not while running, and not all the time', () => {
    const room = quiet(2, 5);
    expect(room.emote('p0', 'robot', [])).toEqual({ ok: false, error: 'locked' });
    expect(room.emote('p0', 'popcorn', [])).toEqual({ ok: false, error: 'locked' });
    expect(room.emote('p0', 'nope', [])).toEqual({ ok: false, error: 'unknown_item' });
    expect(room.emote('p0', 'crown', [])).toEqual({ ok: false, error: 'unknown_item' });
    expect(room.emote('nobody', 'wave', [])).toEqual({ ok: false, error: 'not_in_match' });
    step(room, 'p0', { mx: 1 });
    expect(room.emote('p0', 'wave', []).ok).toBe(true); // (the message comes before they stand still: the next tick decides)
    step(room, 'p0', { mx: 1 });
    expect(said(room)).toEqual(['wave', null]);
    expect(room.emote('p0', 'wave', [])).toEqual({ ok: false, error: 'too_fast' });
    idle(room, Math.ceil(EMOTE_COOLDOWN * 20));
    expect(room.emote('p0', 'popcorn', ['popcorn']).ok).toBe(true);
    expect(room.emote('p0', null, []).ok).toBe(true);
    P(room).state = 1; // down
    expect(room.emote('p0', 'wave', [])).toEqual({ ok: false, error: 'not_now' });
  });

  it('nobody dances in a car', () => {
    const room = quiet();
    P(room).riding = { id: 'v1' };
    expect(room.emote('p0', 'groove', [])).toEqual({ ok: false, error: 'not_now' });
  });
});

describe('bots have fun, too', () => {
  function match(level = 30) {
    const events = [], room = new GameRoom({
      code: 'DANCE2', mode: 'coop', seed: 5, config: { firstPrepSeconds: 9999, prepSeconds: 9999, ease: {} },
      members: [{ id: 'p0', name: 'P0', ...at(level) }, ...botMembers('DANCE2', 3, 5)], emit: (ev, d) => { if (ev === 'match:events') events.push(...d); }, emitTo: () => {},
    });
    return Object.assign(room, { events });
  }

  it('friends who have time dance along, and stop when it is over', () => {
    const room = match(), me = room.players.get('p0'), bots = [...room.players.values()].filter((p) => p.bot);
    idle(room, 40);
    bots.forEach((b, i) => { b.x = me.x + 60 * Math.cos(i * 2); b.y = me.y + 60 * Math.sin(i * 2); });
    expect(room.emote('p0', 'groove', []).ok).toBe(true);
    idle(room, 60);
    const dancing = bots.filter((b) => b.emote?.id === 'groove');
    expect(dancing.length).toBeGreaterThan(0);
    const [d] = dancing, { x, y } = d;
    idle(room, 40);
    expect(Math.hypot(d.x - x, d.y - y)).toBeLessThan(6); // (they stay where they are)
    for (let i = 0; i < 100; i++) step(room, 'p0', { mx: i % 20 < 10 ? 1 : -1 });
    expect(bots.some((b) => b.emote?.id === 'groove')).toBe(false);
    expect(room.events.filter((e) => e.k === 'emote' && e.p === d.id).map((e) => e.e)).toEqual(['groove', null]);
  });

  it('a zombie nearby is more important', () => {
    const room = match(), me = room.players.get('p0'), bots = [...room.players.values()].filter((p) => p.bot);
    idle(room, 40);
    bots.forEach((b, i) => { b.x = me.x + 60 + i * 30; b.y = me.y; });
    room.emote('p0', 'groove', []);
    idle(room, 50);
    zombieOf(room, 'walker', me.x + 260, me.y);
    idle(room, 30);
    expect(bots.some((b) => b.emote)).toBe(false);
  });

  it('they are glad when a wave is over', () => {
    let glad = 0;
    for (let seed = 1; seed < 6; seed++) {
      const room = match();
      idle(room, 20);
      const w = room.waves.get(room.players.get('p0').team);
      w.wave = 1; w.phase = 'active'; w.end();
      idle(room, 60);
      glad += room.events.filter((e) => e.k === 'emote' && e.e).length;
    }
    expect(glad).toBeGreaterThan(0);
  });
});

describe('emotes over the network', () => {
  let server;
  const tokens = new ProgressTokens('dance-secret'), clients = [];
  const join = async (name, progress) => { const c = await TestClient.connect(server.url, name, { progress }); clients.push(c); return c; };
  beforeAll(async () => { server = await startServer({ progressSecret: 'dance-secret', gameRules: { firstPrepSeconds: 9999 } }); });
  afterAll(async () => { await server.close(); });
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });

  it('a bought dance reaches everybody; one that was never bought, or nonsense, nobody', async () => {
    const a = await join('Ann', tokens.sign(xpForLevel(6), 0, 700)), b = await join('Ben');
    expect((await a.call('shop:buy', { id: 'popcorn' }))).toMatchObject({ ok: true, coins: a.session.coins - 400 });
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect(await a.call('game:emote', { id: 'wave' })).toEqual({ ok: false, error: 'not_in_match' });
    await b.call('lobby:join', { code: room.code });
    await b.call('lobby:ready', { ready: true });
    await a.call('lobby:start');
    await Promise.all([a.waitFor('match:init'), b.waitFor('match:init')]);
    expect(a.init).toMatchObject({ emotes: {}, trade: true });
    expect(await b.call('game:emote', { id: 'popcorn' })).toEqual({ ok: false, error: 'locked' });
    for (const bad of [{}, { id: 5 }, { id: 'groove', x: 1 }]) expect((await a.call('game:emote', bad)).error).toBe('invalid_request');
    expect(await a.call('game:emote', { id: 'popcorn' })).toEqual({ ok: true });
    const evs = await b.waitFor('match:events', (list) => list.some((e) => e.k === 'emote'));
    expect(evs.find((e) => e.k === 'emote')).toMatchObject({ p: a.session.id, e: 'popcorn' });
  });
});
