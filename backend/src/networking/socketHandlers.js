import { z } from 'zod';
import { levelForXp, sanitizeLook, normalizeChallenges, challengeView, shopItem, filterChat, seasonAt, levelPay, isAutoName, CLASS_LEVEL, FAIR_RULES, PACKING } from '@zd/shared';
import { handshakeAuthSchema, reportSchema, blockSchema, ownerCodeSchema, ownerListSchema, ownerActSchema, ownerUndoSchema } from '@zd/shared/schemas';
import {
  chatSchema, saySchema, emoteSchema, tradeSchema, lookSchema, leaderboardSchema, friendNameSchema, clanCreateSchema, clanJoinSchema, clanBoardSchema, clanChatSchema, shopBuySchema, classSchema, skillSchema, accountNameSchema, accountDeleteSchema, friendInviteSchema, friendDeclineSchema, equipSchema, createRoomSchema, joinRoomSchema, actionSchema, quickMatchSchema, listRoomsSchema, readySchema, setModeSchema, setStageSchema, setThemeSchema, setBotsSchema, inputSchema,
} from '@zd/shared/schemas';
import { RateLimiter, SOCKET_RATE_RULES } from './RateLimiter.js';
import { RoomManager } from './RoomManager.js';

/** Which worlds a page can draw (see THEMES: `since`). */
const worldsOf = (auth) => (Number.isInteger(auth?.worlds) ? auth.worlds : auth?.maps === 1 ? 1 : 0);

/** Socket.IO adapter for RoomManager's transport interface. */
export function createNet(io) {
  return {
    toRoom: (code, event, payload) => io.to(`room:${code}`).emit(event, payload),
    toSession: (session, event, ...data) => session.socket?.emit(event, ...data),
    join: (session, code) => session.socket?.join(`room:${code}`),
    leave: (session, code) => session.socket?.leave(`room:${code}`),
  };
}

export function registerSocketHandlers(io, { sessions, config, hooks, accounts = null, progress = null, seasons = null, skills, fair }) {
  const net = createNet(io);
  const rooms = new RoomManager({ net, config, sessions, hooks });
  if (accounts) { accounts.net = net; accounts.rooms = rooms; }
  skills.rooms = rooms;
  fair.net = net;
  fair.rooms = rooms;

  io.on('connection', (socket) => {
    const session = socket.data.session;

    // The same session opened in a second tab / after a refresh: the newest socket wins.
    const previous = session.socket;
    if (previous && previous !== socket) {
      previous.emit('session:replaced');
      previous.disconnect(true);
    }
    const hello = handshakeAuthSchema.parse(socket.handshake.auth ?? {}); // (checked before, see authMiddleware)
    session.worlds = worldsOf(hello);
    session.rules = hello.rules ?? 0;
    session.packs = hello.pack === PACKING; // their page can unpack a match
    if (!session.accountId) session.blocked = new Set(hello.blocked); // (accounts have their list in the database)
    fair.met(session);
    rooms.onConnect(session, socket);
    // challenge progress: kept on the session; a new session picks it up from the device's signed token
    if (!session.ch) session.ch = normalizeChallenges(progress?.readChallenges(socket.handshake.auth?.challenges) ?? null);
    const challenges = () => {
      session.ch = normalizeChallenges(session.ch); // a new day / week starts fresh
      return { ok: true, ...challengeView(session.ch), token: progress ? progress.signChallenges(session.ch) : null };
    };
    const xp = session.xp ?? 0;
    if (!session.accountId) {
      seasons?.guest(session); // a new month starts a new track
      const pay = levelPay(xp, session.paid); // levels from before they gave coins
      session.paid = pay.level;
      session.coins = (session.coins ?? 0) + pay.coins;
      session.levelCoins = pay.coins;
    }
    socket.emit('session', {
      id: session.id, token: session.token, username: session.username, signedIn: !!session.accountId, room: session.roomCode ?? null,
      xp, level: levelForXp(xp), rp: session.accountId ? session.rp ?? 0 : null, stage: session.stage ?? 0, progress: !session.accountId && progress ? progress.signSession(session) : null,
      coins: session.coins ?? 0, owned: session.owned ?? [], season: seasons?.view(session) ?? null,
      cls: session.cls, // (that this is here at all tells the client that there are classes)
      skills: skills.view(session), // (...and this, that there is a skill tree; null: could not be read)
      levelCoins: session.levelCoins || undefined, // coins for levels, given just now
      newName: (!!session.accountId && isAutoName(session.username)) || undefined, // they have to choose a name (see account:name)
      moved: session.moved || undefined, // what they had as a guest is on the account now: {level, coins}
      blocked: session.accountId ? [...(session.blocked ?? [])] : undefined, // (guests: the list is on their device)
      owner: session.owner || undefined, // the owner of the game: they have a window with the reports
    });
    session.levelCoins = 0;
    session.moved = null;

    if (session.accountId) accounts?.welcome(session);
    if (session.owner) fair.waiting().then((n) => net.toSession(session, 'owner:news', { n }), (e) => console.error('[fair play] could not count the reports:', e.message));

    const limiter = new RateLimiter(SOCKET_RATE_RULES);
    const ack = (cb, res) => typeof cb === 'function' && cb(res);

    /** Validated, rate-limited request/response handler. */
    const on = (event, schema, fn) => {
      socket.on(event, (payload, cb) => {
        if (!limiter.take(event)) return ack(cb, { ok: false, error: 'rate_limited' });
        const parsed = schema.safeParse(payload);
        if (!parsed.success) return ack(cb, { ok: false, error: 'invalid_request' });
        const fail = (err) => { console.error(`[socket] ${event} failed:`, err); ack(cb, { ok: false, error: 'server_error' }); };
        try {
          const out = fn(parsed.data);
          if (out && typeof out.then === 'function') out.then((r) => ack(cb, r), fail); else ack(cb, out);
        } catch (err) {
          fail(err);
        }
      });
    };

    on('lobby:create', createRoomSchema, (d) => rooms.createRoom(session, d));
    on('lobby:join', joinRoomSchema, (d) => {
      const r = rooms.joinRoom(session, d.code, !!d.move);
      if (r.ok && session.accountId) accounts?.came(session, d.code);
      return r;
    });
    on('lobby:quick', quickMatchSchema, (d) => rooms.quickMatch(session, d.mode, !!d.ranked, d.stage ?? 1, !!d.bots, d.theme));
    on('lobby:list', listRoomsSchema, (d) => ({ ok: true, rooms: rooms.listPublic(d?.mode, session) }));
    on('lobby:leave', z.any(), () => rooms.leave(session));
    on('lobby:ready', readySchema, (d) => rooms.setReady(session, d.ready));
    on('lobby:setMode', setModeSchema, (d) => rooms.setMode(session, d.mode));
    on('lobby:setStage', setStageSchema, (d) => rooms.setStage(session, d.stage));
    on('lobby:setTheme', setThemeSchema, (d) => rooms.setTheme(session, d.theme));
    on('lobby:setBots', setBotsSchema, (d) => rooms.setBots(session, d.n, d.skill));
    on('lobby:start', z.any(), () => rooms.startMatch(session));
    on('lobby:tutorial', z.any(), () => rooms.startTutorial(session));
    on('game:action', actionSchema, (d) => rooms.handleAction(session, d));
    on('game:chat', chatSchema, (d) => rooms.chat(session, d.i));
    // Typing: only for who has said yes to the rules, and not while their chat is off (the quick phrases always work).
    const agreed = (fn) => (d) => (session.rules >= FAIR_RULES ? fn(d) : { ok: false, error: 'rules_first' });
    const typed = (say) => agreed((d) => {
      const until = fair.quiet(session.who), text = filterChat(d.text);
      if (until !== null) return { ok: false, error: 'chat_off', until };
      if (!text) return { ok: false, error: 'empty' };
      const r = say(text);
      if (r.ok) fair.heard(session, text);
      return r;
    });
    on('game:say', saySchema, typed((text) => rooms.say(session, text)));
    on('game:emote', emoteSchema, (d) => rooms.emote(session, d.id));
    on('game:trade', tradeSchema, (d) => rooms.trade(session, d));
    on('challenges:get', z.any(), () => challenges());
    // The season page: a new month may have begun since they signed in.
    on('season:get', z.any(), async () => {
      if (!seasons) return { ok: false, error: 'unavailable' };
      const n = session.season?.n;
      if (!session.accountId) seasons.guest(session);
      else if (accounts && n !== seasonAt(seasons.now()).n) await accounts.signIn(session);
      return { ok: true, season: seasons.view(session), rp: session.accountId ? session.rp ?? 0 : null };
    });
    // Coin shop (looks and emotes). Accounts pay from the database; guests from their signed progress token.
    on('shop:get', z.any(), () => ({ ok: true, coins: session.coins ?? 0, owned: session.owned ?? [] }));
    on('shop:buy', shopBuySchema, async (d) => {
      const item = shopItem(d.id);
      if (!item) return { ok: false, error: 'unknown_item' };
      if ((session.owned ?? []).includes(item.id)) return { ok: false, error: 'already_owned' };
      if (levelForXp(session.xp ?? 0) < item.level) return { ok: false, error: 'level_too_low' };
      if (session.accountId) return accounts ? accounts.buy(session, item) : { ok: false, error: 'accounts_unavailable' };
      if ((session.coins ?? 0) < item.price) return { ok: false, error: 'not_enough_coins' };
      session.coins -= item.price;
      session.owned = [...(session.owned ?? []), item.id];
      return { ok: true, coins: session.coins, owned: session.owned, progress: progress ? progress.signSession(session) : null };
    });
    // Looks are checked against the level the SERVER knows; locked items fall back to the default.
    on('look:set', lookSchema, (d) => {
      const level = levelForXp(session.xp ?? 0);
      const was = JSON.stringify(session.look);
      session.look = sanitizeLook({ pet: 'dog', ...d }, level, session.stage ?? 0, session.owned ?? []); // milestone looks need the wave cleared, shop looks bought (no word about a pet: the dog, if they have him)
      if (JSON.stringify(session.look) !== was) rooms.showLook(session);
      return { ok: true, look: session.look, level };
    });

    // The class to play from the next match on.
    on('class:set', classSchema, (d) => {
      if (levelForXp(session.xp ?? 0) < CLASS_LEVEL) return { ok: false, error: 'level_too_low' };
      const cls = d.id === 'none' ? null : d.id;
      if (cls !== session.cls) { session.cls = cls; rooms.showLook(session); }
      return { ok: true, cls };
    });

    // The skill tree: one more point, or all of them back (for coins).
    on('skills:learn', skillSchema, (d) => skills.learn(session, d.id));
    on('skills:reset', z.any(), () => skills.reset(session));

    // Accounts (always answered; guests / servers without a database get {ok:false,error}).
    const acct = (fn) => (d) => (accounts ? fn(d) : { ok: false, error: 'accounts_unavailable' });
    on('account:profile', z.any(), acct(() => accounts.profile(session)));
    on('account:name', accountNameSchema, acct(agreed((d) => accounts.rename(session, d))));
    on('account:delete', accountDeleteSchema, acct(() => accounts.erase(session)));
    on('account:equip', equipSchema, acct((d) => accounts.equip(session, d)));
    on('leaderboard:get', leaderboardSchema, acct((d) => accounts.leaderboard(d)));
    on('friends:list', z.any(), acct(() => accounts.friends(session)));
    on('clan:get', z.any(), acct(() => accounts.clan(session)));
    on('clan:create', clanCreateSchema, acct(agreed((d) => accounts.createClan(session, d))));
    on('clan:join', clanJoinSchema, acct((d) => accounts.joinClan(session, d)));
    on('clan:leave', z.any(), acct(() => accounts.leaveClan(session)));
    on('clan:board', clanBoardSchema, acct((d) => accounts.clanBoard(d)));
    on('clan:week', z.any(), acct(() => accounts.clanWeek()));
    on('clan:chat', clanChatSchema, acct(typed((text) => accounts.clanChat(session, text))));
    on('friends:invite', friendInviteSchema, acct((d) => accounts.invite(session, d, rooms._room(session))));
    on('friends:decline', friendDeclineSchema, acct((d) => accounts.decline(session, d)));
    on('friends:request', friendNameSchema, acct((d) => accounts.request(session, d)));
    on('friends:accept', friendNameSchema, acct((d) => accounts.accept(session, d)));
    on('friends:remove', friendNameSchema, acct((d) => accounts.remove(session, d)));

    // Blocking and reporting somebody, and the owner's window (see FairPlay).
    on('report:send', reportSchema, (d) => fair.report(session, d));
    on('block:set', blockSchema, (d) => fair.block(session, d));
    on('block:list', z.any(), () => fair.blocked(session));
    on('owner:code', ownerCodeSchema, (d) => fair.claim(session, d));
    on('owner:list', ownerListSchema, (d) => fair.list(session, !!d?.done));
    on('owner:decide', ownerActSchema, (d) => fair.decide(session, d));
    on('owner:undo', ownerUndoSchema, (d) => fair.undo(session, d));

    // High-frequency path: no ack, silently drop anything invalid or over the rate limit.
    socket.on('game:input', (payload) => {
      if (!limiter.take('game:input')) return;
      const parsed = inputSchema.safeParse(payload);
      if (!parsed.success) return;
      rooms.handleInput(session, parsed.data);
    });

    // Their page can't make sense of an update (this should never happen): the match from the start, as if they had just come back.
    socket.on('match:again', () => { if (limiter.take('match:again')) rooms.again(session); });

    socket.on('ping:check', (_t, cb) => typeof cb === 'function' && cb()); // RTT probe

    socket.on('disconnect', () => {
      if (session.socket !== socket) return; // superseded by a newer socket
      rooms.onDisconnect(session);
    });
  });

  return rooms;
}
