import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { SEASON_TIERS, SEASON_TIERS_BEFORE, SKILL_GROUPS, fitSkills, levelForXp, ownable, petsBefore, readSkillNumbers, skillNumbers } from '@zd/shared';

const whole = (n) => Number.isSafeInteger(n) && n >= 0;
/** The skill tree in a token, as far as it is one somebody with this much xp can have. */
const treeOf = (list, xp) => fitSkills(readSkillNumbers(Array.isArray(list) ? Object.fromEntries(SKILL_GROUPS.map((g, i) => [g, whole(list[i]) ? list[i] : 0])) : {}), levelForXp(xp));

/**
 * Guest progress (total xp) lives on the player's device as a token the SERVER signed, so a
 * guest keeps their level and unlocked looks without an account, and cannot raise it by
 * editing the token. Format: base64url(JSON {v, xp, st, iat}) + "." + base64url(HMAC-SHA256).
 * `st` is the best wave they have cleared (the stages they may start from), `c` their coins and
 * `o` the looks they own (bought, or given by the server). `s` is the season: its number, the xp earned in it and
 * the steps of the reward track already given; `sl` how many steps the track had then (an older token doesn't say: 20.
 * Whoever was past its end is given the new steps from there on). `l`: the level up to which they got the coins for their levels (an
 * older token has none: they get them for all levels so far). `p`: from after pets were sold (an older one still turns
 * the pets of its level into looks they own). `k`: the skill tree, a number for each of SKILL_GROUPS.
 */
export class ProgressTokens {
  constructor(secret) {
    if (!secret) {
      secret = randomBytes(32).toString('hex');
      console.warn('[progress] PROGRESS_SECRET is not set: guest levels reset whenever the server restarts.');
    }
    this.key = Buffer.from(String(secret));
  }

  _sig(body) { return createHmac('sha256', this.key).update(body).digest('base64url'); }

  sign(xp, stage = 0, coins = 0, owned = [], season = null, paid = 0, skills = null) {
    const tree = Object.values(skillNumbers(skills ?? {}));
    const body = Buffer.from(JSON.stringify({
      v: 1, xp: Math.max(0, Math.floor(xp)), st: Math.max(0, Math.floor(stage) || 0), c: Math.max(0, Math.floor(coins) || 0), o: owned.filter((id) => ownable(id)), p: 1,
      ...(season ? { s: [season.n, season.xp, season.tier], sl: SEASON_TIERS } : null), ...(paid > 0 ? { l: paid } : null), ...(tree.some(Boolean) ? { k: tree } : null),
      iat: Math.floor(Date.now() / 1000),
    })).toString('base64url');
    return `${body}.${this._sig(body)}`;
  }

  /** Daily / weekly challenge progress, signed the same way (a different `v`, so it can't pass as xp). */
  signChallenges(st) {
    const body = Buffer.from(JSON.stringify({ v: 'c1', d: st.d, w: st.w, dp: st.dp, wp: st.wp })).toString('base64url');
    return `${body}.${this._sig(body)}`;
  }

  /** @returns {{d,w,dp,wp}|null} (still to be checked with normalizeChallenges) */
  readChallenges(token) {
    const d = this._open(token);
    return d?.v === 'c1' ? { d: d.d, w: d.w, dp: d.dp, wp: d.wp } : null;
  }

  _open(token) {
    if (typeof token !== 'string') return null;
    const [body, sig, extra] = token.split('.');
    if (!body || !sig || extra !== undefined) return null;
    const want = Buffer.from(this._sig(body)), got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  }

  /** @returns {number|null} the xp stored in a valid token, otherwise null */
  verify(token) { return this.read(token)?.xp ?? null; }

  /** A guest session's progress, signed. */
  signSession(s) { return this.sign(s.xp ?? 0, s.stage ?? 0, s.coins ?? 0, s.owned ?? [], s.season ?? null, s.paid ?? 0, s.skills); }

  /** @returns {{xp:number, stage:number, coins:number, owned:string[], paid:number, skills:object, season:{n,xp,tier}|null}|null} everything stored in a valid token */
  read(token) {
    if (typeof token !== 'string') return null;
    const [body, sig, extra] = token.split('.');
    if (!body || !sig || extra !== undefined) return null;
    const want = Buffer.from(this._sig(body)), got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    try {
      const d = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (d?.v !== 1 || !Number.isSafeInteger(d.xp) || d.xp < 0) return null;
      const owned = Array.isArray(d.o) ? [...new Set(d.o.filter((id) => typeof id === 'string' && ownable(id)))] : [];
      if (!d.p) for (const id of petsBefore(d.xp)) if (!owned.includes(id)) owned.push(id);
      return { xp: d.xp, stage: Number.isSafeInteger(d.st) && d.st > 0 ? d.st : 0, coins: Number.isSafeInteger(d.c) && d.c > 0 ? d.c : 0, owned, paid: whole(d.l) ? d.l : 0, skills: treeOf(d.k, d.xp), season: Array.isArray(d.s) && d.s.length === 3 && d.s.every(whole) ? { n: d.s[0], xp: d.s[1], tier: d.sl ? d.s[2] : Math.min(SEASON_TIERS_BEFORE, d.s[2]) } : null };
    } catch { return null; }
  }
}
