import { describe, it, expect, afterAll, afterEach, beforeAll } from 'vitest';
import { SKILL_IDS, isAutoName, learnSkill, levelCoinsBetween, levelForXp, seasonAt, skillNumbers, xpForLevel } from '@zd/shared';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { SessionStore } from '../src/auth/SessionStore.js';
import { AccountService } from '../src/services/AccountService.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';
import { SeasonService } from '../src/services/SeasonService.js';
import { SkillService } from '../src/services/SkillService.js';
import { SupabaseRepo } from '../src/services/SupabaseRepo.js';
import { startServer, TestClient } from './helpers.js';
import { pgClient } from './pgrest.helpers.js';

const SECRET = 'sign-in-secret', tokens = new ProgressTokens(SECRET);
const season = seasonAt(Date.now()).n;
const tree = learnSkill(learnSkill({}, SKILL_IDS[0]), SKILL_IDS[0]);
/** A guest at level 7 with some of everything. */
const had = { xp: xpForLevel(7) + 90, stage: 6, coins: 340, owned: ['dog', 'party_hat'], paid: 7, skills: tree, season: { n: season, xp: 2600, tier: 4 } };

describe('a guest makes an account', () => {
  const repo = new MemoryRepo(), clients = [];
  let server;
  beforeAll(async () => { server = await startServer({ accountRepo: repo, progressSecret: SECRET }); });
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });
  afterAll(() => server.close());
  const signIn = async (who, progress) => { const c = await new TestClient(server.url, { accessToken: who.token, progress }).ready(); clients.push(c); return c; };

  it('and goes on where they were: level, coins, looks, waves, skills and season', async () => {
    const ann = repo.register('Ann'), c = await signIn(ann, tokens.signSession(had));
    expect(c.session).toMatchObject({ signedIn: true, xp: had.xp, level: 7, stage: 6, coins: 340, moved: { level: 7, coins: 340 }, skills: skillNumbers(tree), season: { n: season, xp: 2600, tier: 4 } });
    expect(c.session.owned.sort()).toEqual(['dog', 'party_hat']); // (and no pet for the level: that one is sold)
    expect(c.session.levelCoins).toBe(undefined); // its levels were paid already
    expect(repo.users.get(ann.id).stats.highest_wave).toBe(6);
    c.close();
    const again = await signIn(ann, tokens.signSession(had)); // the device hasn't forgotten it yet, or it is another one
    expect(again.session).toMatchObject({ xp: had.xp, coins: 340 });
    expect(again.session.moved).toBe(undefined);
  });

  it('levels the guest was not paid for yet are paid, once', async () => {
    const bea = repo.register('Bea'), c = await signIn(bea, tokens.signSession({ ...had, paid: 5 }));
    expect(c.session.coins).toBe(340 + levelCoinsBetween(5, 7));
    expect(c.session.levelCoins).toBe(levelCoinsBetween(5, 7));
  });

  it('an account that has something keeps that, and nobody can write their own progress', async () => {
    const cid = repo.register('Cid'); repo.users.get(cid.id).prog.xp = 500;
    const c = await signIn(cid, tokens.signSession(had));
    expect(c.session.xp).toBe(500);
    expect(c.session.moved).toBe(undefined);
    const dan = repo.register('Dan'), d = await signIn(dan, new ProgressTokens('mine').signSession(had));
    expect(d.session).toMatchObject({ xp: 0, coins: 0 });
    const eve = repo.register('Eve'), e = await signIn(eve, tokens.signSession({ xp: 0, coins: 0 }));
    expect(e.session.moved).toBe(undefined); // nothing to take along
  });

  it('a season that is over stays behind', async () => {
    const fay = repo.register('Fay'), c = await signIn(fay, tokens.signSession({ ...had, season: { n: season - 1, xp: 2600, tier: 4 } }));
    expect(c.session.season).toMatchObject({ n: season, xp: 0, tier: 0 });
    expect(c.session.xp).toBe(had.xp);
  });

  it('whoever came without a name chooses one, once', async () => {
    const gil = repo.register('player_1a2b3c'), hal = repo.register('Hal'), c = await signIn(gil), h = await signIn(hal);
    expect(c.session).toMatchObject({ username: 'player_1a2b3c', newName: true });
    expect(h.session.newName).toBe(undefined);
    expect(await h.call('account:name', { username: 'Halina' })).toEqual({ ok: false, error: 'has_a_name' });
    expect((await c.call('account:name', { username: 'x' })).error).toBe('invalid_request');
    expect((await c.call('account:name', { username: 'Sh1t Lord' })).error).toBe('name_not_allowed');
    expect((await c.call('account:name', { username: 'player_ffffff' })).error).toBe('name_not_allowed');
    expect((await c.call('account:name', { username: 'hal' })).error).toBe('username_taken');
    expect(await c.call('account:name', { username: 'Gil' })).toEqual({ ok: true, username: 'Gil' });
    expect(repo.users.get(gil.id).username).toBe('Gil');
    expect(JSON.stringify((await c.call('lobby:create', { mode: 'coop', isPrivate: true })).room)).toContain('"Gil"');
    expect((await c.call('account:name', { username: 'Gilbert' })).error).toBe('has_a_name');
    const guest = await TestClient.connect(server.url, 'Ina'); clients.push(guest);
    expect((await guest.call('account:name', { username: 'Inaa' })).error).toBe('not_signed_in');
  });

  it('an account can be deleted, but not in the middle of a match; its clan and its friends go on', async () => {
    const jan = repo.register('Jan'), kim = repo.register('Kim'), c = await signIn(jan), k = await signIn(kim), other = await signIn(jan), gone = new Promise((r) => { c.socket.on('disconnect', r); });
    await other.call('clan:create', { name: 'The Jans', tag: 'JAN' });
    await k.call('clan:join', { tag: 'JAN' });
    await other.call('friends:request', { username: 'Kim' });
    await other.call('lobby:create', { mode: 'coop', isPrivate: true });
    await other.call('lobby:start');
    expect((await other.call('account:delete', { sure: true })).error).toBe('after_the_match');
    expect((await other.call('account:delete', {})).error).toBe('invalid_request');
    await other.call('lobby:leave');
    expect(await other.call('account:delete', { sure: true })).toEqual({ ok: true });
    await gone; // the same account on another device
    expect(repo.users.has(jan.id)).toBe(false);
    expect((await k.call('clan:get')).clan).toMatchObject({ tag: 'JAN', owner: true });
    expect((await k.call('friends:list')).friends).toEqual([]);
    await expect(new TestClient(server.url, { accessToken: jan.token }).ready()).rejects.toThrow('invalid_token');
  });
});

describe('the same on the real tables', () => {
  let client, repo;
  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  beforeAll(async () => { client = await pgClient(); repo = new SupabaseRepo({ client }); }, 30000);
  afterAll(() => client.db.close());

  it('an account without a name gets an automatic one, and may change it to one nobody has', async () => {
    await client.user(uuid(1), undefined); await client.user(uuid(2), 'Bob');
    const auto = (await repo.getProfile(uuid(1))).username;
    expect(isAutoName(auto)).toBe(true);
    expect(await repo.rename(uuid(1), auto, 'bob')).toEqual({ ok: false, error: 'username_taken' });
    expect(await repo.rename(uuid(1), auto, 'Lu_cy')).toEqual({ ok: true });
    expect((await repo.getProfile(uuid(1))).username).toBe('Lu_cy');
    expect(await repo.rename(uuid(1), auto, 'Lucia')).toEqual({ ok: false, error: 'has_a_name' });
  });

  it('guest progress is written once, with everything that belongs to it', async () => {
    await client.user(uuid(3), 'Mia');
    const sessions = new SessionStore(), seasons = new SeasonService({ repo }), skills = new SkillService({ repo }), accounts = new AccountService({ repo, sessions, seasons, skills });
    skills.rooms = { levelOf: (s) => levelForXp(s.xp ?? 0), skillsChanged() {} };
    const first = sessions.create('Mia', { accountId: uuid(3) });
    await accounts.signIn(first, had);
    expect(first).toMatchObject({ xp: had.xp, coins: 340, stage: 6, moved: { level: 7, coins: 340 }, skills: tree });
    expect(first.season).toMatchObject({ n: season, xp: 2600, tier: 4 });
    const p = await repo.getProfile(uuid(3));
    expect(p.progression).toMatchObject({ xp: had.xp, level: 7, coins: 340 });
    expect(p.stats.highest_wave).toBe(6);

    const next = sessions.create('Mia', { accountId: uuid(3) });
    await accounts.signIn(next, { ...had, xp: 999999, coins: 99999 });
    expect(next).toMatchObject({ xp: had.xp, coins: 340, stage: 6, skills: tree });
    expect(next.season).toMatchObject({ xp: 2600, tier: 4 });
    expect(next.owned.sort()).toEqual(['dog', 'party_hat']);
    expect(await repo.startWith(uuid(3), { xp: 5, coins: 5, wave: 5 })).toBe(false);
  });
});
