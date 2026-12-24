import { seasonAt, seasonOf, seasonTier, seasonReward, seasonRankStart, rankFor, SEASON_RANK_COINS, SEASON_TIERS_BEFORE } from '@zd/shared';

/** The inventory row that remembers which steps an account was given: season number × 100 + steps. */
const MARK = 'season_steps';
/** The same from when the track had 20 steps. Whoever was past its end got only a few coins there: they get the new steps. */
const OLD_MARK = 'season_pass';
/** What an account had earned in a season as a guest, before it was made: season number × ROOM + xp. */
const GUEST_MARK = 'season_guest', ROOM = 1e7;
/** Up to this many points nothing is taken away when the ranks start over. */
const UNTOUCHED = 300;

/**
 * Seasons: xp that moves a player along the month's reward track, and ranks that start over softly.
 *
 * Guests carry their season in their signed progress token. For accounts the xp is simply what their matches
 * since the 1st earned; the steps already given are remembered in the database, and moved on before any coins are
 * paid, so nothing is ever given twice. `session.season` = {n, xp, tier}: season, xp in it, steps given.
 */
export class SeasonService {
  constructor({ repo = null, now = () => Date.now() } = {}) {
    this.repo = repo;
    this.now = now;
    this.swept = 0; // the season whose rank reset has been started for everybody
    this.sweeping = Promise.resolve(0);
  }

  /** What the client gets to see. */
  view(session) {
    const s = session.season;
    return s ? { n: s.n, xp: s.xp, tier: s.tier, ...(session.rankStart?.n === s.n ? { rank: session.rankStart } : null) } : null;
  }

  // ---- guests ----------------------------------------------------------------------------------
  /** Adds `xp` to a guest's season (a new month starts at zero) and gives what that is worth: the new steps. */
  guest(session, xp = 0) {
    const { n } = seasonAt(this.now());
    if (session.season?.n !== n) session.season = { n, xp: 0, tier: 0 };
    const s = session.season;
    s.xp += Math.max(0, Math.floor(xp));
    const got = steps(n, s.tier, seasonTier(s.xp));
    s.tier += got.length;
    for (const r of got) {
      if (r.item) session.owned = [...new Set([...(session.owned ?? []), r.item])];
      else session.coins = (session.coins ?? 0) + r.coins;
    }
    return got;
  }

  // ---- accounts --------------------------------------------------------------------------------
  /** Reads an account's season and gives the steps it is owed. Returns those. */
  async load(session) {
    const { n, start } = seasonAt(this.now());
    const id = session.accountId, [xp, marks] = await Promise.all([this.repo.xpSince(id, start), this.repo.getMarks(id, [MARK, GUEST_MARK])]);
    const mark = marks[MARK] ?? 0, before = marks[GUEST_MARK] ?? 0;
    session.season = { n, xp: xp + (Math.floor(before / ROOM) === n ? before % ROOM : 0), tier: await this._given(id, n, mark), mark };
    return this._pay(session);
  }

  /** A new account takes along the season its player had as a guest (`had`: {n, xp, tier}). */
  async move(session, had) {
    const { n } = seasonAt(this.now()), id = session.accountId;
    if (had?.n !== n) return;
    await this.repo.moveMark(id, GUEST_MARK, 0, n * ROOM + Math.min(had.xp, ROOM - 1));
    if (had.tier) await this.repo.moveMark(id, MARK, 0, n * 100 + Math.min(had.tier, 99));
    await this.load(session);
  }

  /** The steps of season `n` this account was given already. */
  async _given(id, n, mark) {
    if (Math.floor(mark / 100) === n) return mark % 100;
    const old = mark ? 0 : await this.repo.getMark(id, OLD_MARK);
    return Math.floor(old / 100) === n ? Math.min(SEASON_TIERS_BEFORE, old % 100) : 0;
  }

  /** After a match that earned `xp` (already in the match history). */
  async add(session, xp) {
    const { n } = seasonAt(this.now());
    if (session.season?.n !== n) return this.load(session); // signed in before the month changed (or never read)
    session.season.xp += Math.max(0, xp);
    return this._pay(session);
  }

  async _pay(session) {
    const s = session.season, id = session.accountId;
    for (let tries = 0; tries < 4; tries++) {
      const got = steps(s.n, s.tier, seasonTier(s.xp));
      if (!got.length) return got;
      // looks first: they can only be given once anyway. Then the marker: only one of several servers or tabs gets past it.
      for (const r of got) if (r.item) await this.repo.buyItem(id, r.item, 0);
      const mark = s.n * 100 + s.tier + got.length;
      if (await this.repo.moveMark(id, MARK, s.mark, mark)) {
        s.mark = mark; s.tier += got.length;
        const coins = got.reduce((a, r) => a + (r.coins ?? 0), 0);
        if (coins) await this.repo.addCoins(id, coins);
        return got;
      }
      s.mark = await this.repo.getMark(id, MARK);
      s.tier = await this._given(id, s.n, s.mark);
    }
    return [];
  }

  // ---- ranks -----------------------------------------------------------------------------------
  /**
   * A new season's rank for one account: half of everything above Silver III is gone, and the rank they finished
   * with is paid in coins. Happens once per season (its result row can be written only once).
   * Returns {n, from, to, coins, fresh} if their rank started over this season (`fresh`: just now), otherwise null.
   */
  async startRank(userId, points = null) {
    const { n, start } = seasonAt(this.now()), key = `season:${n}`;
    if (n <= 1) return null; // the first season has nothing to start over from
    const coinsFor = async (rp) => ((await this.repo.rankedBetween(userId, seasonOf(n - 1).start, start)) ? SEASON_RANK_COINS[rankFor(rp).tier] ?? 0 : 0);
    const done = await this.repo.rankResult(userId, key);
    if (done) {
      const from = done.rp_after - done.delta;
      return from > 0 ? { n, from, to: done.rp_after, coins: await coinsFor(from), fresh: false } : null;
    }
    let from = points ?? await this._points(userId);
    if (from <= 0) return null;
    if (!(await this.repo.rankedBetween(userId, 0, start))) { await this.repo.claimRankResult(userId, key, 0, 0); return null; } // all of it is from this season
    const to = seasonRankStart(from);
    if (!(await this.repo.claimRankResult(userId, key, to - from, to))) return this.startRank(userId); // somebody else did it at this very moment
    const out = { n, from, to, coins: await coinsFor(from), fresh: true };
    for (let i = 0; i < 4 && seasonRankStart(from) !== from; i++) { // (their points can only have moved if a match ended right now)
      if (await this.repo.moveRank(userId, from, seasonRankStart(from))) break;
      from = await this._points(userId);
    }
    if (out.coins) await this.repo.addCoins(userId, out.coins);
    return out;
  }

  async _points(userId) { return (await this.repo.getProfile(userId))?.progression?.rank_points ?? 0; }

  /** At sign-in and before a ranked result counts. True if coins were paid. */
  async rank(session) {
    const { n } = seasonAt(this.now());
    if (session.rankSeason === n || n <= 1) return false;
    const r = await this.startRank(session.accountId, session.rp ?? null);
    session.rankSeason = n;
    session.rankStart = r && { n, from: r.from, to: r.to, coins: r.coins };
    if (r?.fresh) session.rp = r.to;
    return !!(r?.fresh && r.coins);
  }

  /** Once per season and server start: everybody who hasn't signed in yet, so the leaderboard starts over too. */
  sweep() {
    const { n } = seasonAt(this.now());
    if (n <= 1 || !this.repo) return Promise.resolve(0);
    if (this.swept !== n) {
      this.swept = n;
      this.sweeping = this._sweep(n).catch((e) => { this.swept = 0; console.error('[seasons] could not start the new rank season', e.message); return 0; });
    }
    return this.sweeping;
  }

  async _sweep(n) {
    let count = 0;
    for (const id of await this.repo.ranksWithout(`season:${n}`, UNTOUCHED)) if ((await this.startRank(id))?.fresh) count++;
    if (count) console.log(`[seasons] season ${n}: ${count} ranks started over`);
    return count;
  }
}

function steps(n, from, to) {
  const out = [];
  for (let t = from + 1; t <= to; t++) out.push(seasonReward(n, t));
  return out;
}
