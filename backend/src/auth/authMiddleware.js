import { handshakeAuthSchema } from '@zd/shared/schemas';
import { isNameAllowed } from '@zd/shared';

/**
 * Socket.IO handshake middleware.
 *  - A valid reconnect token resumes the previous session.
 *  - Otherwise a guest session is created from a validated username.
 *  - Supabase access tokens are verified by `verifyAccessToken` once phase 7 wires it in;
 *    until then, presenting one is rejected rather than silently trusted.
 */
export function createAuthMiddleware(sessions, { verifyAccessToken = null, onSignIn = null, progress = null } = {}) {
  return (socket, next) => {
    const parsed = handshakeAuthSchema.safeParse(socket.handshake.auth ?? {});
    if (!parsed.success) return next(new Error('invalid_auth'));
    const { username, reconnectToken, accessToken, progress: progressToken } = parsed.data;

    if (reconnectToken) {
      const s = sessions.getByToken(reconnectToken);
      if (s) {
        socket.data.session = s;
        return next();
      }
      // Unknown/expired token: fall through and make a fresh guest session.
    }
    if (accessToken) {
      if (!verifyAccessToken) return next(new Error('auth_unavailable'));
      return Promise.resolve(verifyAccessToken(accessToken))
        .then((user) => {
          // Account names are set outside the game, so they get the same filter; a blocked one plays under a neutral name.
          const name = isNameAllowed(user.username) ? user.username : `Player ${String(user.id).slice(0, 4)}`;
          const session = sessions.create(name, { accountId: user.id });
          socket.data.session = session;
          return Promise.resolve(onSignIn?.(session)).catch(() => {}).then(() => next());
        })
        .catch(() => next(new Error('invalid_token')));
    }
    if (!username) return next(new Error('username_required'));
    if (!isNameAllowed(username)) return next(new Error('name_not_allowed'));
    const session = sessions.create(username);
    const saved = progressToken ? progress?.read(progressToken) : null; // guest progress, only if the server signed it
    session.xp = saved?.xp ?? 0;
    session.stage = saved?.stage ?? 0; // best wave cleared: the stages they may start from
    session.coins = saved?.coins ?? 0; // guests earn coins too, for the shop
    session.owned = saved?.owned ?? [];
    session.season = saved?.season ?? null;
    socket.data.session = session;
    next();
  };
}
