import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { seasonAt, seasonOf, seasonTier, seasonTierXp, seasonXpFor, seasonTrack, seasonRankStart, lookItem, ownable, SEASON_THEMES, SEASON_TIERS, RANK_TIERS, SEASON_RANK_COINS, LOOK_KINDS } from '@zd/shared';
import { startServer, TestClient } from './helpers.js';
import { pgClient } from './pgrest.helpers.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';
import { SupabaseRepo } from '../src/services/SupabaseRepo.js';
import { SeasonService } from '../src/services/SeasonService.js';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';

const DAY = 86400000;
const { start: DEC, end: JAN } = seasonOf(1);
const FEB = seasonOf(2).end;

describe('the calendar and the track', () => {
  it('every month (UTC) is a season; December 2026 was the first', () => {
    expect(seasonAt(Date.UTC(2026, 11, 1))).toMatchObject({ n: 1, month: 11, year: 2026 });
    expect(seasonAt(Date.UTC(2026, 11, 31, 23, 59, 59)).n).toBe(1);
    expect(seasonAt(Date.UTC(2027, 0, 1))).toMatchObject({ n: 2, month: 0, year: 2027, start: JAN });
    expect(seasonAt(Date.UTC(2027, 11, 24)).looks).toEqual(seasonOf(1).looks); // the looks come back a year later
  });

  it('has a theme for every month whose four looks exist, are only given by the server, and are in no other month', () => {
    const seen = new Set();
    expect(SEASON_THEMES.length).toBe(12);
    SEASON_THEMES.forEach((t, month) => {
      for (const kind of ['color', 'skin', 'pet', 'hat']) {
        const it = lookItem(t[kind]);
        expect(it, t[kind]).toMatchObject({ kind, season: month });
        expect(it.price).toBeUndefined();
        expect(ownable(t[kind])).toBe(true);
        expect(t[kind]).toMatch(/^[a-z_]{2,20}$/); // what the messages and the database accept
        expect(seen.has(t[kind])).toBe(false);
        seen.add(t[kind]);
      }
    });
  });

  it('no two looks share an id', () => {
    const ids = Object.values(LOOK_KINDS).flat().map((x) => x.id).filter((id) => id !== 'none');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('the track has 20 steps that get longer, four of them looks, and goes on with coins', () => {
    const track = seasonTrack(1);
    expect(track.length).toBe(SEASON_TIERS);
    expect(track.filter((r) => r.item).map((r) => [r.tier, r.kind])).toEqual([[5, 'color'], [10, 'skin'], [15, 'pet'], [20, 'hat']]);
    for (const r of track) expect(r.item ? 1 : r.coins, `step ${r.tier}`).toBeGreaterThan(0);
    for (let t = 1; t <= SEASON_TIERS; t++) {
      expect(seasonTier(seasonTierXp(t))).toBe(t);
      expect(seasonTier(seasonTierXp(t) - 1)).toBe(t - 1);
    }
    expect(seasonTier(seasonXpFor(23))).toBe(23);
    expect(seasonTier(1e9)).toBe(99);
  });

  it('ranks start over softly: nobody gains, nobody below silver loses, the order stays', () => {
    let last = -1;
    for (let rp = 0; rp <= 5000; rp += 25) {
      const to = seasonRankStart(rp);
      expect(to).toBeLessThanOrEqual(rp);
      expect(to).toBeGreaterThanOrEqual(last);
      if (rp <= 300) expect(to).toBe(rp);
      last = to;
    }
    for (const t of RANK_TIERS) expect(SEASON_RANK_COINS[t.id], t.id).toBeGreaterThan(0);
  });
});

describe('guests', () => {
  it('earn steps from match xp, keep them in the signed token, and start over in a new month', () => {
    let now = DEC + 5 * DAY;
    const seasons = new SeasonService({ now: () => now }), s = { coins: 10, owned: [] };
    expect(seasons.guest(s, 100)).toEqual([]);
    expect(seasons.guest(s, 2700).map((r) => r.tier)).toEqual([1, 2, 3, 4, 5]);
    expect(s).toMatchObject({ season: { n: 1, xp: 2800, tier: 5 }, coins: 10 + 30 + 30 + 40 + 40, owned: ['candy_red'] });
    const tokens = new ProgressTokens('k');
    const back = tokens.read(tokens.sign(2800, 0, s.coins, s.owned, s.season));
    expect(back).toMatchObject({ season: { n: 1, xp: 2800, tier: 5 }, owned: ['candy_red'] });
    const again = { coins: back.coins, owned: back.owned, season: back.season };
    expect(seasons.guest(again, 0)).toEqual([]); // nothing twice
    now = JAN + 1000;
    expect(seasons.guest(again, 500).map((r) => r.tier)).toEqual([1]);
    expect(again).toMatchObject({ season: { n: 2, xp: 500, tier: 1 }, owned: ['candy_red'] }); // the look stays
  });

  it('a token without a season (or with a broken one) still counts', () => {
    const tokens = new ProgressTokens('k');
    expect(tokens.read(tokens.sign(900, 3))).toMatchObject({ xp: 900, stage: 3, season: null });
    expect(tokens.read(tokens.sign(900, 3, 0, [], { n: 1, xp: -5, tier: 'x' }))).toMatchObject({ xp: 900, season: null });
  });
});

/** The same account story on the in-memory repository and on the real tables. */
const ID = '11111111-1111-1111-1111-111111111111', ID2 = '22222222-2222-2222-2222-222222222222';
const repos = {
  async memory() {
    const repo = new MemoryRepo(), ids = [repo.register('Ann').id, repo.register('Ben').id];
    return {
      repo, ids, clock: (t) => { repo.now = () => t; },
      match: (id, key, xp) => repo.applyMatchResult(id, key, { mode: 'coop', wave: 1, duration: 60, won: false, place: 0, kills: 0, deaths: 0, built: 0, gathered: 0, revives: 0, bossKills: 0, xp }),
      ranked: async (id, points) => { for (let i = 0; points > 0; i++, points -= 100) await repo.applyRank(id, `m${i}-${repo.now()}`, Math.min(100, points)); },
      coins: async (id) => repo.users.get(id).prog.coins,
    };
  },
  async database() {
    const client = await pgClient(), repo = new SupabaseRepo({ client }), ids = [await client.user(ID, 'Ann'), await client.user(ID2, 'Ben')];
    let now = null;
    const at = async (sql, args) => { const r = await client.db.query(sql, args); return r.rows; };
    return {
      repo, ids, clock: (t) => { now = new Date(t).toISOString(); },
      match: async (id, key, xp) => {
        const r = await repo.applyMatchResult(id, key, { mode: 'coop', wave: 1, duration: 60, won: false, place: 0, kills: 0, deaths: 0, built: 0, gathered: 0, revives: 0, bossKills: 0, xp });
        await at('update public.match_history set finished_at = $1 where match_key = $2', [now, key]);
        return r;
      },
      ranked: async (id, points) => {
        for (let i = 0; points > 0; i++, points -= 100) { const key = `m${i}-${now}`; await repo.applyRank(id, key, Math.min(100, points)); await at('update public.rank_results set created_at = $1 where match_key = $2 and user_id = $3', [now, key, id]); }
      },
      coins: async (id) => (await at('select coins from public.player_progression where user_id = $1', [id]))[0].coins,
    };
  },
};

for (const kind of Object.keys(repos)) {
  describe(`accounts (${kind})`, () => {
    let w, seasons, now;
    const go = (t) => { now = t; w.clock(t); };
    beforeAll(async () => { w = await repos[kind](); seasons = new SeasonService({ repo: w.repo, now: () => now }); }, 120000);

    it('the season counts what the matches of this month earned, and gives every step once', async () => {
      const [ann] = w.ids;
      go(DEC - DAY); await w.match(ann, 'nov', 4000); // last month's xp is not in it
      go(DEC + DAY); await w.match(ann, 'a', 1500);
      const start = await w.coins(ann), one = { accountId: ann }, two = { accountId: ann };
      const got = await Promise.all([seasons.load(one), seasons.load(two)]); // two tabs at once
      expect(got.flat().map((r) => r.tier).sort()).toEqual([1, 2, 3]);
      expect(await w.coins(ann)).toBe(start + 100);
      expect(one.season).toMatchObject({ n: 1, xp: 1500 });
      await w.match(ann, 'b', 5000);
      const before = await w.coins(ann);
      expect((await seasons.add(one, 5000)).map((r) => r.item ?? r.coins)).toEqual([40, 'candy_red', 40, 50, 50, 50]);
      expect(await w.coins(ann)).toBe(before + 230);
      expect(await w.repo.ownedItems(ann)).toContain('candy_red');
      expect(await seasons.load(two)).toEqual([]); // the other tab: already given
      expect(seasons.view(two)).toEqual({ n: 1, xp: 6500, tier: 9 });
    });

    it('a new month starts at zero, also for somebody who is still signed in', async () => {
      const [ann] = w.ids, s = { accountId: ann };
      go(JAN - 1000); await seasons.load(s);
      go(JAN + 60000); await w.match(ann, 'jan', 450);
      expect((await seasons.add(s, 450)).map((r) => r.tier)).toEqual([1]);
      expect(seasons.view(s)).toEqual({ n: 2, xp: 450, tier: 1 });
      expect(await seasons.load({ accountId: ann })).toEqual([]);
    });

    it('ranks start over once a season, with coins for the rank somebody played for', async () => {
      const [ann, ben] = w.ids;
      go(DEC + 3 * DAY);
      await w.ranked(ann, 800); // gold
      const coins = await w.coins(ann), s = { accountId: ann, rp: 800 };
      expect(await seasons.rank(s)).toBe(false); // season 1: nothing to start over from
      go(JAN + 5 * DAY);
      expect(await seasons.rank(s)).toBe(true);
      expect(s).toMatchObject({ rp: 550, rankStart: { n: 2, from: 800, to: 550, coins: SEASON_RANK_COINS.gold } });
      expect(await w.coins(ann)).toBe(coins + SEASON_RANK_COINS.gold);
      expect(await w.repo.applyRank(ann, 'later', 40)).toBe(590);
      const back = { accountId: ann, rp: 590 };
      expect(await seasons.rank(back)).toBe(false); // the next sign-in: told again, but nothing happens
      expect(back).toMatchObject({ rp: 590, rankStart: { n: 2, from: 800, to: 550, coins: SEASON_RANK_COINS.gold } });
      expect(await w.coins(ann)).toBe(coins + SEASON_RANK_COINS.gold);
      // somebody whose points are all from this season keeps them
      await w.ranked(ben, 500);
      const b = { accountId: ben, rp: 500 };
      expect(await seasons.rank(b)).toBe(false);
      expect(b).toMatchObject({ rp: 500, rankStart: null });
    });

    it('the ones who stay away are reset too, before anybody sees the ranked leaderboard', async () => {
      const [ann, ben] = w.ids;
      go(FEB + DAY);
      expect(await Promise.all([seasons.sweep(), seasons.sweep()])).toEqual([2, 2]); // (one run, asked for twice)
      expect((await w.repo.getProfile(ann)).progression.rank_points).toBe(300 + 145);
      expect((await w.repo.getProfile(ben)).progression.rank_points).toBe(400);
      expect(await new SeasonService({ repo: w.repo, now: () => now }).sweep()).toBe(0); // a restarted server finds nothing to do
      go(FEB + 40 * DAY); // March: two more months away cost one step each, and nobody is paid for a season they didn't play
      const coins = await w.coins(ben), s = { accountId: ben, rp: 400 };
      expect(await seasons.rank(s)).toBe(false);
      expect(s.rankStart).toEqual({ n: 4, from: 400, to: 350, coins: 0 });
      expect(await w.coins(ben)).toBe(coins);
    });
  });
}

describe('over the wire', () => {
  const open = [];
  afterEach(async () => { for (const x of open.splice(0)) await x.close(); });
  /** Ends the running match of a client's room with this much xp for everybody. */
  const finish = (server, code, xp) => {
    const { game } = server.rooms.rooms.get(code);
    for (const p of game.players.values()) p.xpEarned = xp;
    game.finish({ reason: 'test', winnerId: null });
  };

  it('a guest sees the season move after a match and gets the look', async () => {
    const now = DEC + 20 * DAY, server = await startServer({ now: () => now, resultsLingerMs: 200, gameRules: { firstPrepSeconds: 9999 } });
    const c = await TestClient.connect(server.url, 'Gina');
    open.push(c, server);
    expect(c.session.season).toEqual({ n: 1, xp: 0, tier: 0 });
    const { room } = await c.call('lobby:create', { mode: 'coop', isPrivate: true });
    await c.call('lobby:start');
    await c.waitFor('match:init');
    finish(server, room.code, 3000);
    const p = await c.waitFor('progress');
    expect(p.season).toMatchObject({ n: 1, tier: seasonTier(p.season.xp) });
    expect(p.seasonGot.map((r) => r.tier)).toEqual([1, 2, 3, 4, 5]);
    expect(p.owned).toContain('candy_red');
    expect((await c.call('look:set', { hat: 'none', color: 'candy_red', skin: 'none', pet: 'drone_gift' })).look).toEqual({ hat: 'none', color: 'candy_red', skin: 'none', pet: 'none' }); // the pet isn't theirs yet
    // the same progress on a new connection
    const d = await TestClient.connect(server.url, 'Gina', { progress: p.token });
    open.unshift(d);
    expect(d.session).toMatchObject({ season: p.season, owned: ['candy_red'] });
    expect(await d.call('season:get')).toMatchObject({ ok: true, season: p.season, rp: null });
  });

  it('an account gets it from the database, and hears about its new rank', async () => {
    let now = DEC + 20 * DAY;
    const repo = new MemoryRepo(), ann = repo.register('Ann');
    repo.now = () => now;
    const server = await startServer({ accountRepo: repo, now: () => now, resultsLingerMs: 200, gameRules: { firstPrepSeconds: 9999 } });
    const c = await new TestClient(server.url, { accessToken: ann.token }).ready();
    open.push(c, server);
    const { room } = await c.call('lobby:create', { mode: 'coop', isPrivate: true });
    await c.call('lobby:start');
    await c.waitFor('match:init');
    finish(server, room.code, 900);
    const p = await c.waitFor('progress');
    expect(p).toMatchObject({ account: true, season: { n: 1, tier: seasonTier(p.season.xp) } });
    expect(p.seasonGot.length).toBeGreaterThanOrEqual(2);
    expect(p.owned).toEqual([]); // the server's own notes in the inventory are nobody's business
    await repo.applyRank(ann.id, 'r1', 100); await repo.applyRank(ann.id, 'r2', 100); await repo.applyRank(ann.id, 'r3', 100); await repo.applyRank(ann.id, 'r4', 100);
    now = JAN + DAY;
    expect(await c.call('season:get')).toMatchObject({ ok: true, season: { n: 2, xp: 0, tier: 0, rank: { from: 400, to: 350, coins: SEASON_RANK_COINS.silver } }, rp: 350 });
  });
});
