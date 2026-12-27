import { randomInt } from 'node:crypto';
import { atOnce, Packer, Crowd, practice, GAME_MODES, MODE_RULES, ROOM_STATUS, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, colorValue, levelForXp, STAGE_MODES, stageCap, clampStage, eventAt, botRoster, BOT_FILL, BOT_SKILLS, DEFAULT_BOT_SKILL, TUTORIAL, THEMES, WORLDS_VERSION, BIG_SINCE, BIG_MODES, mapOpen, pickTheme, classFor, hasClasses } from '@zd/shared';
import { GameRoom } from '../game/GameRoom.js';
import { landSteps } from '../game/Land.js';
import { Pieces } from '../game/Pieces.js';
import { botMembers } from '../game/bots/roster.js';

const fail = (error) => ({ ok: false, error });

/**
 * Lobby + match lifecycle. Transport-agnostic: all network I/O goes through `net`:
 *   net.toRoom(code, event, payload)
 *   net.toSession(session, event, ...data)
 *   net.join(session, code) / net.leave(session, code)   (socket channel membership)
 * so it can be unit-tested without sockets.
 */
export class RoomManager {
  constructor({ net, config, sessions, hooks = {} }) {
    this.hooks = hooks; // { onMatchEnd(results, room) } - persistence plugs in here (phase 7)
    this.net = net;
    this.config = config;
    this.sessions = sessions;
    this.rooms = new Map();
    this.timers = new Map(); // playerId -> grace timer
    this.pieces = new Pieces(); // makes the land of a new match while others are playing
    practice(); // (packing, before anybody plays)
  }

  // ---- helpers -----------------------------------------------------------
  _newCode() {
    for (let i = 0; i < 50; i++) {
      let c = '';
      for (let j = 0; j < ROOM_CODE_LENGTH; j++) c += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      if (!this.rooms.has(c)) return c;
    }
    throw new Error('could not allocate a room code');
  }

  _room(session) { return session.roomCode ? this.rooms.get(session.roomCode) ?? null : null; }

  /**
   * Highest wave this room may start from: whatever the leader has cleared. In ranked, everyone
   * must have cleared it, so nobody climbs on someone else's progress.
   */
  _stageMax(room) {
    if (!STAGE_MODES.has(room.mode)) return 1;
    if (room.ranked) return Math.min(...[...room.members.keys()].map((id) => stageCap(this.sessions.get(id)?.stage)));
    return stageCap(this.sessions.get(room.leaderId)?.stage);
  }

  /** How many bots play along: they fill the room up to `botFill`, and make way for people. Never in ranked. */
  _botCount(room) {
    if (room.ranked || !room.botFill) return 0;
    return Math.max(0, Math.min(MODE_RULES[room.mode].max, room.botFill) - room.members.size);
  }

  /**
   * The level that decides which maps this room can play on: the leader's, so friends can come along to a map they
   * haven't opened yet. In ranked everybody's: the lowest.
   */
  _mapLevel(room) {
    if (!room.ranked) return levelForXp(this.sessions.get(room.leaderId)?.xp ?? 0);
    return Math.min(...[...room.members.keys()].map((id) => levelForXp(this.sessions.get(id)?.xp ?? 0)));
  }

  /** Which worlds everybody's page can draw. One from before a world came out would build the wrong map. */
  _worlds(room) { return Math.min(WORLDS_VERSION, ...[...room.members.keys()].map((id) => this.sessions.get(id)?.worlds ?? 0)); }

  /** The map this room is set to right now. Picked, but not open to this company (the leader may have changed): a surprise. */
  _theme(room) { return room.theme !== 'random' && mapOpen(room.theme, this._mapLevel(room)) && THEMES[room.theme].since <= this._worlds(room) ? room.theme : 'random'; }

  /** Is a match in this room on the big map (with the helicopter)? 'old': no, as somebody's page is from before there was one. */
  _big(room) { return !BIG_MODES.has(room.mode) || room.tutorial ? false : this._worlds(room) >= BIG_SINCE || 'old'; }

  lobbyState(room) {
    const rules = MODE_RULES[room.mode], worlds = this._worlds(room);
    return {
      code: room.code,
      mode: room.mode,
      isPrivate: room.isPrivate,
      tutorial: room.tutorial || undefined,
      ranked: !!room.ranked,
      stage: STAGE_MODES.has(room.mode) ? Math.min(room.stage ?? 1, this._stageMax(room)) : 1,
      stageMax: this._stageMax(room),
      status: room.status,
      capacity: rules.max,
      minPlayers: rules.min,
      leaderId: room.leaderId,
      bots: room.ranked ? undefined : botRoster(room.code, this._botCount(room)),
      botSkill: room.botSkill,
      theme: this._theme(room),
      mapLv: this._mapLevel(room), // the maps up to this level can be picked
      worlds: worlds < WORLDS_VERSION ? worlds : undefined, // somebody's page is too old for the newest maps...
      forestOnly: !worlds || undefined, // ...or for all but the first
      small: this._big(room) === 'old' || undefined, // ...and for the big map
      members: [...room.members.entries()].map(([id, m]) => {
        const s = this.sessions.get(id);
        return { id, name: s?.username ?? '?', ready: id === room.leaderId ? true : m.ready, connected: !!s?.connected, lv: levelForXp(s?.xp ?? 0), rp: room.ranked ? s?.rp ?? 0 : undefined, acc: s?.accountId ? true : undefined, look: s?.look ?? undefined, cls: this._classOf(room, s) ?? undefined };
      }),
    };
  }

  _broadcast(room) {
    for (const id of room.members.keys()) this.showBlocked(this.sessions.get(id));
    this.net.toRoom(room.code, 'room:state', this.lobbyState(room));
  }

  /** Whom of the people around them somebody has blocked. Nobody else hears about it, and nothing is sent to who hasn't blocked anybody. */
  showBlocked(session) {
    const room = session && this._room(session);
    if (!room || !session.connected || !(session.blocked?.size || session.sawBlocked)) return;
    const ids = [...room.members.keys()].filter((id) => session.blocked.has(this.sessions.get(id)?.who));
    if (ids.length || session.sawBlocked) this.net.toSession(session, 'room:blocked', { ids });
    session.sawBlocked = ids.length > 0;
  }

  /** Has one of the two blocked the other? */
  _apart(a, b) { return !!(a?.blocked?.has(b?.who) || b?.blocked?.has(a?.who)); }

  /** What somebody is doing, for a report about them: in the match of whoever reports them (also if they have left it), or else wherever they are. */
  factsOf(id, by) {
    const s = this.sessions.get(id), there = (r) => r?.members.has(id) || r?.game?.departed.some((p) => p.id === id);
    const room = [by, s].map((x) => (x ? this._room(x) : null)).find(there), game = room?.game;
    const p = game?.players.get(id) ?? game?.departed.findLast((q) => q.id === id);
    return s || p ? { lv: Math.max(s ? this.levelOf(s) : 0, p?.level ?? 0), mode: room?.mode, wave: game?._waveReached() || undefined, kills: p?.kills } : null;
  }

  /** The class somebody plays in this room: none in Bomb Defusal and in the training. */
  _classOf(room, s) { return !hasClasses(room.mode) || room.tutorial || !s ? null : classFor(s.cls, s.xp); }

  /** The level somebody has right now: in a match it can be higher than the one that is saved. */
  levelOf(session) { return Math.max(levelForXp(session.xp ?? 0), this._room(session)?.game?.players.get(session.id)?.level ?? 0); }

  /** Are they in a match that is still going on? */
  playing(session) { return this._room(session)?.status === ROOM_STATUS.PLAYING; }

  /** Somebody has learned something: in the match they are in it counts from now on. */
  skillsChanged(session) { this._room(session)?.game?.setSkills(session.id, session.skills); }

  /** Somebody changed their looks or their class: the others in their lobby see it. */
  showLook(session) {
    const room = this._room(session);
    if (room?.status === ROOM_STATUS.LOBBY) this._broadcast(room);
  }

  // ---- lobby actions -----------------------------------------------------
  createRoom(session, { mode, isPrivate, ranked = false, stage = 1, bots = false, tutorial = false, theme = 'random' }) {
    if (this._room(session)) return fail('already_in_room');
    if (ranked && (isPrivate || !session.accountId)) return fail(isPrivate ? 'ranked_is_public' : 'sign_in_for_ranked');
    if (this.rooms.size >= this.config.maxRooms) return fail('server_busy');
    const room = {
      code: this._newCode(), mode, isPrivate, ranked: !!ranked, status: ROOM_STATUS.LOBBY,
      leaderId: session.id, hostId: session.id, // the host gets the lead back when their connection returns
      members: new Map(), game: null, createdAt: Date.now(), tutorial,
      stage: clampStage(stage, session.stage), // start wave, from the waves the creator has cleared
      theme: mapOpen(theme, levelForXp(session.xp ?? 0)) ? theme : 'random', // the world to play in, if they have opened it
      botFill: bots && !ranked ? BOT_FILL[mode] : 0, botSkill: DEFAULT_BOT_SKILL, // people + bots; 0: no bots
    };
    this.rooms.set(room.code, room);
    this._addMember(room, session);
    return { ok: true, room: this.lobbyState(room) };
  }

  /** The training match: a room for one that starts right away. */
  startTutorial(session) {
    const now = this._room(session);
    if (now?.tutorial && now.status === ROOM_STATUS.STARTING) return { ok: true }; // (tapped again)
    const r = this.createRoom(session, { mode: GAME_MODES.COOP, isPrivate: true, tutorial: true, theme: 'forest' });
    return r.ok ? this.startMatch(session) : r;
  }

  _addMember(room, session) {
    room.members.set(session.id, { ready: false });
    session.roomCode = room.code;
    this.net.join(session, room.code);
    this._broadcast(room);
    // The host is away (sending the link, perhaps)? After a minute somebody who is here may start without them.
    if (this._away(room.leaderId)) {
      clearTimeout(room.standIn);
      room.standIn = setTimeout(() => {
        if (room.status !== ROOM_STATUS.LOBBY || !this._away(room.leaderId)) return;
        this._electLeader(room);
        this._broadcast(room);
      }, this.config.standInMs ?? 60e3);
      room.standIn.unref?.();
    }
  }

  _away(id) { return !this.sessions.get(id)?.connected; }

  /** The place somebody with an account left behind without a goodbye (phones close apps): they get it back. */
  seatOf(accountId) {
    for (const s of this.sessions.byId.values()) if (s.accountId === accountId && !s.connected && this._room(s)) return s;
    return null;
  }

  /** Waiting in a lobby (not playing)? */
  inLobby(session) { return this._room(session)?.status === ROOM_STATUS.LOBBY; }

  /** Why this player can't come into that room right now (null: they can). */
  whyNot(session, code) {
    const room = this.rooms.get(code);
    if (!room || room.tutorial) return 'room_not_found';
    if (room.status !== ROOM_STATUS.LOBBY) return 'match_in_progress';
    if (room.members.size >= MODE_RULES[room.mode].max) return 'room_full';
    if (!room.ranked) return null;
    if (!session.accountId) return 'sign_in_for_ranked'; // rank points live on accounts
    return mapOpen(this._theme(room), levelForXp(session.xp ?? 0)) ? null : 'level_too_low'; // (they would take the map from the others)
  }

  /** `move`: leave the room you are in for it (a friend's invite), but only if the other one has a place. */
  joinRoom(session, code, move = false) {
    const existing = this._room(session);
    if (existing?.code === code) return { ok: true, room: this.lobbyState(existing) };
    if (existing && !move) return fail('already_in_room');
    const no = this.whyNot(session, code);
    if (no) return fail(no);
    if (existing) this._removeMember(existing, session, false);
    const room = this.rooms.get(code);
    this._addMember(room, session);
    return { ok: true, room: this.lobbyState(room) };
  }

  /**
   * Join the fullest compatible public lobby, or open a new public one. Who doesn't want bots never lands
   * in a room with bots, who picked a world only in a room that plays there, and nobody on a map above their level.
   */
  quickMatch(session, mode, ranked = false, stage = 1, bots = false, theme = 'random') {
    if (this._room(session)) return fail('already_in_room');
    if (ranked && !session.accountId) return fail('sign_in_for_ranked');
    stage = STAGE_MODES.has(mode) ? clampStage(stage, session.stage) : 1;
    if (!this._mapFor(session, theme)) theme = 'random';
    let best = null;
    for (const r of this.rooms.values()) {
      if (r.isPrivate || r.mode !== mode || r.status !== ROOM_STATUS.LOBBY || !!r.ranked !== ranked) continue;
      if ((r.stage ?? 1) !== stage) continue; // only rooms starting at the same wave
      if (r.members.size >= MODE_RULES[r.mode].max || this._away(r.leaderId)) continue;
      if ([...r.members.keys()].some((id) => this._apart(session, this.sessions.get(id)))) continue; // (somebody they have blocked, or who has blocked them)
      if (!bots && this._botCount(r)) continue;
      const map = this._theme(r);
      if (theme !== 'random' ? map !== theme : !this._mapFor(session, map)) continue;
      if (!best || r.members.size > best.members.size) best = r;
    }
    return best ? this.joinRoom(session, best.code) : this.createRoom(session, { mode, isPrivate: false, ranked, stage, bots, theme });
  }

  /** Has this player opened the map, and can their page draw it? */
  _mapFor(session, theme) { return theme === 'random' || (mapOpen(theme, levelForXp(session.xp ?? 0)) && THEMES[theme].since <= (session.worlds ?? 0)); }

  /** Public listing (for `session`: no maps its page has never heard of). Deliberately minimal: no player ids, tokens or private rooms. */
  listPublic(mode, session = null) {
    const out = [];
    for (const r of this.rooms.values()) {
      if (r.isPrivate || r.status !== ROOM_STATUS.LOBBY || this._away(r.leaderId)) continue;
      if (mode && r.mode !== mode) continue;
      const theme = this._theme(r);
      if (session && theme !== 'random' && THEMES[theme].since > (session.worlds ?? 0)) continue;
      out.push({
        code: r.code,
        mode: r.mode,
        ranked: !!r.ranked,
        players: r.members.size,
        bots: this._botCount(r),
        capacity: MODE_RULES[r.mode].max,
        stage: STAGE_MODES.has(r.mode) ? r.stage ?? 1 : null,
        theme,
        leader: this.sessions.get(r.leaderId)?.username ?? '?',
      });
    }
    return out.sort((a, b) => b.players - a.players);
  }

  setReady(session, ready) {
    const room = this._room(session);
    if (!room || room.status !== ROOM_STATUS.LOBBY) return fail('not_in_lobby');
    room.members.get(session.id).ready = ready;
    this._broadcast(room);
    return { ok: true };
  }

  setMode(session, mode) {
    const room = this._room(session);
    if (!room || room.status !== ROOM_STATUS.LOBBY) return fail('not_in_lobby');
    if (room.leaderId !== session.id) return fail('not_leader');
    if (room.members.size > MODE_RULES[mode].max) return fail('room_full');
    room.mode = mode;
    if (room.botFill) room.botFill = Math.max(BOT_FILL[mode], room.members.size + 1);
    for (const m of room.members.values()) m.ready = false;
    this._broadcast(room);
    return { ok: true };
  }

  /** Leader picks the start wave, up to the waves they (in ranked: everyone) have cleared. */
  setStage(session, stage) {
    const room = this._room(session);
    if (!room || room.status !== ROOM_STATUS.LOBBY) return fail('not_in_lobby');
    if (room.leaderId !== session.id) return fail('not_leader');
    if (!STAGE_MODES.has(room.mode)) return fail('no_stages_in_this_mode');
    if (stage > this._stageMax(room)) return fail('stage_locked');
    room.stage = stage;
    for (const m of room.members.values()) m.ready = false;
    this._broadcast(room);
    return { ok: true, stage };
  }

  /** Leader picks the world the next match is played in ('random': a surprise every time). */
  setTheme(session, theme) {
    const room = this._room(session);
    if (!room || room.status !== ROOM_STATUS.LOBBY) return fail('not_in_lobby');
    if (room.leaderId !== session.id) return fail('not_leader');
    if (!mapOpen(theme, this._mapLevel(room))) return fail('level_too_low');
    room.theme = theme;
    this._broadcast(room);
    return { ok: true, theme };
  }

  /** Leader picks how many bots play along (0: none) and how good they are. */
  setBots(session, n, skill = null) {
    const room = this._room(session);
    if (!room || room.status !== ROOM_STATUS.LOBBY) return fail('not_in_lobby');
    if (room.leaderId !== session.id) return fail('not_leader');
    if (room.ranked) return fail('no_bots_in_ranked');
    room.botFill = n > 0 ? Math.min(MODE_RULES[room.mode].max, room.members.size + n) : 0;
    if (skill && BOT_SKILLS[skill]) room.botSkill = skill;
    this._broadcast(room);
    return { ok: true, bots: this._botCount(room) };
  }

  /** Is a match being played in another room? */
  _othersPlay(room) {
    for (const r of this.rooms.values()) if (r !== room && r.status === ROOM_STATUS.PLAYING && [...r.members.keys()].some((id) => !this._away(id))) return true;
    return false;
  }

  startMatch(session) {
    const room = this._room(session);
    if (room?.status === ROOM_STATUS.STARTING) return { ok: true }; // (tapped again)
    if (!room || room.status !== ROOM_STATUS.LOBBY) return fail('not_in_lobby');
    if (room.leaderId !== session.id) return fail('not_leader');

    // Players who are offline right now are dropped from the lobby instead of blocking it.
    for (const id of [...room.members.keys()]) if (!this.sessions.get(id)?.connected) this._removeMember(room, this.sessions.get(id) ?? { id }, false);
    if (!this._enough(room)) return fail('not_enough_players');
    for (const [id, m] of room.members) if (id !== room.leaderId && !m.ready) return fail('players_not_ready');

    const seed = room.tutorial ? TUTORIAL.seed : randomInt(1, 2 ** 31);
    const plan = { seed, theme: pickTheme(this._theme(room), seed, this._mapLevel(room), this._worlds(room)), big: this._big(room) === true };
    const steps = landSteps(seed, room.mode, plan.theme, plan.big);
    if (!this._othersPlay(room)) this._begin(room, plan, atOnce(steps));
    else { // making the land all at once would stop their match for a second or two
      room.status = ROOM_STATUS.STARTING;
      room.making = steps;
      this._broadcast(room);
      this.pieces.add(steps, (land) => {
        room.making = null;
        if (this.rooms.get(room.code) !== room) return;
        room.status = ROOM_STATUS.LOBBY;
        try { if (land && this._enough(room)) this._begin(room, plan, land); } // (somebody may have left meanwhile)
        finally { if (room.status === ROOM_STATUS.LOBBY) this._broadcast(room); }
      });
    }
    return { ok: true };
  }

  _enough(room) { return room.members.size + this._botCount(room) >= MODE_RULES[room.mode].min; }

  /** The match begins on its land, with everybody who is in the room. */
  _begin(room, { seed, theme, big }, land) {
    const bots = this._botCount(room);
    const members = [...room.members.keys()].map((id) => {
      const s = this.sessions.get(id);
      return { id, name: s.username, accountId: s.accountId, color: colorValue(s.look?.color) ?? s.color ?? null, look: s.look ?? null, xp: s.xp ?? 0, tag: s.accountId ? s.clanTag ?? null : null, champ: !!(s.accountId && s.champ), cls: this._classOf(room, s), skills: s.skills };
    });
    if (bots) {
      const extra = botMembers(room.code, bots, seed, members);
      // teams are dealt out in turn: a bot in the first seat now and then, so people don't always end up on the same side
      if (room.mode === GAME_MODES.BOMB && randomInt(2)) members.unshift(extra.pop());
      members.push(...extra);
    }
    const game = new GameRoom({
      code: room.code, mode: room.mode, ranked: !!room.ranked, seed, members, botSkill: room.botSkill, tutorial: room.tutorial, special: this.config.events === false || room.tutorial ? null : eventAt(Date.now()),
      stage: Math.min(room.stage ?? 1, this._stageMax(room)), // checked again: the leader or the players may have changed
      theme, big, land,
      emit: (event, payload) => (event === 'match:events' ? this._happened(room, payload) : this.net.toRoom(room.code, event, payload)),
      emitTo: (pid, event, payload, events) => { const s = this.sessions.get(pid); if (s) this._tell(s, event, payload, events); },
      tickRate: this.config.tickRate,
      config: { maxZombies: this.config.maxZombiesPerMatch, ...(this.config.gameRules ?? {}) },
      onEnd: (results) => this._onMatchEnd(room, results),
      onLeave: (results) => { try { this.hooks.onMatchEnd?.(results, room); } catch (e) { console.error('[rooms] leave hook failed', e); } },
    });
    room.game = game;
    room.crowd = new Crowd(); // (what everybody is told about this match is worked out once)
    room.status = ROOM_STATUS.PLAYING;
    this._broadcast(room);
    for (const id of room.members.keys()) if (this._away(id)) game.setConnected(id, false); else this._open(this.sessions.get(id), room);
    game.start();
  }

  /** Somebody comes into a match, or back into it: this is where they start. */
  _open(session, room) {
    session.pack = session.packs ? new Packer(session.id, room.crowd) : null;
    this.net.toSession(session, 'match:init', room.game.initPayload(session.id));
  }

  /** Their page has lost the thread: the match from the start. */
  again(session) {
    const room = this._room(session);
    if (!room?.game || !session.pack) return;
    console.warn('[packing] a page has lost the thread: new start');
    this._open(session, room);
  }

  /** A message of a match for one player. Pages that can unpack only get what has changed since the last one (see shared/net/packing.js). */
  _tell(session, event, payload, events) {
    const pack = session.pack;
    if (!pack || (event !== 'match:snapshot' && event !== 'match:you')) { this.net.toSession(session, event, payload); return; }
    if (!session.connected) return; // (whoever comes back gets a new start)
    if (event === 'match:you') { const by = pack.you(payload); if (by) this.net.toSession(session, 'y', by); return; }
    const packed = pack.update(payload, events);
    if (packed) { this.net.toSession(session, 'u', ...packed); return; }
    if (!session.unpacked) { session.unpacked = true; console.warn('[packing] an update can\'t be packed, it goes written out:', pack.trouble?.message); }
    if (events) this.net.toSession(session, 'match:events', events);
    this.net.toSession(session, 'match:snapshot', payload);
  }

  /** What happened in a match, for the pages that get everything written out (the others get it with their update). */
  _happened(room, events) {
    for (const id of room.members.keys()) { const s = this.sessions.get(id); if (s && !s.pack) this.net.toSession(s, 'match:events', events); }
  }

  /** Match finished: persist results (hook), then return everybody to the lobby after a short linger. */
  _onMatchEnd(room, results) {
    room.status = ROOM_STATUS.ENDED;
    try { this.hooks.onMatchEnd?.(results, room); } catch (e) { console.error('[rooms] onMatchEnd hook failed', e); }
    this._broadcast(room);
    const t = setTimeout(() => {
      if (!this.rooms.has(room.code)) return;
      room.game?.stop();
      if (room.tutorial) return; // no lobby to go back to: the player leaves with a button
      room.game = room.crowd = null;
      room.status = ROOM_STATUS.LOBBY;
      for (const [id, m] of room.members) { m.ready = false; if (!this.sessions.get(id)?.connected) this._removeMember(room, this.sessions.get(id) ?? { id }, false); }
      if (this.rooms.has(room.code)) this._broadcast(room);
    }, this.config.resultsLingerMs ?? 15000);
    t.unref?.();
    room.lingerTimer = t;
  }

  chat(session, i) {
    const room = this._room(session);
    if (!room?.game) return fail('not_in_match');
    return room.game.chat(session.id, i);
  }

  say(session, text) {
    const room = this._room(session);
    if (!room?.game) return fail('not_in_match');
    return room.game.say(session.id, text);
  }

  emote(session, id) {
    const room = this._room(session);
    if (!room?.game) return fail('not_in_match');
    return room.game.emote(session.id, id, session.owned ?? []);
  }

  trade(session, d) {
    const room = this._room(session);
    if (!room?.game) return fail('not_in_match');
    if (d.t === 'ask' && this._apart(session, this.sessions.get(d.p))) return fail('cannot_trade');
    return room.game.trade(session.id, d);
  }

  handleAction(session, action) {
    const room = this._room(session);
    if (!room?.game) return fail('not_in_match');
    return room.game.handleAction(session.id, action);
  }

  handleInput(session, cmd) {
    const room = this._room(session);
    if (!room?.game) return false;
    return room.game.handleInput(session.id, cmd);
  }

  // ---- leaving / disconnects --------------------------------------------
  leave(session) {
    const room = this._room(session);
    if (!room) return fail('not_in_room');
    this._removeMember(room, session, true);
    return { ok: true };
  }

  _removeMember(room, session, notifyLeaver) {
    room.members.delete(session.id);
    if (room.game) room.game.removePlayer(session.id);
    session.roomCode = null;
    if (session.socket) {
      this.net.leave(session, room.code);
      if (notifyLeaver) this.net.toSession(session, 'room:left', { code: room.code });
    }
    if (room.members.size === 0) return this._destroy(room);
    if (room.leaderId === session.id) this._electLeader(room);
    if (room.hostId === session.id) room.hostId = room.leaderId;
    this._broadcast(room);
  }

  _electLeader(room) {
    const ids = [...room.members.keys()];
    room.leaderId = ids.find((id) => this.sessions.get(id)?.connected) ?? ids[0];
  }

  _destroy(room) {
    room.making?.return();
    clearTimeout(room.lingerTimer);
    clearTimeout(room.standIn);
    room.game?.stop();
    this.rooms.delete(room.code);
  }

  onDisconnect(session) {
    session.connected = false;
    session.socket = null;
    const room = this._room(session);
    if (room) {
      room.game?.setConnected(session.id, false);
      // Don't leave the lobby leaderless/unstartable while the leader is away.
      if (room.leaderId === session.id && room.members.size > 1) this._electLeader(room);
      this._broadcast(room);
    }
    clearTimeout(this.timers.get(session.id));
    // A lobby among friends, or one where nobody else waits, can wait for them: sending an invite takes a while.
    const patient = room?.status === ROOM_STATUS.LOBBY && (room.isPrivate || room.members.size === 1);
    const t = setTimeout(() => {
      this.timers.delete(session.id);
      if (session.connected) return;
      const r = this._room(session);
      if (r) this._removeMember(r, session, false);
      this.sessions.delete(session);
    }, patient ? this.config.lobbyGraceMs : this.config.reconnectGraceMs);
    t.unref?.();
    this.timers.set(session.id, t);
  }

  /** A session (new or resumed) is now attached to `socket`. */
  onConnect(session, socket) {
    clearTimeout(this.timers.get(session.id));
    this.timers.delete(session.id);
    session.socket = socket;
    session.connected = true;
    const room = this._room(session);
    if (!room) return;
    this.net.join(session, room.code);
    room.game?.setConnected(session.id, true);
    if (room.hostId === session.id && room.status === ROOM_STATUS.LOBBY) room.leaderId = session.id;
    this._broadcast(room);
    if (room.game) this._open(session, room);
  }

  shutdown() {
    this.pieces.stop();
    for (const t of this.timers.values()) clearTimeout(t);
    for (const r of [...this.rooms.values()]) this._destroy(r);
  }

  stats() {
    let players = 0;
    for (const r of this.rooms.values()) players += r.members.size;
    return { rooms: this.rooms.size, players };
  }
}
