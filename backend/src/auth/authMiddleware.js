import { randomUUID } from 'node:crypto';
import { handshakeAuthSchema } from '@zd/shared/schemas';
import { isNameAllowed } from '@zd/shared';

/**
 * Socket.IO handshake middleware.
 *  - A valid reconnect token resumes the previous session.
 *  - Otherwise a guest session is created from a validated username.
 *  - Supabase access tokens are verified by `verifyAccessToken` once phase 7 wires it in;
 *    until then, presenting one is rejected rather than silently trusted.
 *  - Whoever may not play any more (see FairPlay) doesn't get in.
 */
export function createAuthMiddleware(sessions, { verifyAccessToken = null, onSignIn = null, progress = null, rooms = () => null, fair = null } = {}) {
  const nameOk = (name) => (fair ? fair.nameOk(name) : isNameAllowed(name));
  /** The session is found: is this player welcome? */
  const letIn = async (socket, session, next) => {
    await fair?.ready();
    if (fair?.isOut(session.who)) {
      if (!session.roomCode) sessions.delete(session);
      return next(new Error('shut_out'));
    }
    socket.data.session = session;
    return next();
  };
  /** A new session for a guest, with what their device brings along (only if the server signed it). */
  const guest = (username, token) => {
    const session = sessions.create(username), saved = token ? progress?.read(token) : null;
    session.xp = saved?.xp ?? 0;
    session.stage = saved?.stage ?? 0; // best wave cleared: the stages they may start from
    session.coins = saved?.coins ?? 0; // guests earn coins too, for the shop
    session.owned = saved?.owned ?? [];
    session.paid = saved?.paid ?? 0; // the level up to which they got their coins for levels
    session.season = saved?.season ?? null;
    session.skills = saved?.skills ?? {}; // the skill tree
    session.guest = saved?.guest ?? randomUUID();
    session.who = progress?.who('g', session.guest) ?? null;
    return session;
  };
  return (socket, next) => {
    const parsed = handshakeAuthSchema.safeParse(socket.handshake.auth ?? {});
    if (!parsed.success) return next(new Error('invalid_auth'));
    const { username, reconnectToken, accessToken, progress: progressToken, blocked } = parsed.data;

    const known = reconnectToken ? sessions.getByToken(reconnectToken) : null; // (null: unknown or expired, so a fresh session)
    // Somebody who signs in never goes on as the guest they were: friends, xp and rank belong to the account.
    if (known && (known.accountId || !accessToken)) return letIn(socket, known, next);
    if (accessToken) {
      if (!verifyAccessToken) return next(new Error('auth_unavailable'));
      return Promise.resolve(verifyAccessToken(accessToken))
        .then(async (user) => {
          await fair?.ready();
          // Account names are set outside the game, so they get the same filter; a blocked one plays under a neutral name.
          const name = nameOk(user.username) ? user.username : `Player ${String(user.id).slice(0, 4)}`;
          // The app was closed in the middle of something? Back to it. Signed in while waiting in a lobby? They keep their place.
          const session = rooms()?.seatOf(user.id) ?? (known && rooms()?.inLobby(known) ? sessions.signIn(known, name, user.id) : sessions.create(name, { accountId: user.id }));
          session.who = progress?.who('a', user.id) ?? null;
          // What this device has earned as a guest (only if the server signed it): a new account takes it along.
          await Promise.resolve(onSignIn?.(session, progressToken ? progress?.read(progressToken) ?? null : null)).catch(() => {});
          if (blocked) await fair?.bring(session, blocked).catch((e) => console.error('[fair play] could not take over a block list:', e.message)); // (made as a guest)
          return letIn(socket, session, next);
        })
        .catch(() => next(new Error('invalid_token')));
    }
    if (!username) return next(new Error('username_required'));
    if (!isNameAllowed(username)) return next(new Error('name_not_allowed'));
    return Promise.resolve(fair?.ready())
      .then(() => (nameOk(username) ? letIn(socket, guest(username, progressToken), next) : next(new Error('name_not_allowed')))) // (taken away from somebody)
      .catch((e) => { console.error('[auth] a guest could not come in:', e); next(new Error('server_error')); });
  };
}
