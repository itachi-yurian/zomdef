import { RESET_PRICE, SKILL_GROUPS, fitSkills, learnSkill, readSkillNumbers, skillBlocked, skillNumbers, spentPoints } from '@zd/shared';

const fail = (error) => ({ ok: false, error });
/** The inventory rows that hold an account's tree: a number for every part of it (see skillNumbers). */
const markOf = (group) => `skills_${group}`;
const TRIES = 4;

/**
 * Everybody's skill tree (see shared/skills): one more point in it, and all points back for coins.
 *
 * `session.skills` is what somebody has learned. A guest's tree travels in their signed progress token. An account's is
 * in the database (`session.skillMarks`: the numbers as they are there), and a number only changes if it still is what
 * we think it is, so two devices never undo each other's points. In a match a new point counts at once.
 */
export class SkillService {
  constructor({ repo = null, progress = null } = {}) {
    this.repo = repo;
    this.progress = progress;
    this.rooms = null; // the RoomManager, set once it exists
  }

  /** What the client gets to see: a number for every part of the tree, or null if the database did not answer. */
  view(session) { return session.accountId && !session.skillMarks ? null : skillNumbers(session.skills); }

  /** Reads what an account has learned. How much of it counts depends on the level: see `fit`. */
  async read(session) {
    const rows = await this.repo.getMarks(session.accountId, SKILL_GROUPS.map(markOf));
    session.skillMarks = Object.fromEntries(SKILL_GROUPS.map((g) => [g, rows[markOf(g)] ?? 0]));
  }

  /** A new account takes along the tree its player had as a guest. */
  async move(session, skills) {
    if (!session.skillMarks) await this.read(session);
    if (await this._write(session, skills)) session.skills = skills;
  }

  fit(session) { session.skills = fitSkills(readSkillNumbers(session.skillMarks), this.rooms.levelOf(session)); }

  /** An account's tree as it is in the database, before anything is done with it (a guest's is always complete). */
  async _ready(session) {
    if (!session.accountId) return;
    if (!session.skillMarks) await this.read(session);
    this.fit(session);
  }

  /** One more point in the skill `id`. */
  learn(session, id) {
    return this._alone(session, async () => {
      await this._ready(session);
      for (let n = 0; n < TRIES; n++) {
        const why = skillBlocked(session.skills, id, this.rooms.levelOf(session));
        if (why) return fail(why);
        const skills = learnSkill(session.skills, id);
        if (await this._write(session, skills)) return this._done(session, skills);
      }
      return fail('server_busy');
    });
  }

  /** All points back, for coins. Not in the middle of a match. */
  reset(session) {
    return this._alone(session, async () => {
      if (this.rooms.playing(session)) return fail('not_in_a_match');
      await this._ready(session);
      if (!spentPoints(session.skills)) return fail('nothing_to_reset');
      if (!session.accountId) {
        if ((session.coins ?? 0) < RESET_PRICE) return fail('not_enough_coins');
        session.coins -= RESET_PRICE;
        return this._done(session, {});
      }
      const coins = await this.repo.spendCoins(session.accountId, RESET_PRICE);
      if (coins === null) return fail('not_enough_coins');
      session.coins = coins;
      try {
        for (let n = 0; n < TRIES; n++) if (await this._write(session, {})) return this._done(session, {});
      } catch (e) { console.error('[skills] could not reset the tree of', session.accountId, e.message); }
      session.coins = await this.repo.addCoins(session.accountId, RESET_PRICE); // it did not work: here is your money
      return fail('server_busy');
    });
  }

  /** One request at a time: two quick taps are not two points. */
  async _alone(session, fn) {
    if (session.learning) return fail('too_fast');
    session.learning = true;
    try { return await fn(); } finally { session.learning = false; }
  }

  /** Accounts: writes what has changed. False if another device was faster; then `session` has what is there now. */
  async _write(session, skills) {
    if (!session.accountId) return true;
    const want = skillNumbers(skills), have = session.skillMarks;
    for (const g of SKILL_GROUPS) {
      if (want[g] === have[g]) continue;
      if (!(await this.repo.moveMark(session.accountId, markOf(g), have[g], want[g]))) { await this.read(session); this.fit(session); return false; }
      have[g] = want[g];
    }
    return true;
  }

  _done(session, skills) {
    const { rooms } = this, numbers = skillNumbers(skills);
    session.skills = skills;
    rooms.skillsChanged(session);
    if (session.accountId) for (const s of rooms.sessions.byId.values()) { // the same player on another device
      if (s === session || s.accountId !== session.accountId) continue;
      Object.assign(s, { skills, skillMarks: { ...session.skillMarks }, coins: session.coins });
      rooms.skillsChanged(s);
      rooms.net.toSession(s, 'skills', { skills: numbers, coins: s.coins });
    }
    return { ok: true, skills: numbers, coins: session.coins ?? 0, progress: session.accountId || !this.progress ? null : this.progress.signSession(session) };
  }
}
