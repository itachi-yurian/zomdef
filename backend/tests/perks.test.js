import { describe, it, expect, afterAll, afterEach } from 'vitest';
import { eventAt, nextEvent, EVENTS, waveSpec, SHOP_ITEMS, sanitizeLook, lookUnlocked, HATS } from '@zd/shared';
import { GameRoom } from '../src/game/GameRoom.js';
import { applyXpBonus } from '../src/services/bonus.js';
import { MemoryRepo, weekStarts } from '../src/services/MemoryRepo.js';
import { AccountService } from '../src/services/AccountService.js';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { startServer, TestClient } from './helpers.js';

const DAY = 86400000;
const MON = Date.UTC(2026, 11, 21, 12); // a Monday

describe('weekly events', () => {
  it('Wednesday boss rush, Friday night hunt, a double xp weekend; nothing on Monday', () => {
    expect(eventAt(MON)).toBe(null);
    expect(eventAt(MON + 2 * DAY).id).toBe('boss_rush');
    expect(eventAt(MON + 4 * DAY).id).toBe('night_hunt');
    const sat = eventAt(MON + 5 * DAY);
    expect(sat.id).toBe('double_xp');
    expect(sat.ends).toBe(Date.UTC(2026, 11, 28)); // runs through Sunday
    expect(eventAt(MON + 6 * DAY).ends).toBe(sat.ends);
    expect(nextEvent(MON)).toMatchObject({ id: 'boss_rush', starts: Date.UTC(2026, 11, 23) });
  });

  it('boss rush puts a boss on every 3rd wave and keeps the big ones', () => {
    expect(waveSpec(3, 1, 3).boss).not.toBe(null);
    expect(waveSpec(4, 1, 3).boss).toBe(null);
    expect(waveSpec(10, 1, 3).boss).not.toBe(null);
    expect(waveSpec(3).boss).toBe(null);
  });

  it('a match keeps its event; boss rush / night only in wave modes; results carry the xp boost', () => {
    const mk = (mode, special) => new GameRoom({ code: 'EVT', mode, seed: 1, members: [{ id: 'p0', name: 'A' }, { id: 'p1', name: 'B' }], emit: () => {}, special, config: { firstPrepSeconds: 9999 } });
    const coop = mk('coop', EVENTS.night_hunt);
    expect(coop.initPayload('p0').special).toMatchObject({ id: 'night_hunt', night: true });
    expect(mk('bomb', EVENTS.boss_rush).special).toBe(null);
    expect(mk('bomb', EVENTS.double_xp).special.id).toBe('double_xp');
    coop.finish({ reason: 'test' });
    expect(coop.finalResults).toMatchObject({ special: 'night_hunt', xpMult: 1.5 });
  });
});

describe('bonus xp', () => {
  it('event, clan squad and champion clan bonuses stack; guests and lone clan members only get the event', () => {
    const ses = { a: { accountId: 'A', clanTag: 'NC' }, b: { accountId: 'B', clanTag: 'NC' }, c: { accountId: 'C', clanTag: 'ZZ' }, g: { accountId: null } };
    const results = { special: 'double_xp', xpMult: 2, players: ['a', 'b', 'c', 'g'].map((id) => ({ id, xp: 100 })) };
    const out = new Map(applyXpBonus(results, (id) => ses[id], 'NC').map(([s, b]) => [s, b]));
    const xp = Object.fromEntries(results.players.map((p) => [p.id, p.xp]));
    expect(xp).toEqual({ a: Math.round(100 + 100 * (2 * 1.15 * 1.1 - 1)), b: xp.a, c: 200, g: 200 });
    expect(out.get(ses.a).list.map((l) => l.label)).toEqual(['Double XP Weekend', 'Clan squad', 'Champion clan']);
    const quiet = { players: [{ id: 'c', xp: 50 }] };
    expect(applyXpBonus(quiet, (id) => ses[id], 'NC')).toEqual([]);
    expect(quiet.players[0].xp).toBe(50);
  });
});

describe('clan week, chat and friend invites', () => {
  it('this week\'s clan race counts xp since joining; last week\'s winner is the champion', async () => {
    const repo = new MemoryRepo();
    let now = weekStarts(MON).start - 3 * DAY; // last week
    repo.now = () => now;
    const a = repo.register('Alice'), b = repo.register('Bobby'), c = repo.register('Cindy');
    const sessions = { byId: new Map(), get: () => null };
    const svc = new AccountService({ repo, sessions });
    const sa = { accountId: a.id }, sb = { accountId: b.id }, sc = { accountId: c.id };
    await svc.createClan(sa, { name: 'Night Crew', tag: 'NC' });
    await svc.createClan(sc, { name: 'Day Crew', tag: 'DC' });
    const play = (u, xp) => repo.applyMatchResult(u.id, `m${Math.random()}`, { mode: 'coop', wave: 1, duration: 60, won: false, kills: 0, deaths: 0, built: 0, gathered: 0, revives: 0, bossKills: 0, xp });
    await play(a, 900); await play(c, 300);
    now = MON;
    await play(c, 500);
    await play(b, 999); // not in a clan yet: does not count
    now += 1000;
    await svc.joinClan(sb, { tag: 'NC' });
    now += 1000;
    await play(b, 200);
    const w = await svc.clanWeek();
    expect(w.champion.tag).toBe('NC');
    expect(w.rows).toEqual([{ name: 'Day Crew', tag: 'DC', xp: 500 }, { name: 'Night Crew', tag: 'NC', xp: 200 }]);
    expect(svc.champion).toBe('NC');
  });

  it('clan chat reaches online clanmates only; invites are for friends only', async () => {
    const repo = new MemoryRepo();
    const a = repo.register('Alice'), b = repo.register('Bobby'), c = repo.register('Cindy');
    const sent = [];
    const sessions = { byId: new Map(), get: () => null };
    const svc = new AccountService({ repo, sessions, net: { toSession: (s, ev, p) => sent.push([s.username, ev, p]) } });
    const sa = { accountId: a.id, username: 'Alice', connected: true }, sb = { accountId: b.id, username: 'Bobby', connected: true }, sc = { accountId: c.id, username: 'Cindy', connected: true };
    for (const [k, s] of Object.entries({ a: sa, b: sb, c: sc })) sessions.byId.set(k, s);
    expect(svc.clanChat(sa, 'hi').error).toBe('not_in_clan');
    await svc.createClan(sa, { name: 'Night Crew', tag: 'NC' });
    await svc.joinClan(sb, { tag: 'NC' });
    expect(svc.clanChat(sa, 'hello crew').ok).toBe(true);
    expect(sent.filter(([, ev]) => ev === 'clan:msg').map(([n]) => n).sort()).toEqual(['Alice', 'Bobby']);
    expect((await svc.clan(sb)).chat.map((m) => m.text)).toEqual(['hello crew']);

    const room = { code: 'ABCD', mode: 'coop' };
    expect((await svc.invite(sa, { username: 'Bobby' }, room)).error).toBe('not_friends');
    await repo.requestFriend(a.id, 'Bobby'); await repo.acceptFriend(b.id, 'Alice');
    expect((await svc.invite(sa, { username: 'bobby' }, null)).error).toBe('not_in_room');
    expect((await svc.invite(sa, { username: 'bobby' }, room)).ok).toBe(true);
    expect(sent.find(([, ev]) => ev === 'friends:invited')).toEqual(['Bobby', 'friends:invited', { from: 'Alice', code: 'ABCD', mode: 'coop' }]);
    sb.connected = false;
    expect(await svc.invite(sa, { username: 'Bobby' }, room)).toEqual({ ok: true, online: false }); // it waits for them (see invites.test.js)
  });
});

describe('coin shop', () => {
  let server;
  const clients = [];
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });
  afterAll(async () => { await server?.close(); });

  it('shop looks are locked until bought, never by level', () => {
    const hat = HATS.find((h) => h.id === 'party_hat');
    expect(SHOP_ITEMS.length).toBeGreaterThanOrEqual(8);
    expect(lookUnlocked(hat, 999, 999)).toBe(false);
    expect(lookUnlocked(hat, 1, 0, ['party_hat'])).toBe(true);
    expect(sanitizeLook({ hat: 'party_hat' }, 999, 999).hat).toBe('none');
  });

  it('guests buy with the coins in their signed token; accounts pay from their account', async () => {
    const repo = new MemoryRepo();
    const ann = repo.register('Ann');
    repo.users.get(ann.id).prog.coins = 300;
    server = await startServer({ accountRepo: repo, progressSecret: 'shop-secret' });
    const tokens = new ProgressTokens('shop-secret');
    const g = await TestClient.connect(server.url, 'Shopper', { progress: tokens.sign(0, 0, 500, []) }); clients.push(g);
    expect(g.session).toMatchObject({ coins: 500, owned: [] });
    const r = await g.call('shop:buy', { id: 'party_hat' });
    expect(r).toMatchObject({ ok: true, coins: 350, owned: ['party_hat'] });
    expect(tokens.read(r.progress)).toMatchObject({ coins: 350, owned: ['party_hat'] });
    expect((await g.call('shop:buy', { id: 'party_hat' })).error).toBe('already_owned');
    expect((await g.call('shop:buy', { id: 'wizard_hat' })).error).toBe('not_enough_coins');
    expect((await g.call('shop:buy', { id: 'crown' })).error).toBe('unknown_item');
    expect((await g.call('look:set', { hat: 'party_hat', color: 'auto', skin: 'none' })).look.hat).toBe('party_hat');
    expect((await g.call('look:set', { hat: 'chef_hat', color: 'auto', skin: 'none' })).look.hat).toBe('none');

    const a = await new TestClient(server.url, { accessToken: ann.token }).ready(); clients.push(a);
    expect(a.session.coins).toBe(300);
    expect(await a.call('shop:buy', { id: 'chef_hat' })).toMatchObject({ ok: true, coins: 50, owned: ['chef_hat'] });
    expect(repo.users.get(ann.id).prog.coins).toBe(50);
    expect((await a.call('shop:buy', { id: 'coral' })).error).toBe('not_enough_coins');
  });
});
