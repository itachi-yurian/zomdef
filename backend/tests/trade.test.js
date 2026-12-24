import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { AMMO, BAG, GEAR, GOODS, MODE_RULES, RES, TRADE, TRADE_MODES, WEAPONS, goodsOf, goodsWorth, slotsUsed, createRng } from '@zd/shared';
import { tradeSchema } from '@zd/shared/schemas';
import { GameRoom } from '../src/game/GameRoom.js';
import { botMembers } from '../src/game/bots/roster.js';
import { startServer, startedMatch, sleep } from './helpers.js';
import { P, act, core, idle, place } from './gameplay.helpers.js';

/** A quiet co-op match with everybody next to each other. `sent`: what the server told whom about trading. */
function match(n = 2, mode = 'coop', bots = 0) {
  const events = [], sent = [];
  const room = new GameRoom({
    code: 'TRADE2', mode, seed: 7, config: { firstPrepSeconds: 9999, prepSeconds: 9999, ease: {} },
    members: [...Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), ...botMembers('TRADE2', bots, 7)],
    emit: (ev, d) => { if (ev === 'match:events') events.push(...d); }, emitTo: (id, ev, d) => { if (ev === 'match:trade') sent.push([id, d]); },
  });
  const c = mode === 'coop' ? core(room) : P(room), x = c.x + (mode === 'coop' ? 150 : 0);
  for (let i = 0; i < n; i++) place(room, i, x + i * 50, c.y);
  idle(room, 5);
  /** The last thing player `i` heard about the trade. */
  const last = (i) => sent.filter((s) => s[0] === `p${i}`).at(-1)?.[1];
  const say = (i, d) => room.trade(`p${i}`, d);
  const put = (i, side, good, k) => say(i, { t: 'set', side, good, n: k });
  const yes = (i, on = true) => say(i, { t: 'ok', rev: last(i).rev, on });
  return Object.assign(room, { events, sent, last, say, put, yes });
}
/** ...in which the first two have agreed to trade, and have something to give. */
function deal(...args) {
  const room = match(...args), a = P(room, 0), b = P(room, 1);
  Object.assign(room.poolOf(a).res, { wood: 60, stone: 20, iron: 10, gold: 4 });
  Object.assign(room.poolOf(b).res, { wood: 10, stone: 80, iron: 0, gold: 0 });
  a.reserve.pistol = 48; b.reserve.pistol = 12;
  a.gear.antidote = 1; b.gear.antidote = 0;
  expect(room.say(0, { t: 'ask', p: 'p1' })).toEqual({ ok: true, s: TRADE.wait });
  expect(room.last(1)).toEqual({ ask: 'p0', s: TRADE.wait });
  expect(room.say(1, { t: 'answer', p: 'p0', yes: true })).toEqual({ ok: true });
  return room;
}
/** Everything two players have together. */
const total = (room, ids = [0, 1]) => {
  const out = {};
  for (const i of ids) for (const [id, n] of Object.entries(room.trades.goods(P(room, i)))) out[id] = (out[id] ?? 0) + n;
  return out;
};

describe('what can be traded', () => {
  it('everything in the bag and the pockets, except the weapons everybody has', () => {
    const kinds = (k) => Object.values(GOODS).filter((g) => g.kind === k).map((g) => g.key);
    expect(kinds('res')).toEqual(RES);
    expect(kinds('gear')).toEqual(Object.keys(GEAR));
    expect(kinds('ammo')).toEqual(Object.keys(AMMO));
    expect(kinds('weapon').sort()).toEqual(Object.keys(WEAPONS).filter((w) => WEAPONS[w].cost).sort());
    for (const w of MODE_RULES.coop.startWeapons ?? ['pistol']) expect(GOODS[`w_${w}`], w).toBeUndefined();
    for (const g of Object.values(GOODS)) { expect(g.worth, g.id).toBeGreaterThan(0); expect(g.step, g.id).toBeGreaterThanOrEqual(1); expect(g.name, g.id).toBeTruthy(); }
  });
  it('is worth what it is made of', () => {
    expect(goodsWorth({ wood: 50 })).toBe(50);
    expect(goodsWorth({ iron: 20 })).toBe(50); // (a full stack of anything fills one place in the bag)
    expect(goodsWorth({ a_pistol: AMMO.pistol.pack })).toBeCloseTo(goodsWorth(AMMO.pistol.cost));
    expect(goodsOf({ res: { wood: 5, stone: 0, iron: 0, gold: 0 }, reserve: { pistol: 7 }, gear: { antidote: 0 }, owned: ['axe', 'pistol'] })).toEqual({ wood: 5, a_pistol: 7 });
  });
  it('takes only messages that make sense', () => {
    const ok = (d) => tradeSchema.safeParse(d).success;
    expect([{ t: 'ask', p: 'x' }, { t: 'set', side: 'give', good: 'wood', n: 5 }, { t: 'ok', rev: 1, on: true }, { t: 'stop' }].every(ok)).toBe(true);
    for (const bad of [
      { t: 'set', side: 'give', good: 'wood', n: -5 }, { t: 'set', side: 'give', good: 'wood', n: 1.5 }, { t: 'set', side: 'give', good: 'wood', n: NaN }, { t: 'set', side: 'give', good: 'wood', n: '9' },
      { t: 'set', side: 'mine', good: 'wood', n: 1 }, { t: 'set', side: 'give', good: '__proto__', n: 1 }, { t: 'set', side: 'give', good: 'w_axe', n: 1 }, { t: 'ok', on: true }, { t: 'done' }, {}, null,
    ]) expect(ok(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe('finding each other', () => {
  it('only next to each other, on the same side, and in the modes in which people gather', () => {
    expect([...TRADE_MODES].filter((m) => !MODE_RULES[m])).toEqual([]);
    const room = match(3);
    place(room, 1, P(room).x + TRADE.range + 60, P(room).y);
    expect(room.say(0, { t: 'ask', p: 'p1' }).error).toBe('too_far');
    expect(room.say(0, { t: 'ask', p: 'p0' }).error).toBe('cannot_trade');
    expect(room.say(0, { t: 'ask', p: 'nobody' }).error).toBe('cannot_trade');
    P(room, 2).state = 1;
    expect(room.say(0, { t: 'ask', p: 'p2' }).error).toBe('cannot_trade');
    for (const mode of ['brawl', 'bomb', 'competitive']) expect(match(2, mode).say(0, { t: 'ask', p: 'p1' }).error, mode).toBe('no_trading');
    const homes = match(2, 'homes');
    expect(homes.initPayload('p0').trade).toBe(true);
    expect(homes.say(0, { t: 'ask', p: 'p1' }).ok).toBe(true);
  });
  it('no is no, and asking has an end', () => {
    const room = match(2);
    room.say(0, { t: 'ask', p: 'p1' });
    expect(room.say(1, { t: 'answer', p: 'p0', yes: false }).ok).toBe(true);
    expect(room.last(0)).toEqual({ no: 'p1' });
    expect(room.say(1, { t: 'answer', p: 'p0', yes: true }).error).toBe('no_trade');
    expect(room.say(0, { t: 'ask', p: 'p1' }).error).toBe('too_fast');
    idle(room, TRADE.again * 20 + 1);
    expect(room.say(0, { t: 'ask', p: 'p1' }).ok).toBe(true);
    idle(room, TRADE.wait * 20 + 5);
    expect(room.last(0)).toEqual({ no: 'p1', late: true });
    expect(room.say(1, { t: 'answer', p: 'p0', yes: true }).error).toBe('no_trade');
  });
  it('two who ask each other need no answer; whoever is trading cannot be asked', () => {
    const room = match(3);
    room.say(0, { t: 'ask', p: 'p1' });
    expect(room.say(1, { t: 'ask', p: 'p0' })).toEqual({ ok: true });
    expect([room.last(0).with, room.last(1).with]).toEqual(['p1', 'p0']);
    expect(room.say(2, { t: 'ask', p: 'p0' }).error).toBe('they_are_trading');
    expect(room.say(0, { t: 'ask', p: 'p2' }).error).toBe('trading');
  });
});

describe('a deal', () => {
  it('both see the same, and it is made when both have said yes to it', () => {
    const room = deal(), before = total(room);
    room.put(0, 'give', 'wood', 30);
    room.put(1, 'give', 'stone', 40);
    expect(room.last(0)).toMatchObject({ with: 'p1', give: { wood: 30 }, get: { stone: 40 }, yes: [false, false] });
    expect(room.last(1)).toMatchObject({ with: 'p0', give: { stone: 40 }, get: { wood: 30 }, yes: [false, false], theirs: { wood: 60, iron: 10, gold: 4, a_pistol: 48, antidote: 1 } });
    expect(room.yes(0).ok).toBe(true);
    expect([room.last(0).yes, room.last(1).yes]).toEqual([[true, false], [false, true]]);
    expect(total(room)).toEqual(before); // nothing has moved
    expect(room.yes(1).ok).toBe(true);
    expect([room.poolOf(P(room, 0)).res, room.poolOf(P(room, 1)).res]).toEqual([{ wood: 30, stone: 60, iron: 10, gold: 4 }, { wood: 40, stone: 40, iron: 0, gold: 0 }]);
    expect(room.last(0)).toEqual({ closed: 'done', with: 'p1', got: { stone: 40 }, gave: { wood: 30 } });
    expect(room.last(1)).toEqual({ closed: 'done', with: 'p0', got: { wood: 30 }, gave: { stone: 40 } });
    expect(total(room)).toEqual(before);
    expect(P(room, 0).dirty && P(room, 1).dirty).toBe(true); // (both are told what they have now)
    idle(room, 1);
    expect(room.events.some((e) => e.k === 'fx' && e.f === 'trade' && e.p === 'p0' && e.q === 'p1')).toBe(true);
    expect(room.say(0, { t: 'ok', rev: 5, on: true }).error).toBe('no_trade');
  });

  it('any change takes both yeses back: nobody gets anything else than what they agreed to', () => {
    const room = deal();
    room.put(0, 'give', 'wood', 30);
    const { rev } = room.last(1);
    room.yes(1);
    room.put(0, 'give', 'wood', 1); // the old trick: change it at the last moment...
    expect(room.last(1)).toMatchObject({ get: { wood: 1 }, yes: [false, false] });
    room.yes(0);
    expect(room.say(1, { t: 'ok', rev, on: true }).error).toBe('changed'); // ...a yes to the old version counts for nothing
    expect(room.poolOf(P(room, 1)).res.wood).toBe(10);
  });

  it('either of them can ask for something, but nobody can give what they do not have', () => {
    const room = deal();
    room.put(1, 'get', 'gold', 99);
    expect(room.last(0).give).toEqual({ gold: 4 });
    room.put(1, 'get', 'gold', 2);
    expect(room.last(0).give).toEqual({ gold: 2 });
    room.put(1, 'give', 'gold', 5);
    room.put(0, 'give', 'w_shotgun', 1);
    expect(room.last(0)).toMatchObject({ give: { gold: 2 }, get: {} });
    room.put(1, 'get', 'gold', 0);
    expect(room.last(0)).toMatchObject({ give: {}, bad: { what: 'empty' } });
    expect(room.yes(0).error).toBe('trade_impossible');
  });

  it('what is spent in the meantime leaves the deal', () => {
    const room = deal();
    room.put(0, 'give', 'wood', 60);
    room.yes(1);
    room.poolOf(P(room, 0)).take('wood', 45);
    idle(room, 5);
    expect(room.last(1)).toMatchObject({ get: { wood: 15 }, yes: [false, false], theirs: { wood: 15 } });
    room.yes(1);
    room.poolOf(P(room, 0)).take('wood', 10); // ...also in the very moment of the second yes
    room.yes(0);
    expect(room.last(1)).toMatchObject({ get: { wood: 5 }, yes: [false, false] });
    expect(room.poolOf(P(room, 1)).res.wood).toBe(10);
  });

  it('bags, pockets and hands have an end', () => {
    const room = deal(), a = P(room, 0), b = P(room, 1), bag = room.poolOf(b);
    Object.assign(bag.res, { wood: 0, stone: BAG.stack.stone * bag.slots, iron: 0, gold: 0 }); // full
    room.put(0, 'give', 'iron', 5);
    expect([room.last(0).bad, room.last(1).bad]).toEqual([{ what: 'bag', who: 'they' }, { what: 'bag', who: 'you' }]);
    expect(room.yes(1).error).toBe('trade_impossible');
    room.put(1, 'give', 'stone', 40); // (makes one place free)
    expect(room.last(0).bad).toBeUndefined();
    room.put(0, 'give', 'iron', 0); room.put(1, 'give', 'stone', 0);
    room.put(0, 'give', 'gold', 2); // (gold needs no place)
    expect(room.last(0).bad).toBeUndefined();
    room.put(0, 'give', 'gold', 0);
    b.gear.antidote = GEAR.antidote.max;
    room.put(0, 'give', 'antidote', 1);
    expect(room.last(1).bad).toEqual({ what: 'gear', who: 'you' });
    room.put(0, 'give', 'antidote', 0);
    b.reserve.pistol = b.ammoMax('pistol') - 5;
    room.put(0, 'give', 'a_pistol', 12);
    expect(room.last(1).bad).toEqual({ what: 'ammo', who: 'you' });
    room.put(0, 'give', 'a_pistol', 5);
    expect(room.last(1).bad).toBeUndefined();
    room.put(0, 'give', 'a_pistol', 0);
    a.giveWeapon('shotgun'); b.giveWeapon('shotgun');
    room.put(0, 'give', 'w_shotgun', 1);
    expect(room.last(1).bad).toEqual({ what: 'owned', who: 'you' });
  });

  it('a weapon goes over with what is in it, and out of the hand it was in', () => {
    const room = deal(), a = P(room, 0), b = P(room, 1);
    a.giveWeapon('shotgun');
    a.weapons.get('shotgun').mag = 1;
    act(room, 0, { t: 'weapon', w: 'shotgun' });
    expect(a.cur).toBe('shotgun');
    room.put(0, 'give', 'w_shotgun', 1);
    room.put(1, 'give', 'stone', 50);
    room.yes(0); room.yes(1);
    expect([a.weapons.has('shotgun'), a.owned.includes('shotgun'), a.cur]).toEqual([false, false, 'pistol']);
    expect([b.weapons.get('shotgun').mag, b.owned.includes('shotgun')]).toEqual([1, true]);
    idle(room, 20); // (everything still runs)
  });

  it('ends when they walk apart, go down, turn, leave or say so', () => {
    const ends = {
      too_far: (room) => place(room, 1, P(room).x + TRADE.far + 40, P(room).y),
      gone: (room) => { P(room, 1).state = 1; },
    };
    for (const [why, how] of Object.entries(ends)) {
      const room = deal();
      room.put(0, 'give', 'wood', 30);
      how(room);
      idle(room, 6);
      expect(room.last(0), why).toEqual({ closed: why, with: 'p1' });
      expect(room.trades.deals.size).toBe(0);
    }
    const said = deal();
    expect(said.say(1, { t: 'stop' }).ok).toBe(true);
    expect([said.last(0), said.last(1)]).toEqual([{ closed: 'stopped', with: 'p1' }, { closed: 'stopped', with: 'p0', mine: true }]);
    const left = deal();
    left.removePlayer('p1');
    idle(left, 6);
    expect(left.last(0)).toEqual({ closed: 'gone', with: 'p1' });
    const turned = deal();
    P(turned, 1).zombie = true;
    idle(turned, 6);
    expect(turned.last(0)).toEqual({ closed: 'gone', with: 'p1' });
  });

  it('whatever two people try, nothing is ever there twice, and nothing is lost', () => {
    const rng = createRng(11).next, ids = Object.keys(GOODS);
    let swaps = 0;
    for (let round = 0; round < 60; round++) {
      const room = deal(), all = [P(room, 0), P(room, 1)];
      for (const w of Object.keys(WEAPONS).filter((x) => WEAPONS[x].cost)) all[Math.floor(rng() * 2)].giveWeapon(w);
      for (const p of all) for (const k of Object.keys(AMMO)) p.reserve[k] = Math.floor(rng() * p.ammoMax(k));
      const before = total(room);
      for (let i = 0; i < 60 && room.trades.of(all[0]); i++) {
        const who = Math.floor(rng() * 2), roll = rng();
        if (roll < 0.55) { const good = ids[Math.floor(rng() * ids.length)]; room.put(who, rng() < 0.5 ? 'give' : 'get', good, Math.floor(rng() * 60)); } else if (roll < 0.9) room.yes(who, rng() < 0.9);
        else idle(room, 1);
        expect(total(room)).toEqual(before);
        for (const p of all) for (const n of [...Object.values(room.poolOf(p).res), ...Object.values(p.reserve), ...Object.values(p.gear)]) expect(n).toBeGreaterThanOrEqual(0);
      }
      const end = room.last(0);
      if (end.closed === 'done') {
        swaps++;
        for (const p of all) {
          expect(slotsUsed(room.poolOf(p).res)).toBeLessThanOrEqual(Math.max(room.poolOf(p).slots, 6));
          for (const k of Object.keys(AMMO)) expect(p.reserve[k]).toBeLessThanOrEqual(p.ammoMax(k));
          expect(p.owned).toEqual([...new Set(p.owned)]);
          expect(new Set(p.owned)).toEqual(new Set(p.weapons.keys()));
          expect(p.weapons.has(p.cur)).toBe(true);
        }
      }
    }
    expect(swaps).toBeGreaterThan(8);
  });
});

describe('trading with a bot', () => {
  /** A match with one person and a bot right beside them, who have agreed to trade. */
  function withBot() {
    const room = match(1, 'coop', 1), me = P(room), bot = room.players.get('bot1') ?? [...room.players.values()].find((p) => p.bot);
    Object.assign(room.poolOf(me).res, { wood: 100, stone: 40, iron: 0, gold: 0 });
    Object.assign(room.poolOf(bot).res, { wood: 0, stone: 80, iron: 10, gold: 0 });
    bot.x = me.x + 60; bot.y = me.y;
    room.trade('p0', { t: 'ask', p: bot.id });
    idle(room, 20);
    expect(room.last(0)).toMatchObject({ with: bot.id, rev: 1 });
    return { room, me, bot };
  }
  it('takes a while, stands still, and says yes to what is fair', () => {
    const { room, me, bot } = withBot(), at = [bot.x, bot.y];
    room.put(0, 'give', 'wood', 50);
    room.put(0, 'get', 'iron', 10); // worth half as much
    idle(room, 40);
    expect(room.last(0).yes).toEqual([false, true]);
    expect(Math.hypot(bot.x - at[0], bot.y - at[1])).toBeLessThan(30);
    room.yes(0);
    expect(room.poolOf(me).res.iron).toBe(10);
    expect(room.poolOf(bot).res.wood).toBe(50);
  });
  it('asks for more otherwise, and takes presents', () => {
    const { room } = withBot();
    room.put(0, 'give', 'wood', 5);
    room.put(0, 'get', 'iron', 10);
    idle(room, 40);
    expect(room.last(0)).toMatchObject({ yes: [false, false], mood: 'more' });
    room.put(0, 'get', 'iron', 0);
    idle(room, 40);
    expect(room.last(0)).toMatchObject({ yes: [false, true] });
    expect(room.last(0).mood).toBeUndefined();
  });
  it('has no time for it when zombies come', () => {
    const { room, me, bot } = withBot();
    room.zsys.spawn('walker', 'coop', bot.x + 200, bot.y);
    idle(room, 40);
    expect(room.last(0)).toEqual({ closed: 'busy', with: bot.id });
    expect(room.trades.of(me)).toBe(null);
  });
});

describe('over the network', () => {
  let server;
  const open = [];
  beforeAll(async () => { server = await startServer({ gameRules: { firstPrepSeconds: 9999, prepSeconds: 9999 } }); });
  afterAll(async () => { await server.close(); });
  afterEach(() => { open.splice(0).forEach((c) => c.close()); });

  it('from the first question to the last yes', async () => {
    const { a, b, code } = await startedMatch(server);
    open.push(a, b);
    const { game } = server.rooms.rooms.get(code), pa = game.players.get(a.session.id), pb = game.players.get(b.session.id);
    pb.x = pa.x + 40; pb.y = pa.y;
    Object.assign(game.poolOf(pa).res, { wood: 25, stone: 0 }); game.poolOf(pb).res.stone = 25;
    expect(await a.call('game:trade', { t: 'ask', p: b.session.id })).toMatchObject({ ok: true });
    expect(await b.waitFor('match:trade', (d) => d.ask)).toMatchObject({ ask: a.session.id });
    expect(await b.call('game:trade', { t: 'answer', p: a.session.id, yes: true })).toEqual({ ok: true });
    await a.call('game:trade', { t: 'set', side: 'give', good: 'wood', n: 10 });
    await a.call('game:trade', { t: 'set', side: 'get', good: 'stone', n: 20 });
    const now = await b.waitFor('match:trade', (d) => d.get?.wood === 10 && d.give?.stone === 20);
    expect((await a.call('game:trade', { t: 'ok', rev: now.rev, on: true })).ok).toBe(true);
    expect((await b.call('game:trade', { t: 'ok', rev: now.rev, on: true })).ok).toBe(true);
    await a.waitFor('match:trade', (d) => d.closed === 'done');
    await sleep(120);
    expect(a.events.filter(([e]) => e === 'match:you').at(-1)[1].res ?? {}).toMatchObject({ wood: 15, stone: 20 });
    expect((await a.call('game:trade', { t: 'set', side: 'give', good: 'nope', n: 1 })).error).toBe('invalid_request');
  });
  it('somebody who loses the connection is not traded with any more', async () => {
    const { a, b, code } = await startedMatch(server);
    open.push(a, b);
    const { game } = server.rooms.rooms.get(code), pa = game.players.get(a.session.id), pb = game.players.get(b.session.id);
    pb.x = pa.x + 40; pb.y = pa.y;
    await a.call('game:trade', { t: 'ask', p: b.session.id });
    await b.call('game:trade', { t: 'answer', p: a.session.id, yes: true });
    b.close();
    expect(await a.waitFor('match:trade', (d) => d.closed)).toMatchObject({ closed: 'gone', with: b.session.id });
  });
});
