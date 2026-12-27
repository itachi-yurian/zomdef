import { randomBytes, randomUUID } from 'node:crypto';

/**
 * In-memory player sessions. A session survives socket disconnects so that a player can
 * reconnect (page refresh, network blip) and resume their room/match using the private
 * `token`. The token is only ever sent to its owner and never appears in room listings.
 */
export class SessionStore {
  constructor() {
    this.byId = new Map();
    this.byToken = new Map();
  }

  create(username, extra = {}) {
    const session = {
      id: randomUUID().slice(0, 8),
      token: randomBytes(24).toString('hex'), // 48 hex chars
      username,
      socket: null,
      connected: false,
      roomCode: null,
      accountId: extra.accountId ?? null, // Supabase user id once authenticated (phase 7)
      xp: 0, // lifetime xp (guests: from their signed progress token; accounts: from the profile)
      look: null, // chosen hat / colour / skin, checked against the level
      cls: null, // the class they want to play (once their level allows it, see classFor)
      skills: {}, // their skill tree ({id: points}, see SkillService)
      guest: null, // guests: a random id that stays the same (it comes with their progress token)
      who: null, // the word for this person in block lists and reports (see ProgressTokens.who)
      blocked: null, // whom they have blocked: a Set of such words
    };
    this.byId.set(session.id, session);
    this.byToken.set(session.token, session);
    return session;
  }

  /** A guest signs in: the same session (and place in a lobby), but with everything that is the account's, not the guest's. */
  signIn(session, username, accountId) {
    return Object.assign(session, { username, accountId, xp: 0, stage: 0, coins: 0, owned: [], paid: 0, season: null, look: null, friends: null, skills: {}, skillMarks: null, guest: null, blocked: null });
  }

  getByToken(token) { return this.byToken.get(token) ?? null; }
  get(id) { return this.byId.get(id) ?? null; }

  delete(session) {
    this.byId.delete(session.id);
    this.byToken.delete(session.token);
  }
}
