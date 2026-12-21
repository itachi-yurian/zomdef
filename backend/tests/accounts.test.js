import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { startServer, TestClient, sleep } from './helpers.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';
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

describe('rules parity: MemoryRepo vs the SQL migration', () => {
  it('produces identical xp / coins / level / unlocks for the same inputs', async () => {
    const db = new PGlite();
    await db.exec(`
      create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create schema auth; create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    `);
    await db.exec(readFileSync(new URL('../../supabase/migrations/0001_init.sql', import.meta.url), 'utf8'));
    await db.exec(readFileSync(new URL('../../supabase/migrations/0002_level_curve.sql', import.meta.url), 'utf8'));
    const mem = new MemoryRepo();
    const m = mem.register('Parity');
    const uid = '44444444-4444-4444-4444-444444444444';
    await db.exec(`insert into auth.users (id, raw_user_meta_data) values ('${uid}', '{"username":"Parity"}')`);
    const cases = [
      { wave: 1, kills: 3, won: false, xp: 20 }, { wave: 8, kills: 41, won: true, xp: 700 }, { wave: 30, kills: 400, won: true, xp: 9000 },
      { wave: 12, kills: 100, won: false, xp: 1500 }, { wave: 200, kills: 5000, won: true, xp: 4000 },
    ];
    let i = 0;
    for (const c of cases) {
      const d = { mode: 'coop', duration: 90, place: 1, deaths: 0, built: 1, gathered: 1, revives: 0, bossKills: 0, ...c };
      const a = await mem.applyMatchResult(m.id, `k${i}`, d);
      const s = (await db.query('select public.apply_match_result($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) as r', [uid, `k${i}`, 'coop', d.wave, d.duration, d.won, d.place, d.kills, d.deaths, d.built, d.gathered, d.revives, d.bossKills, d.xp])).rows[0].r;
      expect({ xp: s.xp, coins: s.coins, level: s.level, up: s.leveled_up }).toEqual({ xp: a.xp, coins: a.coins, level: a.level, up: a.leveled_up });
      i++;
    }
    const sqlCos = (await db.query('select cosmetic_id from player_cosmetics where user_id = $1 order by 1', [uid])).rows.map((r) => r.cosmetic_id);
    const memCos = (await mem.getProfile(m.id)).cosmetics.map((c) => c.id).sort();
    expect(memCos).toEqual(sqlCos);
    await db.close();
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
