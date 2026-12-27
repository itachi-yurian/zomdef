import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { levelForXp, levelPay, unlocksAt, waveUnlocks, rankDelta, rankFor, STAGE_MODES, ROOM_STATUS, isAutoName, isNameAllowed, ownable, petsBefore } from '@zd/shared';
import { SupabaseRepo } from './SupabaseRepo.js';
import { mapCoins, wonFairly } from './rewards.js';

const INVITE_WAITS = 15 * 60e3; // so long an invite waits for a friend who isn't there
const PETS_KEPT = 'pets_kept'; // the marker of an account that was asked which pets it had before they were sold
const LEVELS_PAID = 'level_coins'; // the marker that says up to which level an account got the coins for its levels

/**
 * Glue between the game server and an account repository: turns a finished match into
 * server-trusted rewards (clients can never submit stats or xp) and serves profile / friends /
 * leaderboard requests. Guests (no accountId) are always allowed to play; they just earn nothing.
 */
export class AccountService {
  constructor({ repo, sessions, seasons = null, skills = null, net = null }) {
    this.repo = repo;
    this.sessions = sessions;
    this.seasons = seasons;
    this.skills = skills;
    this.net = net; // {toSession(session, event, payload)} — set once the socket layer exists
    this.rooms = null; // the RoomManager, set together with it
    this.fair = null; // blocking, reports and what was decided about them (see FairPlay)
    this.invites = new Map(); // account id -> [{from, code, mode, at}] (memory only)
    this.champion = null; // last week's top clan tag (bonus xp + a crown), refreshed every few minutes
    this._champAt = 0;
    this.chat = new Map(); // clan tag -> last messages (memory only)
  }

  get verifyAccessToken() { return (t) => this.repo.verifyAccessToken(t); }

  /** Everything the session needs to know about an account that just signed in. `guest`: what its device has earned without one. */
  async signIn(session, guest = null) {
    const { seasons, skills } = this, oops = (e) => { console.error('[seasons] could not load the season of', session.accountId, e.message); return []; };
    const [got, known, asked] = await Promise.all([
      seasons ? seasons.load(session).catch(oops) : [], this.refreshLook(session), this.repo.getMark(session.accountId, PETS_KEPT).catch(() => 1), // (can't tell: next time)
      skills?.read(session).catch((e) => console.error('[skills] could not read the tree of', session.accountId, e.message)),
    ]);
    if (session.skillMarks) skills.fit(session);
    if (known && !asked) await this._keepPets(session);
    if (known && guest) await this._moveGuest(session, guest);
    if (known) session.levelCoins = await this._payLevels(session); // (told once, see socketHandlers)
    if (!seasons) return;
    try {
      const paid = await seasons.rank(session);
      if (got.length || paid) await this.refreshPurse(session);
    } catch (e) { oops(e); }
    seasons.sweep(); // (goes on in the background, once per season)
  }

  /**
   * The first sign-in of an account that has nothing yet: it goes on where its player was as a guest. `guest` comes
   * from a token the server signed. Told once (`session.moved`), and then the device forgets its guest progress.
   */
  async _moveGuest(session, guest) {
    const id = session.accountId, { xp, coins, stage } = guest;
    if (session.xp || session.coins || session.stage || !(xp || coins)) return;
    try {
      if (!(await this.repo.startWith(id, { xp, coins, wave: stage }))) return; // (it has something by now)
      session.moved = { level: levelForXp(xp), coins };
      for (const item of guest.owned) await this.repo.buyItem(id, item, 0);
      if (guest.paid) await this.repo.moveMark(id, LEVELS_PAID, 0, guest.paid);
      await this.skills?.move(session, guest.skills);
      await this.seasons?.move(session, guest.season);
      await this.refreshLook(session);
    } catch (e) { console.error('[accounts] could not hand over all the guest progress to', id, e.message); }
  }

  /** Pets used to come with the level: whoever had some before they were sold keeps them (once per account). */
  async _keepPets(session) {
    const id = session.accountId, had = petsBefore(session.xp);
    try {
      for (const pet of had) await this.repo.buyItem(id, pet, 0);
      await this.repo.moveMark(id, PETS_KEPT, 0, 1);
      if (had.length) await this._owned(session);
    } catch (e) { console.error('[accounts] could not hand over the pets of', id, e.message); }
  }

  /**
   * Coins for the levels this account has reached since it was last paid for one (the first time: for all of them).
   * The marker moves first, so no two servers, tabs or matches ever pay the same level. Returns the coins given.
   */
  async _payLevels(session) {
    const id = session.accountId;
    try {
      for (let tries = 0; tries < 4; tries++) {
        const mark = await this.repo.getMark(id, LEVELS_PAID), pay = levelPay(session.xp, mark);
        if (!pay.coins) return 0;
        if (!(await this.repo.moveMark(id, LEVELS_PAID, mark, pay.level))) continue; // it was paid elsewhere at this very moment
        session.coins = await this.repo.addCoins(id, pay.coins);
        return pay.coins;
      }
    } catch (e) { console.error('[accounts] could not pay the levels of', id, e.message); }
    return 0;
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
          kills: p.kills, deaths: p.deaths, built: p.built, gathered: p.gathered, revives: p.revives, bossKills: p.bossKills, bossAssists: p.bossAssists, xp: p.xp,
        });
        const s = this.sessions.get(p.id), more = reward?.applied === false ? 0 : mapCoins(reward?.coins ?? 0, results);
        if (more) {
          try { await this.repo.addCoins(p.accountId, more); reward.coins += more; } catch (e) { console.error('[accounts] could not add the coins of the map for', p.accountId, e.message); }
        }
        if (results.ranked && reward) {
          try {
            if (s && this.seasons) await this.seasons.rank(s); // the month changed while they were playing
            const before = s?.rp ?? (await this.repo.getProfile(p.accountId))?.progression?.rank_points ?? 0;
            const delta = rankDelta({ mode: results.mode, wave: results.wave, cleared: results.cleared, stage: results.stage, place: p.place, players: results.size, left: results.outcome === 'left', won: p.won, theme: results.theme }, before);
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
          const levelCoins = level > before ? await this._payLevels(s) : 0;
          this.net?.toSession(s, 'progress', { account: true, xp: s.xp, level, gained: p.xp, unlocked, rp: s.rp ?? 0, stage: s.stage ?? 0, coins: s.coins ?? 0, owned: s.owned ?? [], coinsGained: reward?.coins ?? 0, levelCoins, season: this.seasons?.view(s) ?? null, seasonGot: got });
        }
      } catch (e) {
        console.error('[accounts] could not apply match result for', p.accountId, e.message);
      }
    }
  }

  /** A name for an account that came without one: only as long as it still has the automatic one. */
  rename(session, { username }) {
    if (!isNameAllowed(username) || isAutoName(username) || this.fair?.nameOk(username) === false) return { ok: false, error: 'name_not_allowed' };
    return this._need(session, async (id) => {
      if (!isAutoName(session.username)) return { ok: false, error: 'has_a_name' };
      const r = await this.repo.rename(id, session.username, username);
      if (!r.ok) return r;
      this._called(id, username);
      return { ok: true, username };
    });
  }

  /** An account has another name now: everybody who sees it hears it. */
  _called(id, username, tell = false) {
    for (const s of this.sessions.byId.values()) {
      if (s.accountId !== id) continue;
      s.username = username;
      this.fair?.met(s);
      this.rooms?.showLook(s);
      if (tell) this.net?.toSession(s, 'name:gone', { username });
    }
  }

  /** The owner of the game has taken the name of an account away: it gets an automatic one, and its player is asked for another. */
  async unname(id) {
    const was = (await this.repo.namesOf([id])).get(id);
    if (!was || isAutoName(was)) return;
    for (let i = 0; i < 5; i++) {
      const username = `player_${randomBytes(3).toString('hex')}`, r = await this.repo.rename(id, was, username);
      if (r.ok) return this._called(id, username, true);
    }
    throw new Error(`could not rename the account ${id}`);
  }

  /** ...and the name of a clan. */
  async unnameClan(tag) {
    const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let i = 0; i < 8; i++) {
      const n = randomInt(1000, 10000), to = `C${[0, 1, 2].map(() => LETTERS[randomInt(LETTERS.length)]).join('')}`;
      if (!(await this.repo.renameClan(tag, `Clan ${n}`, to))) continue; // (somebody has it)
      if (this.champion === tag) this.champion = to;
      if (this.chat.has(tag)) { this.chat.set(to, this.chat.get(tag)); this.chat.delete(tag); }
      for (const s of this.sessions.byId.values()) if (s.accountId && s.clanTag === tag) { s.clanTag = to; this.net?.toSession(s, 'clan:new', { tag: to }); }
      return;
    }
    throw new Error(`could not rename the clan ${tag}`);
  }

  /** Somebody was blocked: the two are no friends any more (nor is one asking the other), and no invite waits between them. */
  async part(session, { kind, id }) {
    if (kind !== 'a') return;
    const name = (await this.repo.namesOf([id])).get(id);
    await this.repo.unfriend(session.accountId, id);
    for (const [to, from] of [[session.accountId, name], [id, session.username]]) {
      const left = (this.invites.get(to) ?? []).filter((x) => x.from !== from);
      if (left.length) this.invites.set(to, left); else this.invites.delete(to);
    }
    session.friends = null;
    if (name) this._tell(name);
  }

  /** The player wants their account gone, and everything in it. Their clan goes on without them. */
  erase(session) {
    return this._need(session, async (id) => {
      const mine = [...this.sessions.byId.values()].filter((s) => s.accountId === id);
      if (mine.some((s) => this.rooms?.playing(s))) return { ok: false, error: 'after_the_match' };
      for (const s of mine) this.rooms?.leave(s);
      if (this.repo.leaveClan) await this.repo.leaveClan(id); // (a clan whose owner disappears would disappear, too)
      await this.repo.erase(id);
      this.fair?.forget(session.who).catch((e) => console.error('[accounts] could not delete the reports about', id, e.message)); // (they are deleted after a while anyway)
      this.invites.delete(id);
      for (const s of mine) {
        this.sessions.delete(s);
        if (s !== session) s.socket?.disconnect(true);
      }
      return { ok: true };
    });
  }

  profile(session) { return this._need(session, (id) => this.repo.getProfile(id).then((profile) => (profile ? { ok: true, profile } : { ok: false, error: 'no_profile' }))); }
  equip(session, { id, equipped }) {
    return this._need(session, async (uid) => {
      const r = await this.repo.equipCosmetic(uid, id, equipped);
      if (r.ok) await this.refreshLook(session);
      return r;
    });
  }

  /** Copies the equipped colour, the level and what they own onto the session. Returns whether the account could be read. */
  async refreshLook(session) {
    if (!session.accountId) return false;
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
    return !!p;
  }

  /** Coins and owned looks again, after the server gave some. */
  async refreshPurse(session) {
    const p = await this.repo.getProfile(session.accountId);
    session.coins = Math.max(0, Number(p?.progression?.coins) || 0);
    await this._owned(session);
  }

  async _owned(session) {
    try {
      const items = this.repo.ownedItems ? await this.repo.ownedItems(session.accountId) : [];
      session.owned = items.filter(ownable);
      this.fair?.know(session, items);
    } catch { session.owned = session.owned ?? []; }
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
      const online = this._online();
      await this.refreshChampion();
      const members = (r.clan?.members ?? []).map(({ id: mid, ...m }) => ({ ...m, username: this._shown(m.username), online: online.has(mid), me: mid === id, blocked: this._blocked(session, mid) || undefined }));
      return { ok: true, chat: r.clan ? this.clanLog(session, r.clan.tag) : [], champion: this.champion, clan: r.clan && { ...r.clan, name: this._shown(r.clan.name), members } };
    });
  }
  createClan(session, { name, tag }) {
    if (!isNameAllowed(name) || !isNameAllowed(tag) || this.fair?.nameOk(name) === false) return { ok: false, error: 'name_not_allowed' };
    return this._need(session, async (id) => { const r = await this.repo.createClan(id, name, tag); if (r.ok) await this.refreshClan(session); return r; });
  }
  joinClan(session, { tag }) { return this._need(session, async (id) => { const r = await this.repo.joinClan(id, tag); if (r.ok) await this.refreshClan(session); return r; }); }
  leaveClan(session) { return this._need(session, async (id) => { const r = await this.repo.leaveClan(id); if (r.ok) session.clanTag = null; return r; }); }
  async clanWeek() {
    if (!this.repo.clanWeekly) return { ok: false, error: 'clans_unavailable' };
    try {
      const r = await this.repo.clanWeekly(20);
      if (r.ok) { this.champion = r.champion?.tag ?? null; this._champAt = Date.now(); }
      return r.ok ? { ...r, rows: r.rows.map((x) => ({ ...x, name: this._shown(x.name) })), champion: r.champion && { ...r.champion, name: this._shown(r.champion.name) } } : r;
    } catch (e) { console.error('[accounts]', e.message); return { ok: false, error: 'server_error' }; }
  }

  /** A name for others to see, unless it is one that nobody should (the database lets people change theirs past the game's filter). */
  _shown(name) { return this.fair ? this.fair.shown(name) : name; }
  /** Has this player blocked that account? */
  _blocked(session, id) { return !!session.blocked?.size && session.blocked.has(this.fair?.tokens.who('a', id)); }

  /** Clan chat: relayed to clanmates who are online right now (and haven't blocked whoever writes), and kept (last 30) while the server runs. */
  clanChat(session, text) {
    const tag = session.accountId ? session.clanTag : null;
    if (!tag) return { ok: false, error: 'not_in_clan' };
    const msg = { name: session.username, text, t: Date.now() };
    const log = this.chat.get(tag) ?? [];
    log.push({ ...msg, who: session.who }); if (log.length > 30) log.shift();
    this.chat.set(tag, log);
    for (const s of this.sessions.byId.values()) if (s.connected && s.accountId && s.clanTag === tag && !s.blocked?.has(session.who)) this.net?.toSession(s, 'clan:msg', { tag, ...msg });
    return { ok: true };
  }
  clanLog(session, tag) { return (this.chat.get(tag) ?? []).filter((m) => !session.blocked?.has(m.who)).map(({ who, ...m }) => m); }

  async clanBoard({ sort }) { try { const r = await this.repo.clanLeaderboard(sort, 20); return { ...r, ...(r.rows ? { rows: r.rows.map((x) => ({ ...x, name: this._shown(x.name) })) } : null), sort }; } catch (e) { console.error('[accounts]', e.message); return { ok: false, error: 'server_error' }; } }
  async leaderboard({ sort }) {
    if (sort === 'rank_points') await this.seasons?.sweep(); // nobody keeps last season's rank on the board
    return { ok: true, sort, rows: (await this.repo.leaderboard(sort, 20)).map((r) => ({ ...r, username: this._shown(r.username) })) };
  }

  // ---- friends ----
  /** Everybody with an account who is connected right now: account id -> their devices (sessions). */
  _online() {
    const on = new Map();
    for (const s of this.sessions.byId.values()) if (s.connected && s.accountId) on.set(s.accountId, [...(on.get(s.accountId) ?? []), s]);
    return on;
  }

  /** The friends list: from the database at most twice a minute (the window that shows it asks often, to see who comes and goes). */
  async _friendsOf(session, fresh = false) {
    if (fresh || !session.friends || Date.now() - session.friends.at > 30e3) session.friends = { at: Date.now(), list: await this.repo.listFriends(session.accountId) };
    return session.friends.list;
  }

  /** Something changed between two players: the other one hears about it at once (`event`), on every device. Not if they have blocked who it comes from. */
  _tell(username, event, payload, by = null) {
    const name = username.toLowerCase();
    for (const s of this.sessions.byId.values()) {
      if (!s.accountId || s.username.toLowerCase() !== name) continue;
      s.friends = null;
      if (event && s.connected && !s.blocked?.has(by)) this.net?.toSession(s, event, payload);
    }
  }

  /** What a friend is doing: in the menu, in a lobby (with its code, if anybody may come in) or in a match. */
  _where(devices) {
    for (const s of devices) {
      const r = this.rooms?._room(s);
      if (r) return r.status === ROOM_STATUS.LOBBY ? { at: 'lobby', ...(r.isPrivate ? {} : { code: r.code }) } : { at: 'match' };
    }
    return { at: 'menu' };
  }

  friends(session) {
    return this._need(session, async () => {
      const list = (await this._friendsOf(session)).filter((f) => !this._blocked(session, f.id)), online = this._online(); // (somebody they have blocked may still be asking)
      return { ok: true, friends: list.map((f) => ({ username: f.username, status: f.status, online: online.has(f.id), ...(f.status === 'friend' && online.has(f.id) ? this._where(online.get(f.id)) : {}) })) };
    });
  }

  /**
   * Invite a friend into the lobby you are in. They see it at once if they have the game open; if not, or if they
   * are busy in a match, it waits for them for a while.
   */
  invite(session, { username }, room) {
    return this._need(session, async () => {
      if (!room || room.tutorial) return { ok: false, error: 'not_in_room' };
      if (room.status && room.status !== ROOM_STATUS.LOBBY) return { ok: false, error: 'match_in_progress' };
      const is = (x) => x.status === 'friend' && x.username?.toLowerCase() === username.toLowerCase();
      const f = (await this._friendsOf(session)).find(is) ?? (await this._friendsOf(session, true)).find(is); // (friends since a moment ago?)
      if (!f) return { ok: false, error: 'not_friends' };
      const devices = this._online().get(f.id) ?? [], now = Date.now();
      if (devices.some((s) => s.roomCode === room.code)) return { ok: false, error: 'already_here' };
      for (const [k, l] of this.invites) if (now - l[l.length - 1].at > INVITE_WAITS) this.invites.delete(k);
      const inv = { from: session.username, code: room.code, mode: room.mode };
      this.invites.set(f.id, [...(this.invites.get(f.id) ?? []).filter((x) => x.code !== inv.code), { ...inv, at: now }].slice(-5));
      for (const s of devices) this.net?.toSession(s, 'friends:invited', inv);
      return { ok: true, online: devices.length > 0 };
    });
  }

  /** Somebody signed in is here (again): the invites that waited for them, if those lobbies still have a place. */
  welcome(session) {
    for (const { from, code, mode, at } of this.invites.get(session.accountId) ?? []) {
      if (Date.now() - at < INVITE_WAITS && session.roomCode !== code && !this.rooms?.whyNot(session, code)) this.net?.toSession(session, 'friends:invited', { from, code, mode });
    }
  }

  /** An invite is answered: they came... */
  came(session, code) {
    const left = (this.invites.get(session.accountId) ?? []).filter((x) => x.code !== code);
    if (left.length) this.invites.set(session.accountId, left); else this.invites.delete(session.accountId);
  }

  /** ...or can't, and whoever asked is told. */
  decline(session, { code }) {
    const inv = (this.invites.get(session.accountId) ?? []).find((x) => x.code === code);
    this.came(session, code);
    if (inv) this._tell(inv.from, 'friends:declined', { from: session.username });
    return { ok: true };
  }

  request(session, { username }) {
    return this._need(session, async (id) => {
      if (session.blocked?.size) {
        const them = await this.repo.accountByName(username);
        if (them && this._blocked(session, them.id)) return { ok: false, error: 'you_blocked_them' };
      }
      const r = await this.repo.requestFriend(id, username);
      session.friends = null;
      if (r.ok) this._tell(username, r.status === 'friend' ? 'friends:new' : 'friends:asked', { from: session.username }, session.who);
      return r;
    });
  }
  accept(session, { username }) {
    return this._need(session, async (id) => {
      const r = await this.repo.acceptFriend(id, username);
      session.friends = null;
      if (r.ok) this._tell(username, 'friends:new', { from: session.username });
      return r;
    });
  }
  remove(session, { username }) {
    return this._need(session, async (id) => { const r = await this.repo.removeFriend(id, username); session.friends = null; this._tell(username); return r; });
  }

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
