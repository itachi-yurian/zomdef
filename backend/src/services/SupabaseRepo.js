import { createClient } from '@supabase/supabase-js';
import { levelForXp, xpForLevel } from '@zd/shared';

/**
 * Supabase-backed account repository. Uses the SERVICE ROLE key, so it must only ever run on
 * the game server. Reward writes go through the `apply_match_result` SQL function.
 * NOTE: the SQL itself is tested (PGlite); this adapter has NOT been exercised against a hosted
 * Supabase project in this repository's test suite.
 */
/** The match history table only knows the two original modes: newer ones are filed under the closest one. */
const dbMode = (m) => (m === 'coop' || m === 'competitive' ? m : m === 'homes' ? 'coop' : 'competitive');

export class SupabaseRepo {
  constructor({ url, serviceRoleKey, client = null }) {
    this.db = client ?? createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async verifyAccessToken(token) {
    const { data, error } = await this.db.auth.getUser(token);
    if (error || !data?.user) throw new Error('invalid_token');
    const { data: prof } = await this.db.from('profiles').select('id, username').eq('id', data.user.id).maybeSingle();
    if (!prof) throw new Error('no_profile');
    return { id: prof.id, username: prof.username };
  }

  async applyMatchResult(userId, key, d) {
    const { data, error } = await this.db.rpc('apply_match_result', {
      p_user: userId, p_match_key: key, p_mode: dbMode(d.mode), p_wave: d.wave, p_duration: d.duration, p_won: d.won, p_place: d.place ?? 0,
      p_kills: d.kills, p_deaths: d.deaths, p_built: d.built, p_gathered: d.gathered, p_revives: d.revives, p_boss_kills: d.bossKills, p_xp: d.xp,
    });
    if (error) throw new Error(error.message);
    // Levels follow the game's current curve (shared levelForXp). The stored column is kept in step
    // here so the leaderboard agrees even if the database still has an older level formula.
    try {
      const { data: g } = await this.db.from('player_progression').select('xp, level').eq('user_id', userId).maybeSingle();
      if (g) {
        const level = levelForXp(g.xp);
        if (level !== g.level) await this.db.from('player_progression').update({ level }).eq('user_id', userId);
        if (data && typeof data === 'object') { data.leveled_up = level > levelForXp(Math.max(0, g.xp - (data.xp ?? 0))); data.level = level; }
      }
    } catch (e) { console.error('[accounts] could not sync level', e.message); }
    return data;
  }

  /** Ranked result (idempotent per match key): returns the player's new rank points. */
  async applyRank(userId, matchKey, delta) {
    const { data, error } = await this.db.rpc('apply_rank', { p_user: userId, p_match_key: matchKey, p_delta: delta });
    if (error) throw new Error(error.message);
    return Number(data) || 0;
  }

  async getProfile(userId) {
    const [p, s, g, c, h, cat] = await Promise.all([
      this.db.from('profiles').select('username').eq('id', userId).maybeSingle(),
      this.db.from('player_stats').select('*').eq('user_id', userId).maybeSingle(),
      this.db.from('player_progression').select('*').eq('user_id', userId).maybeSingle(),
      this.db.from('player_cosmetics').select('cosmetic_id, equipped').eq('user_id', userId),
      this.db.from('match_history').select('mode, wave, won, kills, xp_earned, coins_earned, finished_at').eq('user_id', userId).order('finished_at', { ascending: false }).limit(10),
      this.db.from('cosmetics').select('*'),
    ]);
    if (!p.data) return null;
    const owned = new Map((c.data ?? []).map((r) => [r.cosmetic_id, r.equipped]));
    return {
      username: p.data.username, stats: s.data, progression: { ...g.data, level: levelForXp(g.data.xp), nextLevelXp: xpForLevel(levelForXp(g.data.xp) + 1) },
      cosmetics: (cat.data ?? []).filter((x) => owned.has(x.id)).map((x) => ({ id: x.id, name: x.name, kind: x.kind, value: x.value, equipped: owned.get(x.id) })),
      history: h.data ?? [],
    };
  }

  async equipCosmetic(userId, id, equipped) {
    const { data: cos } = await this.db.from('cosmetics').select('id, kind').eq('id', id).maybeSingle();
    if (!cos) return { ok: false, error: 'not_unlocked' };
    const { data: own } = await this.db.from('player_cosmetics').select('cosmetic_id').eq('user_id', userId).eq('cosmetic_id', id).maybeSingle();
    if (!own) return { ok: false, error: 'not_unlocked' };
    if (equipped) { // one equipped item per kind
      const { data: same } = await this.db.from('cosmetics').select('id').eq('kind', cos.kind);
      await this.db.from('player_cosmetics').update({ equipped: false }).eq('user_id', userId).in('cosmetic_id', (same ?? []).map((x) => x.id));
    }
    const { error } = await this.db.from('player_cosmetics').update({ equipped }).eq('user_id', userId).eq('cosmetic_id', id);
    return error ? { ok: false, error: 'server_error' } : { ok: true };
  }

  async leaderboard(sort = 'kills', limit = 20) {
    const col = ['kills', 'wins', 'highest_wave', 'level', 'rank_points'].includes(sort) ? sort : 'kills';
    const { data, error } = await this.db.from('leaderboard').select('*').order(col, { ascending: false }).limit(limit);
    if (!error) return data;
    // A database without the ranked update has no rank_points column yet: show the board by kills
    // (every row then reads as unranked) instead of failing the whole leaderboard.
    if (col === 'rank_points') return this.leaderboard('kills', limit);
    throw new Error(error.message);
  }

  async _idOf(username) {
    const { data } = await this.db.from('profiles').select('id, username').ilike('username', username.replace(/[%_]/g, (m) => `\\${m}`)).limit(1).maybeSingle();
    return data;
  }

  async listFriends(userId) {
    const { data } = await this.db.from('friends').select('user_id, friend_id, status').or(`user_id.eq.${userId},friend_id.eq.${userId}`);
    const ids = [...new Set((data ?? []).flatMap((f) => [f.user_id, f.friend_id]).filter((x) => x !== userId))];
    const { data: profs } = ids.length ? await this.db.from('profiles').select('id, username').in('id', ids) : { data: [] };
    const name = new Map((profs ?? []).map((p) => [p.id, p.username]));
    return (data ?? []).map((f) => {
      const other = f.user_id === userId ? f.friend_id : f.user_id;
      return { id: other, username: name.get(other), status: f.status === 'accepted' ? 'friend' : f.user_id === userId ? 'outgoing' : 'incoming' };
    });
  }

  async requestFriend(userId, username) {
    const t = await this._idOf(username);
    if (!t) return { ok: false, error: 'user_not_found' };
    if (t.id === userId) return { ok: false, error: 'cannot_friend_self' };
    const { data: reverse } = await this.db.from('friends').select('status').eq('user_id', t.id).eq('friend_id', userId).maybeSingle();
    if (reverse) {
      if (reverse.status === 'pending') { await this.db.from('friends').update({ status: 'accepted' }).eq('user_id', t.id).eq('friend_id', userId); return { ok: true, status: 'friend' }; }
      return { ok: false, error: 'already_requested' };
    }
    const { error } = await this.db.from('friends').insert({ user_id: userId, friend_id: t.id });
    if (error) return { ok: false, error: error.code === '23505' ? 'already_requested' : 'server_error' };
    return { ok: true, status: 'outgoing' };
  }

  async acceptFriend(userId, username) {
    const t = await this._idOf(username);
    if (!t) return { ok: false, error: 'no_request' };
    const { data } = await this.db.from('friends').update({ status: 'accepted' }).eq('user_id', t.id).eq('friend_id', userId).eq('status', 'pending').select();
    return data?.length ? { ok: true } : { ok: false, error: 'no_request' };
  }

  async removeFriend(userId, username) {
    const t = await this._idOf(username);
    if (!t) return { ok: false, error: 'not_friends' };
    const { data } = await this.db.from('friends').delete().or(`and(user_id.eq.${userId},friend_id.eq.${t.id}),and(user_id.eq.${t.id},friend_id.eq.${userId})`).select();
    return data?.length ? { ok: true } : { ok: false, error: 'not_friends' };
  }

  // ---- clans (0004_clans.sql) ----------------------------------------------------------------
  /** Errors a database without the clans update gives: the client is told clans aren't ready yet. */
  _clanErr(error) {
    const m = error?.message ?? '';
    const known = ['already_in_clan', 'tag_taken', 'name_taken', 'clan_not_found', 'clan_full'].find((k) => m.includes(k));
    if (known) return { ok: false, error: known };
    if (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error?.code) || /does not exist|could not find/i.test(m)) return { ok: false, error: 'clans_unavailable' };
    if (error?.code === '23505') return { ok: false, error: 'tag_taken' };
    throw new Error(m || 'clan error');
  }

  async getClan(userId) {
    const { data: me, error } = await this.db.from('clan_members').select('clan_id').eq('user_id', userId).maybeSingle();
    if (error) return this._clanErr(error);
    if (!me) return { ok: true, clan: null };
    const [c, m] = await Promise.all([
      this.db.from('clans').select('id, name, tag, owner_id').eq('id', me.clan_id).maybeSingle(),
      this.db.from('clan_members').select('user_id, role, joined_at').eq('clan_id', me.clan_id).order('joined_at'),
    ]);
    if (!c.data) return { ok: true, clan: null };
    const ids = (m.data ?? []).map((x) => x.user_id);
    const { data: profs } = ids.length ? await this.db.from('profiles').select('id, username').in('id', ids) : { data: [] };
    const name = new Map((profs ?? []).map((p) => [p.id, p.username]));
    return {
      ok: true,
      clan: { name: c.data.name, tag: c.data.tag, owner: c.data.owner_id === userId, members: (m.data ?? []).map((x) => ({ id: x.user_id, username: name.get(x.user_id) ?? '?', role: x.role })) },
    };
  }

  async createClan(userId, name, tag) {
    const { error } = await this.db.rpc('create_clan', { p_user: userId, p_name: name, p_tag: tag });
    return error ? this._clanErr(error) : { ok: true };
  }

  async joinClan(userId, tag) {
    const { error } = await this.db.rpc('join_clan', { p_user: userId, p_tag: tag });
    return error ? this._clanErr(error) : { ok: true };
  }

  async leaveClan(userId) {
    const { data, error } = await this.db.rpc('leave_clan', { p_user: userId });
    if (error) return this._clanErr(error);
    return data ? { ok: true } : { ok: false, error: 'not_in_clan' };
  }

  async clanWeekly(limit = 20) {
    const { data, error } = await this.db.from('clan_weekly').select('name, tag, week_start, xp').order('xp', { ascending: false }).limit(200);
    if (error) { const r = this._clanErr(error); return r.ok === false ? r : { ok: true, rows: [], champion: null }; }
    const now = new Date(), dow = (now.getUTCDay() + 6) % 7;
    const thisWeek = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dow)).toISOString().slice(0, 10);
    const rows = (data ?? []).filter((r) => String(r.week_start).slice(0, 10) === thisWeek && r.xp > 0).map(({ name, tag, xp }) => ({ name, tag, xp }));
    const last = (data ?? []).find((r) => String(r.week_start).slice(0, 10) < thisWeek && r.xp > 0);
    return { ok: true, rows: rows.slice(0, limit), champion: last ? { name: last.name, tag: last.tag, xp: last.xp } : null };
  }

  async ownedItems(userId) {
    const { data, error } = await this.db.from('player_inventory').select('item_id, qty').eq('user_id', userId);
    if (error) return [];
    return (data ?? []).filter((r) => r.qty > 0).map((r) => r.item_id);
  }

  async buyItem(userId, id, price) {
    const { data, error } = await this.db.rpc('buy_item', { p_user: userId, p_item: id, p_price: price });
    if (error) {
      const m = error.message ?? '';
      const known = ['already_owned', 'not_enough_coins'].find((k) => m.includes(k));
      if (known) return { ok: false, error: known };
      if (['42883', 'PGRST202'].includes(error.code) || /could not find|does not exist/i.test(m)) return { ok: false, error: 'shop_unavailable' };
      throw new Error(m || 'shop error');
    }
    return { ok: true, coins: Number(data) || 0 };
  }

  /** Adds coins (a gift from the server). Written only if the balance hasn't changed since it was read. */
  async addCoins(userId, n) {
    for (let i = 0; i < 6; i++) {
      const { data: g, error } = await this.db.from('player_progression').select('coins').eq('user_id', userId).maybeSingle();
      if (error || !g) throw new Error(error?.message ?? 'no progression');
      const { data } = await this.db.from('player_progression').update({ coins: g.coins + n }).eq('user_id', userId).eq('coins', g.coins).select('coins');
      if (data?.length) return data[0].coins;
    }
    throw new Error('could not add coins');
  }

  async clanLeaderboard(sort = 'highest_wave', limit = 20) {
    const col = ['highest_wave', 'kills', 'wins', 'members'].includes(sort) ? sort : 'highest_wave';
    const { data, error } = await this.db.from('clan_leaderboard').select('*').order(col, { ascending: false }).limit(limit);
    if (error) { const r = this._clanErr(error); return r.ok === false ? r : { ok: true, rows: [] }; }
    return { ok: true, rows: data ?? [] };
  }
}
