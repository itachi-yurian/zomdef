import { randomUUID } from 'node:crypto';
import { COSMETICS, levelForXp, rewardFor, XP_CAP } from './rewards.js';
import { xpForLevel } from '@zd/shared';

/**
 * In-memory implementation of the account repository (same contract as SupabaseRepo).
 * Used by tests and for running the backend without a database: accounts then live only as
 * long as the process. It mirrors the SQL rules (idempotent rewards, caps, unlock levels).
 */
export class MemoryRepo {
  constructor() {
    this.users = new Map(); // id -> {id, username, stats, prog, cosmetics:Map(id->equipped), history:[]}
    this.keys = new Set();
    this.friends = []; // {a, b, status}  a requested b
    this.tokens = new Map(); // access token -> user id (test double for Supabase auth)
    this.clans = new Map(); // id -> {id, name, tag, owner, members: [{id, role, at}]}
    this._at = 0;
    this.now = () => Date.now(); // tests move the clock
  }

  /** Test helper: registers a user and returns an access token. */
  register(username) {
    const id = randomUUID();
    const u = {
      id, username,
      stats: { matches_played: 0, wins: 0, kills: 0, deaths: 0, highest_wave: 0, buildings_built: 0, resources_gathered: 0, revives: 0, boss_kills: 0, boss_assists: 0, play_seconds: 0 },
      prog: { xp: 0, level: 1, coins: 0, rank_points: 0, ranked_played: 0 },
      rankKeys: new Map(), // match key -> {delta, rp_after, at}
      marks: new Map(), // notes the server keeps in the inventory (see SeasonService)
      cosmetics: new Map(),
      history: [],
      items: new Set(),
    };
    this.users.set(id, u);
    for (const c of COSMETICS) if (c.unlock_level <= 1) u.cosmetics.set(c.id, false);
    const token = `tok_${id}`;
    this.tokens.set(token, id);
    return { id, token };
  }

  async verifyAccessToken(token) {
    const id = this.tokens.get(token);
    const u = id && this.users.get(id);
    if (!u) throw new Error('invalid_token');
    return { id: u.id, username: u.username };
  }

  async applyMatchResult(userId, matchKey, d) {
    const u = this.users.get(userId);
    if (!u) return { applied: false };
    const key = `${matchKey}|${userId}`;
    if (this.keys.has(key)) return { applied: false };
    this.keys.add(key);
    const { xp, coins } = rewardFor(d);
    const s = u.stats;
    s.matches_played++; if (d.won) s.wins++;
    s.kills += Math.max(0, d.kills); s.deaths += Math.max(0, d.deaths);
    s.highest_wave = Math.max(s.highest_wave, Math.max(0, d.wave));
    s.buildings_built += Math.max(0, d.built); s.resources_gathered += Math.max(0, d.gathered);
    s.revives += Math.max(0, d.revives); s.boss_kills += Math.max(0, d.bossKills); s.boss_assists += Math.max(0, d.bossAssists ?? 0);
    s.play_seconds += Math.max(0, d.duration);
    const old = u.prog.level;
    u.prog.xp += xp; u.prog.coins += coins; u.prog.level = levelForXp(u.prog.xp);
    for (const c of COSMETICS) if (c.unlock_level <= u.prog.level && !u.cosmetics.has(c.id)) u.cosmetics.set(c.id, false);
    u.history.unshift({ at: this.now(), match_key: matchKey, mode: d.mode, wave: d.wave, won: d.won, kills: d.kills, xp_earned: xp, coins_earned: coins });
    return { applied: true, xp, coins, level: u.prog.level, leveled_up: u.prog.level > old };
  }

  async applyRank(userId, matchKey, delta) {
    const u = this.users.get(userId);
    if (!u) throw new Error('no_user');
    if (!u.rankKeys.has(matchKey)) {
      u.prog.rank_points = Math.max(0, u.prog.rank_points + Math.max(-100, Math.min(100, delta)));
      u.prog.ranked_played++;
      u.rankKeys.set(matchKey, { delta, rp_after: u.prog.rank_points, at: this.now() });
    }
    return u.prog.rank_points;
  }

  async startWith(userId, { xp, coins, wave }) {
    const u = this.users.get(userId);
    if (!u || u.prog.xp || u.prog.coins) return false;
    Object.assign(u.prog, { xp, coins, level: levelForXp(xp) });
    u.stats.highest_wave = wave;
    return true;
  }

  async rename(userId, from, to) {
    const u = this.users.get(userId), other = this._byName(to);
    if (other && other !== u) return { ok: false, error: 'username_taken' };
    if (u?.username !== from) return { ok: false, error: 'has_a_name' };
    u.username = to;
    return { ok: true };
  }

  async erase(userId) {
    this.users.delete(userId);
    this.friends = this.friends.filter((f) => f.a !== userId && f.b !== userId);
    for (const [t, id] of this.tokens) if (id === userId) this.tokens.delete(t);
  }

  async getProfile(userId) {
    const u = this.users.get(userId);
    if (!u) return null;
    return {
      username: u.username, stats: { ...u.stats }, progression: { ...u.prog, nextLevelXp: xpForLevel(u.prog.level + 1) },
      cosmetics: COSMETICS.filter((c) => u.cosmetics.has(c.id)).map((c) => ({ id: c.id, name: c.name, kind: c.kind, value: c.value, equipped: u.cosmetics.get(c.id) })),
      history: u.history.slice(0, 10),
    };
  }

  async equipCosmetic(userId, id, equipped) {
    const u = this.users.get(userId);
    const c = COSMETICS.find((x) => x.id === id);
    if (!u || !c || !u.cosmetics.has(id)) return { ok: false, error: 'not_unlocked' };
    if (equipped) for (const o of COSMETICS) if (o.kind === c.kind && u.cosmetics.has(o.id)) u.cosmetics.set(o.id, false);
    u.cosmetics.set(id, equipped);
    return { ok: true };
  }

  async leaderboard(sort = 'kills', limit = 20) {
    const rows = [...this.users.values()].map((u) => ({ username: u.username, kills: u.stats.kills, wins: u.stats.wins, highest_wave: u.stats.highest_wave, matches_played: u.stats.matches_played, level: u.prog.level, rank_points: u.prog.rank_points }));
    return rows.sort((a, b) => b[sort] - a[sort]).slice(0, limit);
  }

  // ---- playing fair (see FairPlay) ----
  async accountByName(name) { const u = this._byName(name); return u && { id: u.id, username: u.username }; }
  async namesOf(ids) { return new Map(ids.filter((id) => this.users.has(id)).map((id) => [id, this.users.get(id).username])); }
  async unfriend(a, b) { this.friends = this.friends.filter((f) => !((f.a === a && f.b === b) || (f.a === b && f.b === a))); }
  async clanByTag(tag) { const c = [...this.clans.values()].find((x) => x.tag === tag); return c ? { name: c.name, tag: c.tag } : null; }
  async renameClan(tag, name, to) {
    const all = [...this.clans.values()], c = all.find((x) => x.tag === tag);
    if (!c || all.some((x) => x !== c && (x.tag === to || x.name.toLowerCase() === name.toLowerCase()))) return false;
    Object.assign(c, { name, tag: to });
    return true;
  }

  _byName(name) { return [...this.users.values()].find((u) => u.username.toLowerCase() === name.toLowerCase()) ?? null; }

  async listFriends(userId) {
    const out = [];
    for (const f of this.friends) {
      if (f.a !== userId && f.b !== userId) continue;
      const other = this.users.get(f.a === userId ? f.b : f.a);
      out.push({ id: other.id, username: other.username, status: f.status === 'accepted' ? 'friend' : f.a === userId ? 'outgoing' : 'incoming' });
    }
    return out;
  }

  async requestFriend(userId, name) {
    const t = this._byName(name);
    if (!t) return { ok: false, error: 'user_not_found' };
    if (t.id === userId) return { ok: false, error: 'cannot_friend_self' };
    const ex = this.friends.find((f) => (f.a === userId && f.b === t.id) || (f.a === t.id && f.b === userId));
    if (ex) {
      if (ex.status === 'pending' && ex.b === userId) { ex.status = 'accepted'; return { ok: true, status: 'friend' }; } // they had already asked us
      return { ok: false, error: 'already_requested' };
    }
    this.friends.push({ a: userId, b: t.id, status: 'pending' });
    return { ok: true, status: 'outgoing' };
  }

  async acceptFriend(userId, name) {
    const t = this._byName(name);
    const f = t && this.friends.find((x) => x.a === t.id && x.b === userId && x.status === 'pending');
    if (!f) return { ok: false, error: 'no_request' };
    f.status = 'accepted';
    return { ok: true };
  }

  async removeFriend(userId, name) {
    const t = this._byName(name);
    const i = t ? this.friends.findIndex((x) => (x.a === userId && x.b === t.id) || (x.a === t.id && x.b === userId)) : -1;
    if (i < 0) return { ok: false, error: 'not_friends' };
    this.friends.splice(i, 1);
    return { ok: true };
  }

  // ---- clans (mirrors 0004_clans.sql) ----
  _clanOf(userId) { return [...this.clans.values()].find((c) => c.members.some((m) => m.id === userId)) ?? null; }

  async getClan(userId) {
    const c = this._clanOf(userId);
    if (!c) return { ok: true, clan: null };
    return { ok: true, clan: { name: c.name, tag: c.tag, owner: c.owner === userId, members: c.members.map((m) => ({ id: m.id, username: this.users.get(m.id)?.username ?? '?', role: m.role })) } };
  }

  async createClan(userId, name, tag) {
    tag = tag.toUpperCase();
    if (this._clanOf(userId)) return { ok: false, error: 'already_in_clan' };
    if ([...this.clans.values()].some((c) => c.tag === tag)) return { ok: false, error: 'tag_taken' };
    if ([...this.clans.values()].some((c) => c.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'name_taken' };
    const id = randomUUID();
    this.clans.set(id, { id, name, tag, owner: userId, members: [{ id: userId, role: 'owner', at: this._at++, joined: this.now() }] });
    return { ok: true };
  }

  async joinClan(userId, tag) {
    if (this._clanOf(userId)) return { ok: false, error: 'already_in_clan' };
    const c = [...this.clans.values()].find((x) => x.tag === tag.toUpperCase());
    if (!c) return { ok: false, error: 'clan_not_found' };
    if (c.members.length >= 20) return { ok: false, error: 'clan_full' };
    c.members.push({ id: userId, role: 'member', at: this._at++, joined: this.now() });
    return { ok: true };
  }

  async leaveClan(userId) {
    const c = this._clanOf(userId);
    if (!c) return { ok: false, error: 'not_in_clan' };
    const me = c.members.find((m) => m.id === userId);
    c.members = c.members.filter((m) => m.id !== userId);
    if (!c.members.length) this.clans.delete(c.id);
    else if (me.role === 'owner') { c.members[0].role = 'owner'; c.owner = c.members[0].id; }
    return { ok: true };
  }

  async clanLeaderboard(sort = 'highest_wave', limit = 20) {
    const rows = [...this.clans.values()].map((c) => {
      const st = c.members.map((m) => this.users.get(m.id)?.stats).filter(Boolean);
      return { name: c.name, tag: c.tag, members: c.members.length, highest_wave: Math.max(0, ...st.map((x) => x.highest_wave)), kills: st.reduce((a, x) => a + x.kills, 0), wins: st.reduce((a, x) => a + x.wins, 0) };
    });
    const col = ['highest_wave', 'kills', 'wins', 'members'].includes(sort) ? sort : 'highest_wave';
    return { ok: true, rows: rows.sort((a, b) => b[col] - a[col]).slice(0, limit) };
  }

  /** This week's clan race and last week's winner (mirrors the clan_weekly view in 0005). */
  async clanWeekly(limit = 20) {
    const { start, prev } = weekStarts(this.now());
    const sum = (c, from, to) => c.members.reduce((a, m) => a + (this.users.get(m.id)?.history ?? [])
      .filter((h) => h.at >= Math.max(from, m.joined ?? 0) && h.at < to).reduce((x, h) => x + h.xp_earned, 0), 0);
    const all = [...this.clans.values()];
    const rows = all.map((c) => ({ name: c.name, tag: c.tag, xp: sum(c, start, Infinity) })).filter((r) => r.xp > 0).sort((a, b) => b.xp - a.xp);
    const last = all.map((c) => ({ name: c.name, tag: c.tag, xp: sum(c, prev, start) })).filter((r) => r.xp > 0).sort((a, b) => b.xp - a.xp)[0] ?? null;
    return { ok: true, rows: rows.slice(0, limit), champion: last };
  }

  // ---- coin shop (mirrors buy_item in 0005) ----
  async ownedItems(userId) { const u = this.users.get(userId); return u ? [...u.items, ...[...u.marks].filter(([, n]) => n > 0).map(([id]) => id)] : []; } // (both are rows of the same table)
  async buyItem(userId, id, price) {
    const u = this.users.get(userId);
    if (!u) return { ok: false, error: 'no_profile' };
    if (u.items.has(id)) return { ok: false, error: 'already_owned' };
    if (u.prog.coins < price) return { ok: false, error: 'not_enough_coins' };
    u.prog.coins -= price;
    u.items.add(id);
    return { ok: true, coins: u.prog.coins };
  }
  async addCoins(userId, n) { const u = this.users.get(userId); u.prog.coins += n; return u.prog.coins; }
  async spendCoins(userId, n) { return (this.users.get(userId)?.prog.coins ?? 0) < n ? null : this.addCoins(userId, -n); }

  // ---- seasons (see SeasonService) ----
  async xpSince(userId, from) { return (this.users.get(userId)?.history ?? []).filter((h) => h.at >= from).reduce((a, h) => a + h.xp_earned, 0); }
  async getMark(userId, id) { return this.users.get(userId)?.marks.get(id) ?? 0; }
  async getMarks(userId, ids) { return Object.fromEntries(ids.map((id) => [id, this.users.get(userId)?.marks.get(id) ?? 0])); }
  async moveMark(userId, id, from, to) {
    const m = this.users.get(userId)?.marks;
    if (!m || (m.get(id) ?? 0) !== from) return false;
    m.set(id, to);
    return true;
  }
  async rankResult(userId, key) { return this.users.get(userId)?.rankKeys.get(key) ?? null; }
  async rankedBetween(userId, from, to) { return [...(this.users.get(userId)?.rankKeys ?? [])].filter(([k, r]) => !k.startsWith('season:') && r.at >= from && r.at < to).length; }
  async claimRankResult(userId, key, delta, after) {
    const u = this.users.get(userId);
    if (!u || u.rankKeys.has(key)) return false;
    u.rankKeys.set(key, { delta, rp_after: after, at: this.now() });
    return true;
  }
  async moveRank(userId, from, to) {
    const u = this.users.get(userId);
    if (!u || u.prog.rank_points !== from) return false;
    u.prog.rank_points = to;
    return true;
  }
  /** Accounts with more rank points than `above` that have no result with this key yet. */
  async ranksWithout(key, above) { return [...this.users.values()].filter((u) => u.prog.rank_points > above && !u.rankKeys.has(key)).map((u) => u.id); }
}

/** Monday 00:00 UTC of this week and of last week, in ms. */
export function weekStarts(ms) {
  const DAY = 86400000, day = Math.floor(ms / DAY), dow = (new Date(ms).getUTCDay() + 6) % 7;
  const start = (day - dow) * DAY;
  return { start, prev: start - 7 * DAY };
}
export { XP_CAP };
