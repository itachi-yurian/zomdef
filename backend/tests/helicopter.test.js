import { describe, it, expect } from 'vitest';
import { HELI, LANDING, VEHICLES, gasShare, heliBody, inGas, rankDelta } from '@zd/shared';
import { PSTATE } from '../src/game/Player.js';
import { applyXpBonus } from '../src/services/bonus.js';
import { rewardFor, wonFairly } from '../src/services/rewards.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';
import { makeRoom, P, act, core, give, idle, place, run, step, zombieOf } from './gameplay.helpers.js';
import { startServer, TestClient } from './helpers.js';

/** A match on the big map. `left`: what the ones who got away (or left) take with them, `over`: how it ended. */
function match(mode = 'coop', n = 2, opts = {}) {
  const left = [], over = [], sent = [];
  const room = makeRoom(mode, n, opts.config, opts.seed ?? 42, opts.who ?? [], { big: true, onLeave: (r) => left.push(r), onEnd: (r) => over.push(r), emitTo: (id, ev, d) => sent.push([id, ev, d]), ...opts.room });
  return Object.assign(room, { left, ended: over, sent });
}
/** The wave that comes next is over at once. */
function clearWave(room, team = 'coop') {
  const wm = room.waves.get(team);
  wm.timer = 0; idle(room, 1);
  wm.queue = []; room.removeTeamZombies(team); idle(room, 1);
}
const clearWaves = (room, n, team) => { for (let i = 0; i < n; i++) clearWave(room, team); };
/** The helicopter stands on its pad. */
function landed(mode, n, opts) { const room = match(mode, n, opts); clearWaves(room, HELI.waves, mode === 'homes' ? 'p0' : 'coop'); idle(room, HELI.fly * 20 + 2); expect(room.heli.here).toBe(true); return room; }
const at = (room, i, d, a = 0) => { const l = room.map.landing; place(room, i, l.x + Math.cos(a) * d, l.y + Math.sin(a) * d); };
const getIn = (room, i) => { at(room, i, 60, room.map.landing.a + 1.6); run(room, HELI.hold * 20 + 2, `p${i}`, { use: true }); };
const said = (room, k) => room.events.filter((e) => e.k === k);

describe('when the helicopter comes', () => {
  it('after five waves, it flies for a moment, lands, and stays', () => {
    const room = match();
    clearWaves(room, 4);
    expect(said(room, 'heli')).toEqual([]);
    clearWave(room);
    const [e] = said(room, 'heli');
    expect(e.at).toBe(room.tick_n + HELI.fly * 20);
    expect(room.initPayload('p0').heli).toBe(e.at);
    const l = room.map.landing;
    expect(room.move.circleBlocked(l.x, l.y, 12)).toBe(false);
    idle(room, HELI.fly * 20 - 1);
    expect(room.heli.here).toBe(false);
    idle(room, 1);
    expect(room.heli.here).toBe(true);
    for (const c of heliBody(l)) { expect(room.move.circleBlocked(c.x, c.y, 1)).toBe(true); expect(Math.hypot(c.x - l.x, c.y - l.y) + c.r).toBeLessThan(LANDING.pad); }
    clearWaves(room, 3);
    expect(said(room, 'heli')).toHaveLength(1);
    expect(room.heli.here).toBe(true);
  });

  it('only the waves of this match count, not the ones a late start skips', () => {
    const room = match('coop', 1, { room: { stage: 8 } });
    clearWaves(room, 4);
    expect(room.heli.lands).toBe(0);
    clearWave(room);
    expect([room.cleared, room.heli.lands > 0]).toEqual([12, true]);
  });

  it('in Homes one player with five waves is enough', () => {
    const room = match('homes', 3);
    clearWaves(room, 4, 'p1'); clearWaves(room, 4, 'p2');
    expect(room.heli.lands).toBe(0);
    clearWave(room, 'p2');
    expect(room.heli.lands).toBeGreaterThan(0);
  });

  it('never on the small map and never in Versus', () => {
    const small = makeRoom('coop', 1), versus = match('competitive', 2);
    clearWaves(small, 6); clearWaves(versus, 6, 'p0');
    for (const room of [small, versus]) { expect(room.heli).toMatchObject({ place: null, lands: 0 }); expect(room.initPayload('p0').heli).toBeUndefined(); }
    at(versus, 0, 900);
    const hp = P(versus).health;
    idle(versus, 60);
    expect(P(versus).health).toBe(hp); // (no gas either)
  });
});

describe('the gas around the landing place', () => {
  it('nobody gets through on foot, from no side, however strong they are', () => {
    for (const who of [{}, { xp: 4e6, cls: 'tank' }, { xp: 4e6, cls: 'medic' }]) for (const a of [0.4, 2.2, 3.9]) {
      const room = match('coop', 2, { who: [who] }), p = P(room), l = room.map.landing;
      at(room, 0, LANDING.gas + 20, a);
      let near = Infinity, t = 0;
      for (; t < 20 * 20 && p.state === PSTATE.ALIVE; t++) {
        const d = Math.hypot(p.x - l.x, p.y - l.y);
        near = Math.min(near, d);
        p.invuln = 1; // (no roll, no fresh start helps)
        if (t % 40 === 0 && who.cls) act(room, 0, { t: 'special' });
        step(room, 'p0', { mx: Math.sign(l.x - p.x) * (Math.abs(l.x - p.x) > d * 0.38 ? 1 : 0), my: Math.sign(l.y - p.y) * (Math.abs(l.y - p.y) > d * 0.38 ? 1 : 0), dash: t % 50 === 0 });
      }
      expect(p.state).toBeGreaterThanOrEqual(PSTATE.DOWNED);
      expect(near).toBeGreaterThan(LANDING.gas - 1000);
      idle(room, 2);
      expect(p.state).toBe(PSTATE.DEAD); // (nobody can help you up in there)
      idle(room, 20 * 9);
      expect(p.alive).toBe(true);
      expect(Math.hypot(p.x - core(room).x, p.y - core(room).y)).toBeLessThan(120);
    }
  });

  it('a step into it only stings, and it wears off outside', () => {
    const room = match('coop', 1), p = P(room);
    at(room, 0, LANDING.gas - 5);
    idle(room, 20);
    expect(p.health / p.maxHealth).toBeGreaterThan(0.7);
    expect(p.health).toBeLessThan(p.maxHealth);
    at(room, 0, LANDING.gas + 5);
    const hp = p.health;
    idle(room, 40);
    expect([p.health, p.gas]).toEqual([hp, 0]);
    expect(gasShare(4)).toBeGreaterThan(gasShare(0) * 3);
  });

  it('on wheels you and whoever rides along are safe; around the pad the air is clean', () => {
    const room = match('coop', 2), [p, q] = [P(room), P(room, 1)];
    p.vehicles.car = VEHICLES.car.hp;
    at(room, 0, LANDING.gas - 100); at(room, 1, LANDING.gas - 100);
    expect(act(room, 0, { t: 'vehicle', what: 'ride' }).ok).toBe(true);
    expect(room.board(q, p).ok).toBe(true);
    for (let d = LANDING.gas; d > 100; d -= 12) { at(room, 0, d); idle(room, 1); }
    expect([p.health, q.health]).toEqual([p.maxHealth, q.maxHealth]);
    act(room, 0, { t: 'vehicle', what: 'ride' });
    idle(room, 100);
    expect([p.health, q.health, p.riding, q.seatOf]).toEqual([p.maxHealth, q.maxHealth, null, null]);
    expect(inGas(room.map.landing, p.x, p.y)).toBe(false);
  });

  it('zombies, and players who have become one, do not mind it', () => {
    const room = match('coop', 2), p = P(room), l = room.map.landing, z = zombieOf(room, 'walker', l.x + 800, l.y);
    at(room, 0, 700);
    room.turn(p);
    idle(room, 60);
    expect([p.health, z.hp]).toEqual([p.maxHealth, z.maxHp]);
    p.zombieLeft = 0.01; // ...who does not wake up in there
    idle(room, 2);
    expect(p.state).toBe(PSTATE.DEAD);
  });

  it('nobody builds where the helicopter lands', () => {
    const room = match(), l = room.map.landing;
    at(room, 0, 300);
    give(room, 0, { wood: 100 });
    const tx = Math.floor(l.x / 32), ty = Math.floor(l.y / 32);
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx, ty, rot: 0 })).toEqual({ ok: false, error: 'landing_place' });
  });
});

describe('getting in', () => {
  it('takes a moment beside it with Use, and you have won', () => {
    const room = landed(), p = P(room);
    room.cleared = 7;
    p.kills = 40; p.xpEarned = 1000;
    at(room, 0, HELI.reach + 6);
    run(room, 60, 'p0', { use: true });
    expect([p.rescued, p.getIn]).toEqual([false, 0]);
    at(room, 0, 70, room.map.landing.a + 1.6);
    run(room, 10, 'p0', { use: true });
    expect(p.getIn).toBeGreaterThan(0.4);
    expect(room.sent.filter(([id, ev]) => id === 'p0' && ev === 'match:snapshot').at(-1)[2].gi).toBeGreaterThan(30);
    run(room, 1, 'p0', { use: false });
    expect(p.getIn).toBe(0); // let go: from the start again
    run(room, HELI.hold * 20 + 1, 'p0', { use: true });
    expect(p).toMatchObject({ rescued: true, state: PSTATE.ELIMINATED });
    expect(room.left).toHaveLength(1);
    expect(room.left[0]).toMatchObject({ outcome: 'rescued', reason: 'rescued', cleared: 7, crew: [{ id: 'p0' }, { id: 'p1' }] });
    expect(room.left[0].players).toHaveLength(1);
    expect(room.left[0].players[0]).toMatchObject({ id: 'p0', won: true, rescued: true, left: false, kills: 40, xp: 1000 });
    expect(room.sent.filter(([, ev]) => ev === 'match:rescued')).toEqual([['p0', 'match:rescued', room.left[0]]]);
    expect(said(room, 'rescued')).toEqual([{ k: 'rescued', id: 'p0' }]);
  });

  it('the others play on, with smaller waves; whoever is out can watch, or go, and nothing counts twice', () => {
    const room = landed('coop', 3), wm = room.waves.get('coop');
    expect(wm.playerCount()).toBe(3);
    getIn(room, 0);
    expect([room.over, wm.playerCount()]).toEqual([false, 2]);
    expect(wm.info(P(room, 1)).go[1]).toBe(2); // two decide about starting early
    expect(act(room, 0, { t: 'build', type: 'wood_wall', tx: 1, ty: 1 })).toEqual({ ok: false, error: 'not_in_match' });
    expect(act(room, 0, { t: 'spectate', p: 'p2' }).ok).toBe(true);
    expect(room.focusOf(P(room)).id).toBe('p2');
    const xp = P(room).xpEarned;
    clearWave(room);
    expect(P(room).xpEarned).toBe(xp);
    room.removePlayer('p0');
    expect(room.left).toHaveLength(1);
    expect(room.over).toBe(false);
    getIn(room, 1);
    expect(room.over).toBe(false);
    getIn(room, 2);
    expect(room.over).toBe(true);
    expect(room.left).toHaveLength(3);
    expect(room.ended[0]).toMatchObject({ outcome: 'rescued', reason: 'rescued' });
    expect(room.ended[0].players.map((r) => [r.id, r.won, r.left]).sort()).toEqual([['p0', true, true], ['p1', true, true], ['p2', true, true]]);
  });

  it('alone, the match is over with it', () => {
    const room = landed('coop', 1);
    getIn(room, 0);
    expect(room.over).toBe(true);
    expect(room.ended[0]).toMatchObject({ outcome: 'rescued', cleared: 5, players: [{ id: 'p0', won: true, rescued: true, left: true }] });
  });

  it('when all who stayed are dead, they have lost, and whoever got away has won', () => {
    const room = landed('coop', 3);
    getIn(room, 0);
    for (const i of [1, 2]) { room.rules.onPlayerHealthZero(P(room, i), null); P(room, i).downedLeft = 0; }
    idle(room, 1);
    expect(room.ended[0]).toMatchObject({ outcome: 'defeat', reason: 'all_dead' });
    expect(Object.fromEntries(room.ended[0].players.map((r) => [r.id, r.won]))).toEqual({ p0: true, p1: false, p2: false });
  });

  it('works from the seat of a ride, for the driver and for whoever rides along', () => {
    const room = landed('coop', 3), [p, q] = [P(room), P(room, 1)];
    p.vehicles.motorcycle = VEHICLES.motorcycle.hp;
    at(room, 0, 80, room.map.landing.a + 1.6);
    act(room, 0, { t: 'vehicle', what: 'ride' });
    room.board(q, p);
    run(room, HELI.hold * 20 + 1, 'p1', { use: true });
    expect([q.rescued, q.seatOf, p.riding, p.passengers]).toEqual([true, null, 'motorcycle', []]);
    run(room, HELI.hold * 20 + 1, 'p0', { use: true });
    expect([p.rescued, p.riding, room.over]).toEqual([true, null, false]);
  });

  it('not while you are down, or a zombie', () => {
    const room = landed();
    room.turn(P(room));
    getIn(room, 0);
    expect(P(room).rescued).toBe(false);
    at(room, 1, 60, room.map.landing.a + 1.6);
    room.rules.onPlayerHealthZero(P(room, 1), null);
    run(room, 40, 'p1', { use: true });
    expect(P(room, 1).rescued).toBe(false);
  });

  it('in Homes your house is given up; the last crystal stays for those who need it', () => {
    const room = landed('homes', 3);
    getIn(room, 0);
    expect([core(room, 'p0'), room.waves.has('p0'), room.over]).toEqual([null, false, false]);
    expect(said(room, 'home_lost')).toEqual([]);
    room.buildings.damage(core(room, 'p1'), 1e9, null); // p1 has lost their crystal, and lives on in the house of p2...
    idle(room, 1);
    expect(said(room, 'home_lost')).toEqual([{ k: 'home_lost', id: 'p1' }]);
    getIn(room, 2); // ...who leaves
    expect([!!core(room, 'p2'), room.waves.has('p2'), room.over]).toEqual([true, true, false]);
    clearWave(room, 'p2');
    getIn(room, 1);
    expect(room.ended[0]).toMatchObject({ outcome: 'rescued', cleared: 5 });
  });

  it('bots who came along get in with you, and never go alone', () => {
    const room = landed('coop', 4, { who: [{}, {}, { bot: true }, { bot: true }] });
    for (const i of [0, 2, 3]) at(room, i, 60 + i * 30, room.map.landing.a + 1.6);
    idle(room, 40 * 20); // they wait at the pad with whoever they came with: it is all gas around
    for (const i of [2, 3]) expect([P(room, i).rescued, P(room, i).state, Math.hypot(P(room, i).x - room.map.landing.x, P(room, i).y - room.map.landing.y) < room.map.landing.clear]).toEqual([false, 0, true]);
    at(room, 3, 3000);
    getIn(room, 0);
    expect([2, 3].map((i) => P(room, i).rescued)).toEqual([true, false]);
    expect(room.left).toHaveLength(1); // (a bot has nothing to save)
    getIn(room, 1);
    expect(room.ended[0]).toMatchObject({ outcome: 'rescued' }); // nobody left but a bot
    expect(room.ended[0].players.find((r) => r.id === 'p3').won).toBe(false);
  });
});

describe('what a rescue is worth', () => {
  const rp = (points, cleared, won, theme = 'forest') => rankDelta({ mode: 'coop', cleared, won, theme }, points);
  it('rank points: more than the waves alone, always a gain, and more for more waves', () => {
    for (const p of [0, 300, 1000, 2100, 3500]) for (let c = 5; c < 40; c++) {
      expect(rp(p, c, true)).toBeGreaterThanOrEqual(Math.max(HELI.rpLeast, rp(p, c, false)));
      expect(rp(p, c, true)).toBeGreaterThanOrEqual(rp(p, c - 1, true));
      expect(rp(p, c, true)).toBeLessThanOrEqual(HELI.rpMost);
    }
    expect(rp(0, 5, true) - rp(0, 5, false)).toBe(HELI.rp);
    expect(rp(3000, 5, true)).toBe(HELI.rpLeast);
    expect(rp(0, 40, true)).toBe(HELI.rpMost);
    expect(rankDelta({ mode: 'competitive', place: 1, players: 4, won: true }, 0)).toBe(45); // (nothing has changed for the others)
  });

  it('XP: a quarter more, shown as "Rescued", next to the other bonuses', () => {
    const s = { a: { accountId: 'x', clanTag: 'ABC' }, b: { accountId: 'y', clanTag: 'ABC' } }, base = { mode: 'coop', theme: 'forest', special: null, xpMult: 1 };
    const results = { ...base, players: [{ id: 'a', xp: 1000, won: true, rescued: true }], crew: [{ id: 'a' }, { id: 'b' }] };
    const [[who, bonus]] = applyXpBonus(results, (id) => s[id]);
    expect(who).toBe(s.a);
    expect(bonus.list.map((b) => b.label)).toEqual(['Rescued', 'Clan squad']);
    expect(results.players[0].xp).toBe(Math.round(1000 * 1.25 * (1 + bonus.list[1].pct / 100)));
    const rest = { ...base, players: [{ id: 'a', xp: 1250, won: true, rescued: true, left: true }, { id: 'b', xp: 1000, won: false }] };
    const [[late, squad]] = applyXpBonus(rest, (id) => s[id]);
    expect([late, squad.list.map((b) => b.label), rest.players[0].xp]).toEqual([s.b, ['Clan squad'], 1250]);
  });

  it('coins and a win on your profile, alone as well', () => {
    const p = { id: 'a', won: true, rescued: true, kills: 0 };
    expect(wonFairly({ mode: 'coop', people: 1 }, p)).toBe(true);
    expect(wonFairly({ mode: 'brawl', people: 1 }, { won: true })).toBe(false);
    expect(rewardFor({ ...p, xp: 0, wave: 5 }).coins - rewardFor({ ...p, won: false, xp: 0, wave: 5 }).coins).toBe(25);
  });
});

describe('a rescue, over the network', () => {
  it('is saved once, on the spot, and the player gets their results while the others play on', async () => {
    const server = await startServer({ gameRules: { firstPrepSeconds: 9999, prepSeconds: 9999 } });
    try {
      const [a, b] = [await TestClient.connect(server.url, 'Alice', { maps: 1, worlds: 3 }), await TestClient.connect(server.url, 'Bobby', { maps: 1, worlds: 3 })];
      const { room: { code } } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
      await b.call('lobby:join', { code });
      await b.call('lobby:ready', { ready: true });
      await a.call('lobby:start');
      await b.waitFor('match:init');
      const room = server.rooms.rooms.get(code).game, [p, q] = [a, b].map((c) => room.players.get(c.session.id));
      room.stop(); // (from here on tick by tick)
      Object.assign(room, { events: [] });
      clearWaves(room, HELI.waves); idle(room, HELI.fly * 20 + 2);
      const l = room.map.landing;
      p.xpEarned = 800;
      p.x = l.x + 60 * Math.cos(l.a + 1.6); p.y = l.y + 60 * Math.sin(l.a + 1.6);
      p.use = true;
      idle(room, HELI.hold * 20 + 1);
      const mine = await a.waitFor('match:rescued');
      expect(mine).toMatchObject({ outcome: 'rescued', players: [{ id: p.id, won: true }] });
      const got = await a.waitFor('progress');
      expect((await a.waitFor('xp:bonus')).list[0]).toMatchObject({ label: 'Rescued', pct: 25 });
      expect(got.gained).toBeGreaterThanOrEqual(1000);
      expect(b.events.some(([ev]) => ev === 'match:rescued' || ev === 'progress')).toBe(false);
      expect(server.sessions.get(p.id).stage).toBe(5);
      expect(server.rooms.rooms.get(code).status).toBe('playing');
      await a.call('lobby:leave');
      expect(room.over).toBe(false);
      q.x = p.x; q.y = p.y; q.use = true;
      idle(room, HELI.hold * 20 + 1);
      expect((await b.waitFor('match:end')).outcome).toBe('rescued');
      await b.waitFor('progress');
      expect([a, b].map((c) => c.events.filter(([ev]) => ev === 'progress').length)).toEqual([1, 1]);
      a.close(); b.close();
    } finally { await server.close(); }
  });

  it('in Ranked: rank points, coins and a win are on the profile, even if you were alone', async () => {
    const repo = new MemoryRepo(), user = repo.register('Flyer'), server = await startServer({ accountRepo: repo, gameRules: { firstPrepSeconds: 9999, prepSeconds: 9999 } });
    try {
      await repo.applyRank(user.id, 'before', 100);
      const c = await new TestClient(server.url, { accessToken: user.token, maps: 1, worlds: 3 }).ready();
      const { room: { code } } = await c.call('lobby:quick', { mode: 'coop', ranked: true });
      await c.call('lobby:start');
      const init = await c.waitFor('match:init'), room = server.rooms.rooms.get(code).game, p = [...room.players.values()][0];
      expect([init.big, init.ranked]).toEqual([true, true]);
      room.stop();
      Object.assign(room, { events: [] });
      clearWaves(room, HELI.waves); idle(room, HELI.fly * 20 + 2);
      p.xpEarned = 1000; p.kills = 0;
      p.x = room.map.landing.x + 60 * Math.cos(room.map.landing.a + 1.6); p.y = room.map.landing.y + 60 * Math.sin(room.map.landing.a + 1.6);
      p.use = true;
      idle(room, HELI.hold * 20 + 1);
      const { rank, coins } = await c.waitFor('match:rewards'), { profile } = await c.call('account:profile');
      expect(rank.delta).toBe(rankDelta({ mode: 'coop', cleared: 5, won: true, theme: init.theme }, 100));
      expect(rank.delta).toBeGreaterThanOrEqual(HELI.rp);
      expect(coins).toBeGreaterThanOrEqual(5 * 5 + 25);
      expect(profile.progression.rank_points).toBe(100 + rank.delta);
      expect(profile.stats).toMatchObject({ matches_played: 1, wins: 1, highest_wave: 5 });
      expect((await c.waitFor('match:end')).outcome).toBe('rescued');
      expect(c.events.filter(([ev]) => ev === 'match:rewards')).toHaveLength(1);
      c.close();
    } finally { await server.close(); }
  });
});
