import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { XP, levelForXp } from '@zd/shared';
import { startServer, TestClient, sleep } from './helpers.js';
import { pgClient } from './pgrest.helpers.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';
import { SupabaseRepo } from '../src/services/SupabaseRepo.js';
import { AccountService } from '../src/services/AccountService.js';
import { SessionStore } from '../src/auth/SessionStore.js';

let server, repo, ann, ben;
const clients = [];
beforeAll(async () => {
  repo = new MemoryRepo();
  ann = repo.register('Ann');
  ben = repo.register('Ben');
  server = await startServer({ accountRepo: repo, resultsLingerMs: 200, gameRules: { firstPrepSeconds: 9999 } });
});
afterAll(async () => { await server.close(); });
afterEach(() => { clients.splice(0).forEach((c) => c.close()); });
const signIn = async (tok) => { const c = await new TestClient(server.url, { accessToken: tok }).ready(); clients.push(c); return c; };

describe('authentication', () => {
  it('signs in with a valid access token and uses the account username', async () => {
    const c = await signIn(ann.token);
    expect(c.session).toMatchObject({ username: 'Ann', signedIn: true });
  });
  it('rejects forged / unknown tokens instead of trusting them', async () => {
    await expect(new TestClient(server.url, { accessToken: 'forged.token.value' }).ready()).rejects.toThrow(/invalid_token/);
  });
  it('guests can still play, but account features answer not_signed_in', async () => {
    const g = await TestClient.connect(server.url, 'Guesty');
    clients.push(g);
    expect(g.session.signedIn).toBe(false);
    expect(await g.call('account:profile')).toMatchObject({ ok: false, error: 'not_signed_in' });
    expect(await g.call('friends:list')).toMatchObject({ ok: false, error: 'not_signed_in' });
    expect((await g.call('lobby:create', { mode: 'coop', isPrivate: true })).ok).toBe(true);
  });
  it('without any repository configured the server runs guest-only', async () => {
    const plain = await startServer();
    const g = await TestClient.connect(plain.url, 'Solo');
    expect(await g.call('account:profile')).toMatchObject({ ok: false, error: 'accounts_unavailable' });
    expect(await g.call('leaderboard:get')).toMatchObject({ ok: false, error: 'accounts_unavailable' });
    g.close(); await plain.close();
  });
  it("a client can't smuggle stats in: reward payloads are not accepted over the wire", async () => {
    const c = await signIn(ann.token);
    for (const ev of ['account:grant', 'match:rewards', 'stats:update']) c.socket.emit(ev, { xp: 99999, kills: 99999 }); // no such handlers
    await sleep(150);
    const before = (await c.call('account:profile')).profile.progression.xp;
    expect(before).toBeLessThan(99999);
  });
});

describe('rewards from real matches', () => {
  it('a finished match credits stats/xp to signed-in players only, computed on the server', async () => {
    const a = await signIn(ann.token);
    const g = await TestClient.connect(server.url, 'Guest9'); clients.push(g);
    const created = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    await g.call('lobby:join', { code: created.room.code });
    await g.call('lobby:ready', { ready: true });
    await a.call('lobby:start');
    await a.waitFor('match:init');
    const game = server.rooms.rooms.get(created.room.code).game;
    const pa = game.players.get(a.session.id);
    pa.kills = 12; pa.built = 3; pa.xpEarned = 130; pa.level = 2;
    game.maxWave = 4;
    game.buildings.damage(game.buildings.coreOf('coop'), 1e6, null);
    const reward = await a.waitFor('match:rewards');
    expect(reward).toMatchObject({ applied: true, xp: 130 });
    const prof = (await a.call('account:profile')).profile;
    expect(prof.stats).toMatchObject({ matches_played: 1, kills: 12, buildings_built: 3 });
    expect(prof.progression.xp).toBe(130);
    expect(prof.history).toHaveLength(1);
    // the guest got nothing and nothing was stored for them
    expect([...repo.users.values()].filter((u) => u.stats.matches_played > 0)).toHaveLength(1);
    expect(g.events.some(([e]) => e === 'match:rewards')).toBe(false);
  });

  it('applying the same result twice is a no-op (idempotent)', async () => {
    const d = { mode: 'coop', wave: 3, duration: 100, won: false, place: 1, kills: 4, deaths: 0, built: 0, gathered: 0, revives: 0, bossKills: 0, xp: 50 };
    const first = await repo.applyMatchResult(ben.id, 'key-1', d);
    const second = await repo.applyMatchResult(ben.id, 'key-1', d);
    expect(first.applied).toBe(true); expect(second.applied).toBe(false);
    expect((await repo.getProfile(ben.id)).stats.matches_played).toBe(1);
  });
});

describe('leaderboard, friends and cosmetics', () => {
  it('leaderboard is sorted and only exposes aggregates', async () => {
    const a = await signIn(ann.token);
    const r = await a.call('leaderboard:get', { sort: 'kills' });
    expect(r.rows[0]).toMatchObject({ username: 'Ann', kills: 12 });
    expect(Object.keys(r.rows[0]).sort()).toEqual(['highest_wave', 'kills', 'level', 'matches_played', 'rank_points', 'username', 'wins']);
    expect((await a.call('leaderboard:get', { sort: 'drop table' })).error).toBe('invalid_request');
  });

  it('the waves-cleared board sorts by the highest wave cleared', async () => {
    const a = await signIn(ann.token);
    const r = await a.call('leaderboard:get', { sort: 'highest_wave' });
    expect(r.ok).toBe(true);
    const waves = r.rows.map((x) => x.highest_wave);
    expect(waves).toEqual([...waves].sort((x, y) => y - x));
  });

  it('a database without the ranked columns still shows the rank board (by kills)', async () => {
    const { SupabaseRepo } = await import('../src/services/SupabaseRepo.js');
    const calls = [];
    const fake = { from: () => ({ select: () => ({ order: (col) => ({ limit: async () => { calls.push(col); return col === 'rank_points' ? { data: null, error: { message: 'column leaderboard.rank_points does not exist' } } : { data: [{ username: 'X', kills: 3 }], error: null }; } }) }) }) };
    const repo = Object.create(SupabaseRepo.prototype);
    repo.db = fake;
    expect(await repo.leaderboard('rank_points')).toEqual([{ username: 'X', kills: 3 }]);
    expect(calls).toEqual(['rank_points', 'kills']);
    await expect(repo.leaderboard('kills').then(() => repo.leaderboard('wins'))).resolves.toBeTruthy();
  });

  it('friend request -> accept -> online presence -> remove', async () => {
    const a = await signIn(ann.token), b = await signIn(ben.token);
    expect(await a.call('friends:request', { username: 'Ben' })).toMatchObject({ ok: true, status: 'outgoing' });
    expect((await a.call('friends:request', { username: 'Ben' })).error).toBe('already_requested');
    expect((await a.call('friends:request', { username: 'Ann' })).error).toBe('cannot_friend_self');
    expect((await a.call('friends:request', { username: 'Nobody' })).error).toBe('user_not_found');
    expect((await b.call('friends:list')).friends).toEqual([{ username: 'Ann', status: 'incoming', online: true }]);
    expect((await a.call('friends:accept', { username: 'Ben' })).error).toBe('no_request'); // requester can't accept their own request
    expect((await b.call('friends:accept', { username: 'Ann' })).ok).toBe(true);
    expect((await a.call('friends:list')).friends[0]).toMatchObject({ username: 'Ben', status: 'friend', online: true });
    expect((await a.call('friends:remove', { username: 'Ben' })).ok).toBe(true);
    expect((await a.call('friends:list')).friends).toHaveLength(0);
  });

  it('unlocks come from level, equipping is validated, and the equipped colour is used in the match', async () => {
    const lvl = repo.register('Lvl');
    await repo.applyMatchResult(lvl.id, 'k', { mode: 'coop', wave: 5, duration: 60, won: false, place: 1, kills: 0, deaths: 0, built: 0, gathered: 0, revives: 0, bossKills: 0, xp: 1400 }); // level 3
    const c = await signIn(lvl.token);
    expect((await c.call('account:equip', { id: 'color_gold', equipped: true })).error).toBe('not_unlocked'); // needs level 8
    expect((await c.call('account:equip', { id: 'color_mint', equipped: true })).ok).toBe(true);
    const created = await c.call('lobby:create', { mode: 'coop', isPrivate: true });
    await c.call('lobby:start');
    await c.waitFor('match:init');
    const game = server.rooms.rooms.get(created.room.code).game;
    expect(game.players.get(c.session.id).color).toBe('#5fd6a2');
    expect((await c.call('account:equip', { id: 'color_mint', equipped: 'yes' })).error).toBe('invalid_request');
  });
});

describe('the most xp a match can bring', () => {
  it('is what you earned by playing; double xp and finished challenges come on top, for guests and accounts', async () => {
    const max = repo.register('Maxi'), [a, b] = [await signIn(max.token), await TestClient.connect(server.url, 'Guest')];
    clients.push(b);
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    await b.call('lobby:join', { code: room.code });
    await b.call('lobby:ready', { ready: true });
    await a.call('lobby:start');
    await Promise.all([a, b].map((c) => c.waitFor('match:init')));
    const { game } = server.rooms.rooms.get(room.code);
    game.special = { id: 'double_xp', name: 'Double XP', xp: 2 };
    for (const p of game.players.values()) {
      game.addXp(p, XP.match - 10); game.addXp(p, 500);
      expect(p.xpEarned).toBe(XP.match);
      Object.assign(p, { kills: 5000, built: 5000, gathered: 50000, revives: 500, bossKills: 100 });
    }
    game.buildings.damage(game.buildings.coreOf('coop'), 1e7, null);
    for (const c of [a, b]) {
      const { done } = await c.waitFor('challenges', (x) => x.done);
      expect(done.length).toBeGreaterThan(1);
      const extra = done.reduce((n, d) => n + d.xp, 0), all = XP.match * 2 + extra;
      const p = await c.waitFor('progress', (x) => x.gained > 0);
      expect(p.gained).toBe(all);
      expect(p.xp).toBe(all);
      expect(p.season.xp).toBeGreaterThanOrEqual(all);
    }
    expect((await repo.getProfile(max.id)).history[0].xp_earned).toBeGreaterThan(XP.match * 2);
  });
});

describe('boss kills and boss assists', () => {
  it('count on the profile, whether you finish the match or leave it', async () => {
    const [ka, kb] = ['Slayer', 'Helper'].map((n) => repo.register(n));
    const [a, b] = [await signIn(ka.token), await signIn(kb.token)];
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    await b.call('lobby:join', { code: room.code });
    await b.call('lobby:ready', { ready: true });
    await a.call('lobby:start');
    await Promise.all([a, b].map((c) => c.waitFor('match:init')));
    const { game } = server.rooms.rooms.get(room.code), who = game.players.get(a.session.id);
    const boss = () => game.killZombie(game.zsys.spawn('boss', 'coop', 300, 300), who);
    boss(); boss();
    expect(await a.waitFor('match:notice', (n) => n.k === 'boss')).toMatchObject({ kill: true });
    expect(await b.waitFor('match:notice', (n) => n.k === 'boss')).toMatchObject({ kill: false });
    await b.call('lobby:leave');
    await b.waitFor('match:rewards');
    boss();
    game.buildings.damage(game.buildings.coreOf('coop'), 1e7, null);
    const { players } = await a.waitFor('match:end');
    expect(players.map((p) => [p.name, p.bossKills, p.bossAssists]).sort()).toEqual([['Helper', 0, 2], ['Slayer', 3, 0]]);
    await a.waitFor('match:rewards');
    const stats = async (c) => { const { stats: s } = (await c.call('account:profile')).profile; return [s.boss_kills, s.boss_assists]; };
    expect(await stats(a)).toEqual([3, 0]);
    expect(await stats(b)).toEqual([0, 2]);
  });
});

describe('rules parity: MemoryRepo vs SupabaseRepo on the real migrations', () => {
  const match = (o) => ({ mode: 'coop', duration: 90, place: 1, deaths: 0, built: 1, gathered: 1, revives: 0, bossKills: 0, wave: 1, kills: 0, won: false, xp: 0, ...o });
  let pg, sql;
  beforeAll(async () => { pg = await pgClient(); sql = new SupabaseRepo({ client: pg }); });
  afterAll(async () => { await pg.db.close(); });

  it('produces identical xp / coins / level / unlocks for the same inputs', async () => {
    const mem = new MemoryRepo();
    const m = mem.register('Parity');
    const uid = await pg.user('44444444-4444-4444-4444-444444444444', 'Parity');
    const cases = [
      { wave: 1, kills: 3, won: false, xp: 20 }, { wave: 8, kills: 41, won: true, xp: 700 }, { wave: 30, kills: 400, won: true, xp: 9000 },
      { wave: 12, kills: 100, won: false, xp: 1500 }, { wave: 25, kills: 900, won: true, xp: XP.match * 2 + 2000 }, { wave: 200, kills: 5000, won: true, xp: 4000 }, { wave: 1, xp: 1e9 }, { wave: 1, xp: -5 },
    ];
    for (const [i, c] of cases.entries()) {
      const want = await mem.applyMatchResult(m.id, `k${i}`, match(c));
      expect(await sql.applyMatchResult(uid, `k${i}`, match(c)), JSON.stringify(c)).toEqual(want);
    }
    const [a, b] = [await mem.getProfile(m.id), await sql.getProfile(uid)];
    expect([b.progression.xp, b.progression.coins, b.progression.level]).toEqual([a.progression.xp, a.progression.coins, a.progression.level]);
    expect(await sql.xpSince(uid, 0)).toBe(await mem.xpSince(m.id, 0));
    expect(b.cosmetics.map((c) => c.id).sort()).toEqual(a.cosmetics.map((c) => c.id).sort());
  });

  it('counts boss kills and boss assists the same way, every match once, and never as something you own', async () => {
    const mem = new MemoryRepo(), m = mem.register('Bosses'), uid = await pg.user('77777777-7777-7777-7777-777777777777', 'Bosses');
    const seen = async () => Promise.all([mem.getProfile(m.id), sql.getProfile(uid)].map(async (p) => { const { stats: s } = await p; return [s.matches_played, s.boss_kills, s.boss_assists]; }));
    expect(await seen()).toEqual([[0, 0, 0], [0, 0, 0]]);
    for (const [key, o] of [['a', { bossKills: 1, bossAssists: 2 }], ['b', { bossAssists: 3 }], ['b', { bossAssists: 3 }], ['c', { bossKills: 2, bossAssists: 0 }], ['d', {}]]) {
      await mem.applyMatchResult(m.id, key, match(o)); await sql.applyMatchResult(uid, key, match(o));
    }
    expect(await seen()).toEqual([[4, 3, 5], [4, 3, 5]]);
    const s = { accountId: uid };
    await new AccountService({ repo: sql, sessions: new SessionStore() }).refreshLook(s);
    expect(s.owned).toEqual([]);
  });

  it('a match can bring more than the 5,000 xp the database function saves: once, and the season and the clan race count it too', async () => {
    const uid = await pg.user('55555555-5555-5555-5555-555555555555', 'Bigmatch');
    expect((await sql.createClan(uid, 'Big Match', 'BIGM')).ok).toBe(true);
    const r = await sql.applyMatchResult(uid, 'big', match({ wave: 20, xp: 12600 }));
    expect(r).toMatchObject({ applied: true, xp: 12600, level: levelForXp(12600), leveled_up: true });
    for (let i = 0; i < 2; i++) expect((await sql.applyMatchResult(uid, 'big', match({ wave: 20, xp: 12600 }))).applied).toBe(false); // sent again: nothing more
    expect((await sql.getProfile(uid)).progression.xp).toBe(12600);
    expect(await sql.xpSince(uid, 0)).toBe(12600);
    expect((await pg.from('clan_weekly').select('tag, xp')).data).toEqual([{ tag: 'BIGM', xp: 12600 }]);
  });

  it('skill trees and what starting over costs: the same in both', async () => {
    const mem = new MemoryRepo(), m = mem.register('Tree'), uid = await pg.user('88888888-8888-8888-8888-888888888888', 'Tree');
    for (const [repo, id] of [[mem, m.id], [sql, uid]]) {
      expect(Object.values(await repo.getMarks(id, ['skills_trunk', 'skills_medic'])).every((n) => n === 0)).toBe(true);
      expect(await repo.moveMark(id, 'skills_trunk', 0, 3)).toBe(true);
      expect(await repo.moveMark(id, 'skills_medic', 0, 2 ** 18 - 1)).toBe(true); // as big as such a number gets
      expect(await repo.moveMark(id, 'skills_trunk', 0, 9)).toBe(false); // somebody was faster
      expect(await repo.getMarks(id, ['skills_trunk', 'skills_medic'])).toEqual({ skills_trunk: 3, skills_medic: 2 ** 18 - 1 });
      expect(await repo.moveMark(id, 'skills_trunk', 3, 0)).toBe(true);
      expect(await repo.moveMark(id, 'skills_trunk', 0, 1)).toBe(true); // from nothing again, with the row still there
      expect(await repo.addCoins(id, 150)).toBe(150);
      expect(await repo.spendCoins(id, 100)).toBe(50);
      expect(await repo.spendCoins(id, 100)).toBe(null);
      expect((await repo.getProfile(id)).progression.coins).toBe(50);
    }
    const seen = { accountId: uid, look: null }; // the rows of the tree are no looks
    await new AccountService({ repo: sql, sessions: new SessionStore() }).refreshLook(seen);
    expect(seen.owned).toEqual([]);
  });

  it('adds the rest of the xp even if something else changes it at the same moment', async () => {
    const uid = await pg.user('66666666-6666-6666-6666-666666666666', 'Busy');
    let pokes = 0;
    const busy = { ...pg, from: (table) => {
      const q = pg.from(table);
      if (table !== 'player_progression') return q;
      const update = q.update.bind(q);
      q.update = (row) => { // another match of theirs is saved between reading and writing
        const u = update(row), go = u._go.bind(u);
        if ('xp' in row && pokes < 2) u._go = async () => { pokes++; await pg.db.query('update public.player_progression set xp = xp + 100 where user_id = $1', [uid]); return go(); };
        return u;
      };
      return q;
    } };
    const r = await new SupabaseRepo({ client: busy }).applyMatchResult(uid, 'busy', match({ xp: 7000 }));
    expect(pokes).toBe(2);
    expect(r.xp).toBe(7000);
    expect((await sql.getProfile(uid)).progression.xp).toBe(7200);
  });
});

describe('one global level and ranked play', () => {
  it('a signed-in player starts the match at their account level, and the menu level updates right after the match', async () => {
    const u = repo.register('Lev');
    await repo.applyMatchResult(u.id, 'seed-xp', { mode: 'coop', wave: 1, duration: 10, won: false, place: 1, kills: 0, deaths: 0, built: 0, gathered: 0, revives: 0, bossKills: 0, xp: 1400 }); // level 3
    const c = await signIn(u.token);
    expect(c.session).toMatchObject({ level: 3, rp: 0 });
    const created = await c.call('lobby:create', { mode: 'coop', isPrivate: true });
    await c.call('lobby:start');
    const init = await c.waitFor('match:init');
    expect(init.players[0].lv).toBe(3);
    const game = server.rooms.rooms.get(created.room.code).game;
    const p = game.players.get(c.session.id);
    expect(p.level).toBe(3);
    game.addXp(p, 1200); // 2600 total: still level 3 (level 4 needs 3150)
    expect(p.level).toBe(3);
    game.addXp(p, 600);
    expect(p.level).toBe(4); // levels up mid-match on the same global curve
    game.buildings.damage(game.buildings.coreOf('coop'), 1e6, null);
    const prog = await c.waitFor('progress');
    expect(prog).toMatchObject({ account: true, xp: 3200, level: 4 });
    // the look check uses the new level straight away (no sign-out needed)
    const r = await c.call('look:set', { hat: 'bandana', color: 'teal', skin: 'none' });
    expect(r.look).toMatchObject({ hat: 'bandana', color: 'teal' });
  });

  it('ranked needs an account, only matches ranked with ranked, and moves rank points', async () => {
    const g = await TestClient.connect(server.url, 'GuestR'); clients.push(g);
    expect(await g.call('lobby:quick', { mode: 'coop', ranked: true })).toMatchObject({ ok: false, error: 'sign_in_for_ranked' });
    const u = repo.register('Ranker');
    const c = await signIn(u.token);
    expect(await c.call('lobby:create', { mode: 'coop', isPrivate: true, ranked: true })).toMatchObject({ ok: false });
    const q = await c.call('lobby:quick', { mode: 'coop', ranked: true });
    expect(q.ok).toBe(true);
    expect(q.room.ranked).toBe(true);
    // a classic quick match never lands in the ranked lobby
    const other = await signIn(repo.register('Classic1').token);
    const cq = await other.call('lobby:quick', { mode: 'coop' });
    expect(cq.room.code).not.toBe(q.room.code);
    await c.call('lobby:start');
    await c.waitFor('match:init');
    const game = server.rooms.rooms.get(q.room.code).game;
    expect(game.ranked).toBe(true);
    game.maxWave = 12; game.cleared = 12; // ranked co-op scores the highest wave cleared
    game.buildings.damage(game.buildings.coreOf('coop'), 1e6, null);
    const reward = await c.waitFor('match:rewards');
    expect(reward.rank.delta).toBeGreaterThan(0);
    expect(reward.rank.rp).toBe(reward.rank.delta);
    expect((await c.call('account:profile')).profile.progression.rank_points).toBe(reward.rank.rp);
    expect((await c.call('leaderboard:get', { sort: 'rank_points' })).rows[0].username).toBe('Ranker');
  });

  it('leaving a ranked match early costs rank points; classic matches never change them', async () => {
    const u = repo.register('Quitter');
    await repo.applyRank(u.id, 'start', 100);
    const c = await signIn(u.token);
    const q = await c.call('lobby:quick', { mode: 'competitive', ranked: true });
    const d = await signIn(repo.register('Stayer').token);
    expect((await d.call('lobby:quick', { mode: 'competitive', ranked: true })).room.code).toBe(q.room.code);
    await d.call('lobby:ready', { ready: true });
    await c.call('lobby:start');
    await c.waitFor('match:init');
    await c.call('lobby:leave');
    const r = await c.waitFor('match:rewards');
    expect(r.rank.delta).toBe(-30);
    expect(r.rank.rp).toBe(70);
    // with waves cleared it is worth what they are worth
    const { code } = (await c.call('lobby:quick', { mode: 'coop', ranked: true })).room;
    await c.call('lobby:start');
    await c.waitFor('match:init', (m) => m.code === code);
    const coop = server.rooms.rooms.get(code).game;
    coop.maxWave = 9; coop.cleared = 8;
    await c.call('lobby:leave');
    const w = await c.waitFor('match:rewards', (x) => x.rank.delta !== -30);
    expect(w.rank.delta).toBeGreaterThan(20);
    expect(w.rank.rp).toBe(70 + w.rank.delta);
    // classic
    const before = (await d.call('account:profile')).profile.progression.rank_points;
    expect(before).toBeGreaterThanOrEqual(0);
    const k = await signIn(repo.register('Casual').token);
    const kq = await k.call('lobby:create', { mode: 'coop', isPrivate: true });
    await k.call('lobby:start');
    await k.waitFor('match:init');
    const kg = server.rooms.rooms.get(kq.room.code).game;
    kg.maxWave = 20;
    kg.buildings.damage(kg.buildings.coreOf('coop'), 1e6, null);
    const kr = await k.waitFor('match:rewards');
    expect(kr.rank).toBeUndefined();
    expect((await k.call('account:profile')).profile.progression.rank_points).toBe(0);
  });
});

describe('clans through the account service', async () => {
  const { MemoryRepo } = await import('../src/services/MemoryRepo.js');
  const { AccountService } = await import('../src/services/AccountService.js');
  it('create, join by tag, see members, clan board, leave; the tag goes on the session', async () => {
    const repo = new MemoryRepo();
    const a = repo.register('Alice'), b = repo.register('Bobby');
    const sessions = { byId: new Map(), get: () => null };
    const svc = new AccountService({ repo, sessions });
    const sa = { accountId: a.id, connected: true }, sb = { accountId: b.id, connected: true };
    sessions.byId.set('a', sa); sessions.byId.set('b', sb);
    expect((await svc.createClan({ accountId: null }, { name: 'Crew', tag: 'CRW' })).error).toBe('not_signed_in');
    expect((await svc.createClan(sa, { name: 'Night Crew', tag: 'NC' })).ok).toBe(true);
    expect(sa.clanTag).toBe('NC');
    expect((await svc.joinClan(sb, { tag: 'XX' })).error).toBe('clan_not_found');
    expect((await svc.joinClan(sb, { tag: 'NC' })).ok).toBe(true);
    const c = await svc.clan(sb);
    expect(c.clan.members.map((m) => [m.username, m.role, m.me])).toEqual([['Alice', 'owner', false], ['Bobby', 'member', true]]);
    expect(c.clan.members.every((m) => m.id === undefined)).toBe(true); // ids stay on the server
    expect((await svc.clanBoard({ sort: 'highest_wave' })).rows[0]).toMatchObject({ tag: 'NC', members: 2 });
    expect((await svc.leaveClan(sa)).ok).toBe(true);
    expect(sa.clanTag).toBe(null);
    expect((await svc.clan(sb)).clan.owner).toBe(true);
  });
});
