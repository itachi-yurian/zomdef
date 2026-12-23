import { describe, it, expect, afterAll, afterEach } from 'vitest';
import { PETS, SHOP_ITEMS, DEFAULT_LOOK, TUTORIAL, levelCoinsBetween, lookUnlocked, petInfo, sanitizeLook, shopAt, shopItem, unlocksAt, xpForLevel } from '@zd/shared';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';
import { SupabaseRepo } from '../src/services/SupabaseRepo.js';
import { AccountService } from '../src/services/AccountService.js';
import { SessionStore } from '../src/auth/SessionStore.js';
import { botMembers } from '../src/game/bots/roster.js';
import { startServer, TestClient } from './helpers.js';
import { pgClient } from './pgrest.helpers.js';

const SECRET = 'pet-secret', tokens = new ProgressTokens(SECRET);
const CLOTHES = { hat: 'none', color: 'auto', skin: 'none' };
/** A token as the server signed them before pets were sold. */
function oldToken(xp, coins = 0, owned = []) {
  const body = Buffer.from(JSON.stringify({ v: 1, xp, st: 0, c: coins, o: owned, iat: 1 })).toString('base64url');
  return `${body}.${tokens._sig(body)}`;
}

describe('the rules', () => {
  const sold = PETS.filter((p) => p.price);

  it('no pet is free, and the first ones come at level 3', () => {
    expect(DEFAULT_LOOK.pet).toBe('none');
    for (const p of PETS.filter((q) => petInfo(q.id))) expect(!!(p.price || p.wave || p.gift), p.id).toBe(true);
    expect(sold.map((p) => [p.name, p.level, p.price])).toEqual([
      ['Rusty', 3, 100], ['Choco', 3, 150], ['Buzz', 5, 300], ['Shadow', 8, 500], ['Neon', 12, 800], ['Night Eye', 16, 1200], ['Goldie', 20, 2000], ['Spooky', 24, 2600], ['Stardust', 28, 3500],
      ['Snowball', 35, 4000], ['Toxin', 45, 4500], ['Magma', 55, 5000], ['Frostbite', 65, 5500], ['Golden Paw', 75, 6000], ['Ruby Eye', 85, 7000],
    ]);
    expect(TUTORIAL.reward.coins).toBeGreaterThanOrEqual(Math.min(...sold.map((p) => p.price))); // the training pays for the first one
  });

  it('a level alone never gives one: you are told what you can buy then', () => {
    for (const p of sold) {
      expect(lookUnlocked(p, 99, 99)).toBe(false);
      expect(unlocksAt(p.level).some((u) => u.kind === 'pet')).toBe(false);
      expect(shopAt(p.level).map((it) => it.id)).toContain(p.id);
      expect(shopItem(p.id)).toMatchObject({ kind: 'pet', price: p.price, level: p.level });
    }
    expect(shopAt(1)).toEqual([]); // (what was always there is no news)
    expect(shopAt(4)).toEqual([]);
    for (const it of SHOP_ITEMS) expect(it.level, it.id).toBeGreaterThanOrEqual(1);
  });

  it('you wear one only while it is yours', () => {
    expect(sanitizeLook({ ...CLOTHES, pet: 'dog' }, 99, 99).pet).toBe('none');
    expect(sanitizeLook({ ...CLOTHES, pet: 'dog' }, 1, 0, ['dog']).pet).toBe('dog');
  });

  it('bots have one when their level allows it', () => {
    const pets = (level) => Array.from({ length: 40 }, (_, i) => botMembers('ABCD', 5, i + 1, [{ xp: xpForLevel(level) }])).flat().map((b) => b.look.pet);
    for (const bot of Array.from({ length: 40 }, (_, i) => botMembers('ABCD', 5, i + 1, [{ xp: xpForLevel(3) }])).flat()) {
      const p = PETS.find((q) => q.id === bot.look.pet);
      expect(xpForLevel(p.level), p.name).toBeLessThanOrEqual(bot.xp);
    }
    expect(pets(12).filter((id) => id !== 'none').length).toBeGreaterThan(80);
    expect(pets(12)).not.toContain('dog_undead'); // that one is earned
  });
});

describe('in the shop', () => {
  let server;
  const clients = [];
  const guest = async (progress, name = 'Pia') => { const c = await TestClient.connect(server.url, name, { progress }); clients.push(c); return c; };
  const signIn = async (who) => { const c = await new TestClient(server.url, { accessToken: who.token }).ready(); clients.push(c); return c; };
  const repo = new MemoryRepo();
  const up = async () => { server ??= await startServer({ accountRepo: repo, progressSecret: SECRET }); };
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });
  afterAll(async () => { await server?.close(); });

  it('takes the level first, then the coins', async () => {
    await up();
    const low = await guest(tokens.sign(xpForLevel(3) - 1, 0, 5000, [], null, 2));
    expect(await low.call('shop:buy', { id: 'dog' })).toEqual({ ok: false, error: 'level_too_low' });
    expect(await low.call('shop:get')).toMatchObject({ coins: 5000, owned: [] });
    expect((await low.call('look:set', { ...CLOTHES, pet: 'dog' })).look.pet).toBe('none');

    const c = await guest(tokens.sign(xpForLevel(3), 0, 120, [], null, 3));
    expect((await c.call('shop:buy', { id: 'dog_choco' })).error).toBe('not_enough_coins');
    expect((await c.call('shop:buy', { id: 'drone' })).error).toBe('level_too_low');
    const r = await c.call('shop:buy', { id: 'dog' });
    expect(r).toMatchObject({ ok: true, coins: 20, owned: ['dog'] });
    expect((await c.call('look:set', { ...CLOTHES, pet: 'dog' })).look.pet).toBe('dog');
    expect((await c.call('look:set', CLOTHES)).look.pet).toBe('dog'); // an older version of the game says nothing when it is the dog
    expect((await c.call('look:set', { ...CLOTHES, pet: 'none' })).look.pet).toBe('none');

    const again = await guest(r.progress); // and he is still theirs the next time
    expect(again.session).toMatchObject({ coins: 20, owned: ['dog'] });
  });

  it('accounts pay from their account, with the same rule', async () => {
    await up();
    const ann = repo.register('Ann'), u = repo.users.get(ann.id);
    u.prog.coins = 400;
    const a = await signIn(ann);
    expect((await a.call('shop:buy', { id: 'dog' })).error).toBe('level_too_low');
    expect(u.prog.coins).toBe(400);
    a.close();
    u.prog.xp = xpForLevel(5);
    const b = await signIn(ann);
    expect(b.session.owned).toEqual([]); // reaching a level gives no pet
    expect(await b.call('shop:buy', { id: 'drone' })).toMatchObject({ ok: true, coins: 400 + levelCoinsBetween(1, 5) - 300, owned: ['drone'] });
  });

  it('new players have none in a match', async () => {
    await up();
    const c = await guest(undefined, 'Newbie');
    await c.call('look:set', CLOTHES);
    await c.call('lobby:create', { mode: 'coop', isPrivate: true });
    await c.call('lobby:start');
    expect((await c.waitFor('match:init')).players[0].pet).toBe('none');
  });
});

describe('whoever had a pet keeps it', () => {
  it('guests: what their level had given them is theirs, once', () => {
    expect(tokens.read(oldToken(xpForLevel(6), 40, ['party_hat'])).owned).toEqual(['party_hat', 'dog', 'dog_choco', 'drone']);
    expect(tokens.read(oldToken(xpForLevel(13))).owned).toEqual(['dog', 'dog_choco', 'drone', 'drone_night']);
    expect(tokens.read(oldToken(xpForLevel(2))).owned).toEqual(['dog']);
    expect(tokens.read(oldToken(xpForLevel(2), 0, ['dog_shadow'])).owned).toEqual(['dog_shadow', 'dog']); // bought before
    expect(tokens.read(oldToken(0)).owned).toEqual([]); // never played a match
    // from then on it is a token of today: no level gives a pet any more
    const now = tokens.read(tokens.signSession({ xp: xpForLevel(13), owned: ['dog'] }));
    expect(now.owned).toEqual(['dog']);
    expect(tokens.read(tokens.sign(xpForLevel(13))).owned).toEqual([]);
  });

  it('guests, over the network', async () => {
    const server = await startServer({ progressSecret: SECRET });
    try {
      const c = await TestClient.connect(server.url, 'Olli', { progress: oldToken(xpForLevel(4), 70) });
      expect(c.session.owned).toEqual(['dog', 'dog_choco']);
      expect(tokens.read(c.session.progress)).toMatchObject({ coins: 70 + levelCoinsBetween(1, 4), owned: ['dog', 'dog_choco'] });
      expect((await c.call('look:set', { ...CLOTHES, pet: 'dog_choco' })).look.pet).toBe('dog_choco');
      c.close();
    } finally { await server.close(); }
  });

  const signedIn = async (repo, who) => {
    const s = new SessionStore().create('x', { accountId: who.id });
    await new AccountService({ repo, sessions: new SessionStore() }).signIn(s);
    return s;
  };

  it('accounts: once, at the first sign-in after the change', async () => {
    const repo = new MemoryRepo(), ann = repo.register('Ann'), ben = repo.register('Ben');
    repo.users.get(ann.id).prog.xp = xpForLevel(6);
    repo.users.get(ann.id).items.add('dog_shadow');
    expect((await signedIn(repo, ann)).owned.sort()).toEqual(['dog', 'dog_choco', 'dog_shadow', 'drone']);
    repo.users.get(ann.id).prog.xp = xpForLevel(13);
    expect((await signedIn(repo, ann)).owned).not.toContain('drone_night');
    expect((await signedIn(repo, ben)).owned).toEqual([]); // a new account
    repo.users.get(ben.id).prog.xp = xpForLevel(13);
    expect((await signedIn(repo, ben)).owned).toEqual([]);
  });

  it('accounts: the same with the real tables and functions', async () => {
    const client = await pgClient(), repo = new SupabaseRepo({ client });
    const [ann, ben] = [await client.user('aaaaaaaa-0000-4000-8000-000000000001', 'Ann'), await client.user('aaaaaaaa-0000-4000-8000-000000000002', 'Ben')];
    const xp = (id, n) => client.db.query('update public.player_progression set xp = $2, coins = 700 where user_id = $1', [id, n]);
    await xp(ann, xpForLevel(6));
    const a = await signedIn(repo, { id: ann });
    expect([a.owned.sort(), a.coins]).toEqual([['dog', 'dog_choco', 'drone'], 700 + levelCoinsBetween(1, 6)]); // given, not sold
    expect((await signedIn(repo, { id: ben })).owned).toEqual([]);
    await xp(ann, xpForLevel(13)); await xp(ben, xpForLevel(13));
    expect((await signedIn(repo, { id: ann })).owned.sort()).toEqual(['dog', 'dog_choco', 'drone']);
    const b = await signedIn(repo, { id: ben });
    expect(b.owned).toEqual([]);
    expect(await new AccountService({ repo, sessions: new SessionStore() }).buy(b, shopItem('dog_shadow'))).toMatchObject({ ok: true, coins: 700 + levelCoinsBetween(1, 13) - 500, owned: ['dog_shadow'] });
  }, 60000);

  it('accounts: a database that does not answer costs nobody a pet', async () => {
    const repo = new MemoryRepo(), ann = repo.register('Ann');
    repo.users.get(ann.id).prog.xp = xpForLevel(6);
    const { getMark, getProfile, buyItem } = repo, down = async () => { throw new Error('down'); }, log = console.error;
    console.error = () => {};
    try {
      repo.getMark = down;
      expect((await signedIn(repo, ann)).owned).toEqual([]);
      Object.assign(repo, { getMark, getProfile: async () => null });
      await signedIn(repo, ann);
      Object.assign(repo, { getProfile, buyItem: down });
      await signedIn(repo, ann);
    } finally { console.error = log; }
    repo.buyItem = buyItem;
    expect((await signedIn(repo, ann)).owned.sort()).toEqual(['dog', 'dog_choco', 'drone']);
  });
});
