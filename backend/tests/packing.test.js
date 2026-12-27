import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { Packer, Unpacker, Crowd, botRoster, xpForLevel } from '@zd/shared';
import { GameRoom } from '../src/game/GameRoom.js';
import { startServer, TestClient, sleep } from './helpers.js';

const wire = (v) => JSON.parse(JSON.stringify(v)); // the way it arrives
/** What a page ends up with: everything as it was, only that the last commands of the others are left out. */
const whole = (snap, me) => wire({ ...snap, a: { [me]: snap.a[me] } });
/** Exactly the same? (Quicker than expect(), which is only asked to show the difference.) */
function same(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = Object.keys(a);
  return x.length === Object.keys(b).length && x.every((k) => k in b && same(a[k], b[k]));
}
const check = (got, want, at) => { if (!same(got, want)) expect({ at, got }).toEqual({ at, got: want }); };

describe('whole matches, packed and written out side by side', () => {
  /** A match of computer players, everybody's updates packed, sent, unpacked and compared with what would have been written out. */
  function play(mode, { n = 4, seconds = 60, level = 30, seed = 5, ...opts } = {}) {
    const crowd = new Crowd(), lines = new Map(), sum = { updates: 0, old: 0, now: 0, events: 0, you: 0 };
    const emitTo = (id, ev, payload, events) => {
      if (ev !== 'match:snapshot' && ev !== 'match:you') return;
      if (!lines.has(id)) lines.set(id, { server: new Packer(id, crowd), page: new Unpacker(), you: undefined });
      const l = lines.get(id);
      sum.old += JSON.stringify([ev, payload]).length + (events ? JSON.stringify(['match:events', events]).length : 0);
      if (ev === 'match:you') {
        const by = l.server.you(payload);
        if (by) { l.you = l.page.you(wire(by)); sum.now += JSON.stringify(['y', by]).length; }
        sum.you++;
        check(l.you, wire(payload), `${mode} ${id} own state`);
        return;
      }
      const m = l.server.update(payload, events), got = m && l.page.update(...wire(m));
      sum.updates++; sum.events += events?.length ?? 0; sum.now += JSON.stringify(['u', ...(m ?? [])]).length;
      check(got?.snap, whole(payload, id), `${mode} ${id} step ${payload.t}`);
      check(got.events, events && wire(events), `${mode} ${id} events of step ${payload.t}`);
    };
    const members = botRoster(`PACK${seed}`, n).map((b) => ({ ...b, bot: true, xp: xpForLevel(level) }));
    if (opts.tutorial) members.splice(0, n, { id: 'me', name: 'Me' });
    const room = new GameRoom({ code: 'PACK22', mode, seed, members, emit: () => {}, emitTo, ...opts });
    // Computer players are sent nothing. Here they count as people while the updates are made, so there is a view of everybody.
    const cast = room._broadcast.bind(room), bots = [...room.players.values()].filter((p) => p.bot);
    room._broadcast = () => { for (const p of bots) p.bot = false; cast(); for (const p of bots) p.bot = true; };
    for (let i = 0; i < seconds * 20 && !room.over; i++) room.tick();
    return { ...sum, room, views: lines.size };
  }

  it('are the same in every mode, and take a small part of the room', () => {
    for (const [mode, opts] of [
      ['coop', { big: true, stage: 10, theme: 'snow' }], ['homes', { big: true, stage: 5 }], ['competitive', { big: true, n: 5 }], ['brawl', { n: 8, theme: 'desert', seconds: 45 }],
      ['bomb', { n: 10, theme: 'city', seconds: 45 }], ['coop', { n: 1, tutorial: true, seconds: 20 }], ['coop', { n: 6, big: true, stage: 30, theme: 'volcano', level: 70, seconds: 45 }],
    ]) {
      const m = play(mode, opts);
      expect(m.views, mode).toBe(opts.n ?? 4);
      expect(m.updates, mode).toBeGreaterThan(300);
      expect(m.now * 6, `${mode}: ${m.old} -> ${m.now}`).toBeLessThan(m.old);
    }
  });
});

describe('over the network', () => {
  let server, told;
  const clients = [];
  const connect = async (name, auth) => { const c = await TestClient.connect(server.url, name, auth); c.raw = []; c.socket.onAny((ev, ...m) => c.raw.push([ev, ...m])); clients.push(c); return c; };
  const kinds = (c) => new Set(c.raw.map(([ev]) => ev));
  const heard = (c, ev) => c.events.filter(([e]) => e === ev).map(([, p]) => p);
  beforeAll(async () => {
    server = await startServer();
    const tell = server.rooms._tell.bind(server.rooms); // everything a player is told, the way it would be written out
    server.rooms._tell = (s, ev, payload, events) => { told.push([s.id, ev, wire(payload), events ? wire(events) : null]); tell(s, ev, payload, events); };
  });
  afterAll(() => server.close());
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); vi.restoreAllMocks(); });

  /** Two people in a match who walk about and shoot. */
  async function match(auth = [{}, {}], mode = 'coop') {
    told = [];
    const a = await connect('Alice', auth[0]), b = await connect('Bobby', auth[1]);
    const { room } = await a.call('lobby:create', { mode, isPrivate: true });
    await b.call('lobby:join', { code: room.code });
    await b.call('lobby:ready', { ready: true });
    expect((await a.call('lobby:start')).ok).toBe(true);
    await Promise.all([a, b].map((c) => c.waitFor('match:init')));
    return { a, b, game: server.rooms.rooms.get(room.code).game };
  }
  const walk = async (list, ms) => {
    for (let i = 0; i < ms / 50; i++) {
      for (const c of list) { c.seq = (c.seq ?? -1) + 1; c.socket.emit('game:input', { seq: c.seq, mx: Math.sin(i / 9), my: 1, aim: Math.sin(i / 5) * 3, fire: i % 20 < 10 }); }
      await sleep(50);
    }
  };
  /** Everything this page was told since `from`, compared with what the server meant to say. */
  function compare(c, from = 0) {
    const id = c.session.id, mine = told.filter(([to]) => to === id), first = mine.findIndex(([, ev, p]) => ev === 'match:snapshot' && p.t >= from);
    const want = mine.slice(first), snaps = heard(c, 'match:snapshot').filter((s) => s.t >= from), wanted = want.filter(([, ev]) => ev === 'match:snapshot').map(([, , p]) => p).slice(0, snaps.length);
    expect(snaps.length).toBeGreaterThan(10);
    snaps.forEach((s, i) => check(whole(s, id), whole(wanted[i], id), `step ${s.t}`));
    return { snaps, want };
  }

  it('a page from before and a page of now play in one match and see the same', async () => {
    const { a, b, game } = await match([{}, { pack: undefined }]);
    await walk([a, b], 1500);
    for (let i = 0; i < 6; i++) { for (const p of game.players.values()) p.dirty = true; await sleep(50); } // (their state is told again, although nothing in it is new)
    a.close(); b.close();
    const now = kinds(a), old = kinds(b);
    expect([now.has('u'), now.has('y'), now.has('match:snapshot'), now.has('match:events'), now.has('match:you')]).toEqual([true, true, false, false, false]);
    expect([old.has('u'), old.has('y'), old.has('match:snapshot'), old.has('match:events'), old.has('match:you')]).toEqual([false, false, true, true, true]);
    for (const c of [a, b]) {
      const { want } = compare(c), steps = heard(c, 'match:snapshot').length;
      const events = want.filter(([, ev]) => ev === 'match:snapshot').slice(0, steps).flatMap(([, , , e]) => (e ? [e] : [])), you = want.filter(([, ev]) => ev === 'match:you').map(([, , p]) => p);
      expect(events.flat().some((e) => e.f === 'shot')).toBe(true);
      expect(heard(c, 'match:events').slice(0, events.length)).toEqual(events); // once each, in the same steps
      const news = (l) => l.filter((s, i) => !i || !same(s, l[i - 1])), states = news(heard(c, 'match:you')); // (a page of now isn't told the same twice)
      expect(states.length).toBeGreaterThan(3);
      expect(states).toEqual(news(you).slice(0, states.length));
    }
    expect(a.raw.filter(([ev, by]) => ev === 'y' && !Object.keys(by).length)).toEqual([]); // (nothing new: nothing is sent)
    expect(heard(b, 'match:snapshot').at(-1).a).toHaveProperty(a.session.id); // (written out as ever)
    // the order within a step stays: what happened, then where everybody is
    const at = a.events.findIndex(([e]) => e === 'match:events');
    expect(a.events[at + 1][0]).toBe('match:snapshot');
    const size = (c) => c.raw.filter(([ev]) => /^(u|y|match:(snapshot|events|you))$/.test(ev)).reduce((n, m) => n + JSON.stringify(m).length, 0) / heard(c, 'match:snapshot').length;
    expect(size(a) * 4).toBeLessThan(size(b));
  });

  it('whoever comes back starts anew, on the same page or on another', async () => {
    const { a, b, game } = await match();
    await walk([a, b], 600);
    a.socket.disconnect();
    await sleep(150); // (the others go on)
    a.socket.auth = { ...a.socket.auth, reconnectToken: a.session.token };
    a.init = null;
    a.socket.connect();
    await vi.waitFor(() => expect(a.init).not.toBeNull());
    const from = game.tick_n + 1;
    await walk([a, b], 700);
    expect(a.unpacker.lost).toBe(false);
    compare(a, from);
    const c = await connect('Alice', { reconnectToken: a.session.token }); // a refresh: the page has forgotten everything
    expect(c.session.id).toBe(a.session.id);
    await c.waitFor('match:init');
    const again = game.tick_n + 1;
    c.seq = a.seq;
    await walk([c, b], 700);
    compare(c, again);
    compare(b);
    expect((await c.waitFor('match:you')).res).toBeTruthy(); // all of it, not just what is new
  });

  it('a page that has lost the thread asks for a new start, but not over and over', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { a, b, game } = await match();
    a.socket.emit('match:again'); b.socket.emit('match:again'); // (nothing was wrong: that does no harm either)
    await walk([a, b], 500);
    a.unpacker.update('?!'); // something went wrong
    const n = a.snapshots.length;
    await walk([a, b], 300);
    expect(a.unpacker.lost).toBe(true);
    expect(a.snapshots.length).toBe(n); // rather nothing than something wrong
    const from = game.tick_n + 1;
    a.socket.emit('match:again');
    await walk([a, b], 700);
    expect(a.unpacker.lost).toBe(false);
    compare(a, from + 2);
    compare(b, from);
    for (let i = 0; i < 20; i++) a.socket.emit('match:again');
    await walk([a, b], 300);
    expect(heard(a, 'match:init').length).toBeLessThanOrEqual(5);
    expect(heard(b, 'match:init').length).toBe(2);
    const c = await connect('Carol');
    c.socket.emit('match:again'); // (in no match at all)
    expect((await c.call('lobby:list')).ok).toBe(true);
    expect(heard(c, 'match:init')).toEqual([]);
  });

  it('what can not be packed goes written out, once, and then it goes on', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { a, b, game } = await match();
    await walk([a, b], 400);
    const p = game.players.get(b.session.id), row = p.toNet.bind(p), odd = [];
    p.toNet = () => { const r = row(); if (game.tick_n % 7 === 0) { r[1] += 0.0123; odd.push(game.tick_n); game.event({ k: 'night', on: true }); } return r; };
    const from = game.tick_n + 1;
    await walk([a, b], 1200);
    p.toNet = row;
    await walk([a, b], 300);
    const { snaps } = compare(a, from);
    compare(b, from);
    expect(odd.length).toBeGreaterThan(2);
    const out = a.raw.filter(([ev]) => ev === 'match:snapshot').map(([, s]) => s.t);
    expect(out).toEqual([...new Set(odd)].slice(0, out.length));
    expect(out.length).toBeGreaterThan(1);
    expect(snaps.map((s) => s.t)).toEqual(snaps.map((_, i) => snaps[0].t + i)); // every step, each once
    const events = told.filter(([to, ev, s, e]) => to === a.session.id && ev === 'match:snapshot' && e && s.t <= snaps.at(-1).t).map(([, , , e]) => e);
    expect(heard(a, 'match:events').slice(0, events.length)).toEqual(events);
    expect(console.warn.mock.calls.filter(([m]) => /can't be packed/.test(m)).length).toBeLessThanOrEqual(2); // (said once for each of them)
  });
});
