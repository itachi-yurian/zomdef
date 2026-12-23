import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import {
  CLASS_LEVEL, COLLECTION, LAST_STRONGER_LEVEL, LEVELS_WITH_LOOKS, RULES, SHOP_ITEMS, levelBonuses, levelCoins, levelCoinsBetween, levelPay, levelReward, levelStep, skillPoints, xpForLevel,
} from '@zd/shared';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { SessionStore } from '../src/auth/SessionStore.js';
import { AccountService } from '../src/services/AccountService.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';
import { SupabaseRepo } from '../src/services/SupabaseRepo.js';
import { startServer, TestClient } from './helpers.js';
import { pgClient } from './pgrest.helpers.js';

const SECRET = 'level-secret', tokens = new ProgressTokens(SECRET);
const LADDER = Array.from({ length: LEVELS_WITH_LOOKS - 1 }, (_, i) => i + 2);

describe('what a level gives', () => {
  it('every level has something of its own, and coins', () => {
    for (const level of LADDER) {
      const r = levelReward(level);
      expect(r.looks.length + (r.classes ? 1 : 0), `level ${level}`).toBeGreaterThan(0);
      expect(r.coins, `level ${level}`).toBe(Math.min(300, level * 10));
    }
    expect(levelReward(CLASS_LEVEL).classes).toBe(true);
    for (const big of [30, LEVELS_WITH_LOOKS]) expect(levelReward(big).looks.length, `level ${big}`).toBeGreaterThan(1); // (these are the big ones)
    expect(LEVELS_WITH_LOOKS).toBe(100);
  });
  it('nothing is given away before its level, and nothing comes after the last one', () => {
    const all = Object.values(COLLECTION).flat().filter((it) => it.level > 1 && !it.price && !it.gift && !it.wave);
    expect(Math.max(...all.map((it) => it.level))).toBe(LEVELS_WITH_LOOKS);
    expect(LADDER.flatMap((l) => levelReward(l).looks.map((it) => it.id)).sort()).toEqual(all.map((it) => it.id).sort());
    expect(LADDER.flatMap((l) => levelReward(l).shop.map((it) => it.id)).sort()).toEqual(SHOP_ITEMS.filter((it) => it.level > 1).map((it) => it.id).sort());
  });
  it('coins: ten times the level, 300 at most', () => {
    expect([0, 1, 2, 10, 30, 31, 80].map(levelCoins)).toEqual([0, 0, 20, 100, 300, 300, 300]);
    expect([10, 20, 30].map((l) => levelCoinsBetween(1, l))).toEqual([540, 2090, 4640]);
    expect([levelCoinsBetween(4, 4), levelCoinsBetween(9, 4), levelCoinsBetween(0, 2)]).toEqual([0, 0, 20]);
  });
  it('from level 30 on every level takes the same, and none of them makes stronger', () => {
    expect([xpForLevel(30), xpForLevel(31) - xpForLevel(30), xpForLevel(100) - xpForLevel(99), xpForLevel(100)]).toEqual([294350, 10000, 10000, 994350]);
    for (let l = 2; l <= 130; l++) expect(xpForLevel(l + 1) - xpForLevel(l), `level ${l}`).toBeGreaterThan(0);
    for (const l of [31, 60, 100]) expect([levelBonuses(l), skillPoints(l)]).toEqual([levelBonuses(30), skillPoints(30)]);
  });
  it('health and damage up to the last level that makes stronger', () => {
    expect(LAST_STRONGER_LEVEL).toBe(RULES.maxPlayerLevel);
    let hp = levelBonuses(1).maxHp, dmg = 100;
    for (let l = 2; l <= LAST_STRONGER_LEVEL; l++) { const s = levelStep(l); expect(s).toEqual({ hp: 4, damage: 1.5 }); hp += s.hp; dmg += s.damage; }
    expect([hp, dmg / 100]).toEqual([levelBonuses(LAST_STRONGER_LEVEL).maxHp, levelBonuses(LAST_STRONGER_LEVEL).damageMult]);
    expect(levelStep(LAST_STRONGER_LEVEL + 1)).toEqual({ hp: 0, damage: 0 });
  });
});

describe('what somebody is still owed', () => {
  it('everything up to their level, and every level once', () => {
    expect(levelPay(0, 0)).toEqual({ level: 1, coins: 0 });
    expect(levelPay(undefined, undefined)).toEqual({ level: 1, coins: 0 });
    expect(levelPay(xpForLevel(4), 0)).toEqual({ level: 4, coins: 90 });
    expect(levelPay(xpForLevel(5) - 1, 4)).toEqual({ level: 4, coins: 0 });
    expect(levelPay(xpForLevel(6), 4)).toEqual({ level: 6, coins: 110 });
    let paid = 0, coins = 0;
    for (let xp = 0; xp < xpForLevel(12); xp += 777) { const p = levelPay(xp, paid); paid = p.level; coins += p.coins; }
    expect(coins).toBe(levelCoinsBetween(1, paid));
  });
  it('less xp than before never takes a paid level back', () => {
    expect(levelPay(xpForLevel(3), 9)).toEqual({ level: 9, coins: 0 });
  });
});

describe('guests', () => {
  let server;
  const clients = [];
  const guest = async (progress) => { const c = await TestClient.connect(server.url, 'Lea', { progress }); clients.push(c); return c; };
  beforeAll(async () => { server = await startServer({ progressSecret: SECRET }); });
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });
  afterAll(async () => { await server.close(); });

  it('the token knows up to which level they were paid', () => {
    expect(tokens.read(tokens.sign(100)).paid).toBe(0);
    expect(tokens.read(tokens.sign(100, 0, 0, [], null, 7)).paid).toBe(7);
    expect(tokens.read(tokens.signSession({ xp: 100, paid: 3 })).paid).toBe(3);
  });
  it('the levels they had before are paid once, the first time they come back', async () => {
    const a = await guest(tokens.sign(xpForLevel(10), 4, 12));
    expect(a.session).toMatchObject({ level: 10, coins: 552, levelCoins: 540 });
    expect(tokens.read(a.session.progress)).toMatchObject({ xp: xpForLevel(10), stage: 4, coins: 552, paid: 10 });
    const b = await guest(a.session.progress);
    expect(b.session.coins).toBe(552);
    expect(b.session.levelCoins).toBeUndefined();
  });
  it('somebody new gets nothing', async () => {
    const c = await guest(undefined);
    expect(c.session).toMatchObject({ level: 1, coins: 0 });
    expect(c.session.levelCoins).toBeUndefined();
  });
  it('coming back to the same session (a lost connection) pays nothing twice', async () => {
    const a = await guest(tokens.sign(xpForLevel(6)));
    expect(a.session.levelCoins).toBe(200);
    await a.call('lobby:create', { mode: 'coop', isPrivate: true }); // (somebody in a room is waited for)
    a.close();
    const b = new TestClient(server.url, { username: 'Lea', reconnectToken: a.session.token, progress: tokens.sign(xpForLevel(6)) });
    clients.push(b);
    await b.ready();
    expect(b.session.id).toBe(a.session.id);
    expect([b.session.coins, b.session.levelCoins]).toEqual([200, undefined]);
  });
  it('a level reached in a match is paid right after it', async () => {
    const c = await guest(tokens.sign(xpForLevel(3) - 5, 0, 50, [], null, 2));
    expect(c.session.levelCoins).toBeUndefined();
    const { room } = await c.call('lobby:create', { mode: 'coop', isPrivate: true });
    await c.call('lobby:start');
    await c.waitFor('match:init');
    const { game } = server.rooms.rooms.get(room.code);
    game.special = null;
    game.addXp(game.players.get(c.session.id), 400);
    game.buildings.damage(game.buildings.coreOf('coop'), 1e7, null);
    const p = await c.waitFor('progress', (x) => x.gained > 0);
    expect(p).toMatchObject({ level: 3, levelCoins: 30 });
    expect(p.unlocked.map((u) => u.id)).toEqual(levelReward(3).looks.map((u) => u.id));
    const seasonal = (p.seasonGot ?? []).reduce((n, g) => n + (g.coins ?? 0), 0);
    expect(p.coins).toBe(50 + 30 + p.coinsGained + seasonal);
    expect(tokens.read(p.token)).toMatchObject({ coins: p.coins, paid: 3 });
  });
});

describe('accounts', () => {
  const service = (repo) => new AccountService({ repo, sessions: new SessionStore() });
  const signIn = async (repo, id, by = service(repo)) => { const s = new SessionStore().create('x', { accountId: id }); await by.signIn(s); return s; };

  it('are paid for all levels so far at the first sign-in, and never again', async () => {
    const repo = new MemoryRepo(), { id } = repo.register('Ann');
    Object.assign(repo.users.get(id).prog, { xp: xpForLevel(10), coins: 5 });
    const a = await signIn(repo, id), b = await signIn(repo, id);
    expect([a.levelCoins, a.coins]).toEqual([540, 545]);
    expect([b.levelCoins, b.coins]).toEqual([0, 545]);
    repo.users.get(id).prog.xp = xpForLevel(11);
    expect(await signIn(repo, id)).toMatchObject({ levelCoins: 110, coins: 655 });
  });
  it('only once, however many of them come at the same moment', async () => {
    const repo = new MemoryRepo(), { id } = repo.register('Ann');
    repo.users.get(id).prog.xp = xpForLevel(8);
    const all = await Promise.all(Array.from({ length: 5 }, () => signIn(repo, id)));
    expect(all.reduce((n, s) => n + s.levelCoins, 0)).toBe(levelCoinsBetween(1, 8));
    expect(repo.users.get(id).prog.coins).toBe(levelCoinsBetween(1, 8));
  });
  it('a database that does not answer: the coins come the next time', async () => {
    const repo = new MemoryRepo(), { id } = repo.register('Ann'), { getMark, getProfile } = repo, log = console.error;
    repo.users.get(id).prog.xp = xpForLevel(4);
    console.error = () => {};
    try {
      repo.getMark = async () => { throw new Error('down'); };
      expect((await signIn(repo, id)).levelCoins).toBe(0);
      Object.assign(repo, { getMark, getProfile: async () => null });
      expect((await signIn(repo, id)).levelCoins).toBeUndefined();
    } finally { console.error = log; Object.assign(repo, { getMark, getProfile }); }
    expect(repo.users.get(id).prog.coins).toBe(0);
    expect(await signIn(repo, id)).toMatchObject({ levelCoins: 90, coins: 90 });
  });
  it('after a match, together with everything else it brought', async () => {
    const repo = new MemoryRepo(), who = repo.register('Ann'), server = await startServer({ accountRepo: repo, progressSecret: SECRET });
    repo.users.get(who.id).prog.xp = xpForLevel(5) - 20;
    const c = await new TestClient(server.url, { accessToken: who.token }).ready();
    try {
      expect(c.session).toMatchObject({ level: 4, coins: 90, levelCoins: 90 });
      const { room } = await c.call('lobby:create', { mode: 'coop', isPrivate: true });
      await c.call('lobby:start');
      await c.waitFor('match:init');
      const { game } = server.rooms.rooms.get(room.code);
      game.special = null;
      game.addXp([...game.players.values()][0], 300);
      game.buildings.damage(game.buildings.coreOf('coop'), 1e7, null);
      const p = await c.waitFor('progress', (x) => x.account);
      expect(p).toMatchObject({ level: 5, levelCoins: 50 });
      expect(p.coins).toBe(repo.users.get(who.id).prog.coins);
      expect(p.coins).toBeGreaterThanOrEqual(90 + 50 + p.coinsGained);
    } finally { c.close(); await server.close(); }
  });
  it('the same with the real tables and functions', async () => {
    const client = await pgClient(), repo = new SupabaseRepo({ client }), id = await client.user('aaaaaaaa-0000-4000-8000-00000000000a', 'Ann');
    const set = (xp) => client.db.query('update public.player_progression set xp = $2 where user_id = $1', [id, xp]);
    const coins = async () => (await client.db.query('select coins from public.player_progression where user_id = $1', [id])).rows[0].coins;
    await set(xpForLevel(10));
    const both = await Promise.all([signIn(repo, id), signIn(repo, id)]);
    expect(both.map((s) => s.levelCoins).sort()).toEqual([0, 540]);
    expect(Number(await coins())).toBe(540);
    await set(xpForLevel(12));
    expect(await signIn(repo, id)).toMatchObject({ levelCoins: 230, coins: 770 });
    expect((await signIn(repo, id)).levelCoins).toBe(0);
    expect(Number(await coins())).toBe(770);
  }, 60000);
});
