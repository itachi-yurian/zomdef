import { randomUUID } from 'node:crypto';
import { levelForXp, unlocksAt, waveUnlocks, rankDelta, rankFor, STAGE_MODES, isNameAllowed, ownable } from '@zd/shared';
import { SupabaseRepo } from './SupabaseRepo.js';
import { wonFairly } from './rewards.js';

/**
 * Glue between the game server and an account repository: turns a finished match into
 * server-trusted rewards (clients can never submit stats or xp) and serves profile / friends /
 * leaderboard requests. Guests (no accountId) are always allowed to play; they just earn nothing.
 */
export class AccountService {
  constructor({ repo, sessions, seasons = null, net = null }) {
    this.repo = repo;
    this.sessions = sessions;
    this.seasons = seasons;
    this.net = net; // {toSession(session, event, payload)} — set once the socket layer exists
    this.champion = null; // last week's top clan tag (bonus xp + a crown), refreshed every few minutes
    this._champAt = 0;
    this.chat = new Map(); // clan tag -> last messages (memory only)
  }

  get verifyAccessToken() { return (t) => this.repo.verifyAccessToken(t); }

  /** Everything the session needs to know about an account that just signed in. */
  async signIn(session) {
    const { seasons } = this, oops = (e) => { console.error('[seasons] could not load the season of', session.accountId, e.message); return []; };
    const [got] = await Promise.all([seasons ? seasons.load(session).catch(oops) : [], this.refreshLook(session)]);
    if (!seasons) return;
    try {
      const paid = await seasons.rank(session);
      if (got.length || paid) await this.refreshPurse(session);
    } catch (e) { oops(e); }
    seasons.sweep(); // (goes on in the background, once per season)
  }

  /** RoomManager hook: `results` is built by the server's GameRoom. */
  async onMatchEnd(results, room) {
    const key = `${room.code}:${randomUUID()}`;
    for (const p of results.players) {
      if (!p.accountId || p.left) continue; // `left`: already saved when they left the match
      try {
        const reward = await this.repo.applyMatchResult(p.accountId, key, {
          // the stored "best wave" is the best wave CLEARED: it unlocks the stages you can start from
          mode: results.mode, wave: STAGE_MODES.has(results.mode) ? results.cleared ?? 0 : 0, duration: results.durationSec, won: wonFairly(results, p), place: p.place,
          kills: p.kills, deaths: p.deaths, built: p.built, gathered: p.gathered, revives: p.revives, bossKills: p.bossKills, xp: p.xp,
        });
        const s = this.sessions.get(p.id);
        if (results.ranked && reward) {
          try {
            if (s && this.seasons) await this.seasons.rank(s); // the month changed while they were playing
            const before = s?.rp ?? (await this.repo.getProfile(p.accountId))?.progression?.rank_points ?? 0;
            const delta = rankDelta({ mode: results.mode, wave: results.wave, cleared: results.cleared, stage: results.stage, place: p.place, players: results.size, left: results.outcome === 'left', won: p.won }, before);
            const rp = await this.repo.applyRank(p.accountId, key, delta);
            reward.rank = { delta, rp, name: rankFor(rp).name, before: rankFor(before).name };
            if (s) s.rp = rp;
          } catch (e) { console.error('[accounts] could not apply rank for', p.accountId, e.message); }
        }
        let got = [];
        if (s && this.seasons && reward) {
          try { got = await this.seasons.add(s, reward.xp ?? 0); } catch (e) { console.error('[seasons] could not move the season on for', p.accountId, e.message); }
        }
        const stageBefore = s?.stage ?? 0;
        if (s && STAGE_MODES.has(results.mode)) s.stage = Math.max(s.stage ?? 0, results.cleared ?? 0);
        if (s && this.net) this.net.toSession(s, 'match:rewards', reward);
        if (s) {
          const before = levelForXp(s.xp ?? 0);
          await this.refreshLook(s);
          // keep the menu, Customize and look checks on the new global level right away
          const level = levelForXp(s.xp ?? 0), unlocked = [];
          for (let l = before + 1; l <= level; l++) unlocked.push(...unlocksAt(l));
          unlocked.push(...waveUnlocks(stageBefore, s.stage ?? 0)); // milestone rewards
          this.net?.toSession(s, 'progress', { account: true, xp: s.xp, level, gained: p.xp, unlocked, rp: s.rp ?? 0, stage: s.stage ?? 0, coins: s.coins ?? 0, owned: s.owned ?? [], coinsGained: reward?.coins ?? 0, season: this.seasons?.view(s) ?? null, seasonGot: got });
        }
      } catch (e) {
        console.error('[accounts] could not apply match result for', p.accountId, e.message);
      }
    }
  }

  profile(session) { return this._need(session, (id) => this.repo.getProfile(id).then((profile) => (profile ? { ok: true, profile } : { ok: false, error: 'no_profile' }))); }
  equip(session, { id, equipped }) {
    return this._need(session, async (uid) => {
      const r = await this.repo.equipCosmetic(uid, id, equipped);
      if (r.ok) await this.refreshLook(session);
      return r;
    });
  }

  /** Copies the equipped colour onto the session; the match uses it when players are created. */
  async refreshLook(session) {
    if (!session.accountId) return;
    const p = await this.repo.getProfile(session.accountId);
    session.color = p?.cosmetics.find((c) => c.kind === 'color' && c.equipped)?.value ?? null;
    session.xp = Math.max(0, Number(p?.progression?.xp) || 0); // unlocks looks the same way as guest progress
    session.rp = Math.max(0, Number(p?.progression?.rank_points) || 0);
    session.stage = Math.max(session.stage ?? 0, Number(p?.stats?.highest_wave) || 0); // best wave cleared
    session.coins = Math.max(0, Number(p?.progression?.coins) || 0);
    await this._owned(session);
    await this.refreshClan(session);
    await this.refreshChampion();
    session.champ = !!session.clanTag && session.clanTag === this.champion;
  }

  /** Coins and owned looks again, after the server gave some. */
  async refreshPurse(session) {
    const p = await this.repo.getProfile(session.accountId);
    session.coins = Math.max(0, Number(p?.progression?.coins) || 0);
    await this._owned(session);
  }

  async _owned(session) {
    try { session.owned = this.repo.ownedItems ? (await this.repo.ownedItems(session.accountId)).filter(ownable) : []; } catch { session.owned = session.owned ?? []; }
  }

  /** Last week's top clan (its members get bonus xp and a crown). Cached for 5 minutes. */
  async refreshChampion(force = false) {
    if (!this.repo.clanWeekly || (!force && Date.now() - this._champAt < 300000)) return this.champion;
    this._champAt = Date.now();
    try { const r = await this.repo.clanWeekly(1); this.champion = r?.ok ? r.champion?.tag ?? null : this.champion; } catch { /* keep the last one */ }
    return this.champion;
  }

  // ---- coin shop ----
  buy(session, item) {
    return this._need(session, async (id) => {
      const r = await this.repo.buyItem(id, item.id, item.price);
      if (!r.ok) return r;
      session.coins = r.coins;
      session.owned = [...new Set([...(session.owned ?? []), item.id])];
      return { ok: true, coins: session.coins, owned: session.owned };
    });
  }

  /** A gift from the server: a look and coins, once (the look is what tells whether it was given already). */
  gift(session, { item, coins }) {
    return this._need(session, async (id) => {
      const r = await this.repo.buyItem(id, item, 0);
      if (!r.ok) return r;
      session.owned = [...new Set([...(session.owned ?? []), item])];
      session.coins = coins ? await this.repo.addCoins(id, coins) : r.coins;
      return { ok: true };
    });
  }

  /** The clan tag shown next to the player's name in matches (none if clans aren't set up yet). */
  async refreshClan(session) {
    if (!session.accountId || !this.repo.getClan) return;
    try { const r = await this.repo.getClan(session.accountId); session.clanTag = r?.ok && r.clan ? r.clan.tag : null; } catch { session.clanTag = null; }
  }

  // ---- clans ----
  clan(session) {
    return this._need(session, async (id) => {
      const r = await this.repo.getClan(id);
      if (!r.ok) return r;
      const online = new Set([...this.sessions.byId.values()].filter((s) => s.connected && s.accountId).map((s) => s.accountId));
      await this.refreshChampion();
      return { ok: true, chat: r.clan ? this.chat.get(r.clan.tag) ?? [] : [], champion: this.champion, clan: r.clan && { ...r.clan, members: r.clan.members.map(({ id: mid, ...m }) => ({ ...m, online: online.has(mid), me: mid === id })) } };
    });
  }
  createClan(session, { name, tag }) {
    if (!isNameAllowed(name) || !isNameAllowed(tag)) return { ok: false, error: 'name_not_allowed' };
    return this._need(session, async (id) => { const r = await this.repo.createClan(id, name, tag); if (r.ok) await this.refreshClan(session); return r; });
  }
  joinClan(session, { tag }) { return this._need(session, async (id) => { const r = await this.repo.joinClan(id, tag); if (r.ok) await this.refreshClan(session); return r; }); }
  leaveClan(session) { return this._need(session, async (id) => { const r = await this.repo.leaveClan(id); if (r.ok) session.clanTag = null; return r; }); }
  async clanWeek() {
    if (!this.repo.clanWeekly) return { ok: false, error: 'clans_unavailable' };
    try {
      const r = await this.repo.clanWeekly(20);
      if (r.ok) { this.champion = r.champion?.tag ?? null; this._champAt = Date.now(); }
      return r;
    } catch (e) { console.error('[accounts]', e.message); return { ok: false, error: 'server_error' }; }
  }

  /** Clan chat: relayed to clanmates who are online right now, and kept (last 30) while the server runs. */
  clanChat(session, text) {
    const tag = session.accountId ? session.clanTag : null;
    if (!tag) return { ok: false, error: 'not_in_clan' };
    const msg = { name: session.username, text, t: Date.now() };
    const log = this.chat.get(tag) ?? [];
    log.push(msg); if (log.length > 30) log.shift();
    this.chat.set(tag, log);
    for (const s of this.sessions.byId.values()) if (s.connected && s.accountId && s.clanTag === tag) this.net?.toSession(s, 'clan:msg', { tag, ...msg });
    return { ok: true };
  }
  clanLog(session) { return session.clanTag ? this.chat.get(session.clanTag) ?? [] : []; }

  async clanBoard({ sort }) { try { return { ...(await this.repo.clanLeaderboard(sort, 20)), sort }; } catch (e) { console.error('[accounts]', e.message); return { ok: false, error: 'server_error' }; } }
  async leaderboard({ sort }) {
    if (sort === 'rank_points') await this.seasons?.sweep(); // nobody keeps last season's rank on the board
    return { ok: true, sort, rows: await this.repo.leaderboard(sort, 20) };
  }

  friends(session) {
    return this._need(session, async (id) => {
      const list = await this.repo.listFriends(id);
      const online = new Set([...this.sessions.byId.values()].filter((s) => s.connected && s.accountId).map((s) => s.accountId));
      return { ok: true, friends: list.map((f) => ({ username: f.username, status: f.status, online: online.has(f.id) })) };
    });
  }

  /** Invite an online friend into the room you are in: they get a message with a Join button. */
  invite(session, { username }, room) {
    return this._need(session, async (id) => {
      if (!room) return { ok: false, error: 'not_in_room' };
      const list = await this.repo.listFriends(id);
      const f = list.find((x) => x.status === 'friend' && x.username.toLowerCase() === username.toLowerCase());
      if (!f) return { ok: false, error: 'not_friends' };
      const target = [...this.sessions.byId.values()].find((s) => s.connected && s.accountId === f.id);
      if (!target) return { ok: false, error: 'friend_offline' };
      this.net?.toSession(target, 'friends:invited', { from: session.username, code: room.code, mode: room.mode });
      return { ok: true };
    });
  }
  request(session, { username }) { return this._need(session, (id) => this.repo.requestFriend(id, username)); }
  accept(session, { username }) { return this._need(session, (id) => this.repo.acceptFriend(id, username)); }
  remove(session, { username }) { return this._need(session, (id) => this.repo.removeFriend(id, username)); }

  async _need(session, fn) {
    if (!session.accountId) return { ok: false, error: 'not_signed_in' };
    try { return await fn(session.accountId); } catch (e) { console.error('[accounts]', e.message); return { ok: false, error: 'server_error' }; }
  }
}

/** Picks the repository from config: Supabase when configured, otherwise nothing (guest-only play). */
export function createAccountRepo(config) {
  if (config.supabaseUrl && config.supabaseServiceRoleKey) {
    return new SupabaseRepo({ url: config.supabaseUrl, serviceRoleKey: config.supabaseServiceRoleKey });
  }
  return null;
}
