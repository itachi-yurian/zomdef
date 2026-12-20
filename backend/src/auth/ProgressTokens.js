import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Guest progress (total xp) lives on the player's device as a token the SERVER signed, so a
 * guest keeps their level and unlocked looks without an account, and cannot raise it by
 * editing the token. Format: base64url(JSON {v, xp, iat}) + "." + base64url(HMAC-SHA256).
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

  sign(xp) {
    const body = Buffer.from(JSON.stringify({ v: 1, xp: Math.max(0, Math.floor(xp)), iat: Math.floor(Date.now() / 1000) })).toString('base64url');
    return `${body}.${this._sig(body)}`;
  }

  /** @returns {number|null} the xp stored in a valid token, otherwise null */
  verify(token) {
    if (typeof token !== 'string') return null;
    const [body, sig, extra] = token.split('.');
    if (!body || !sig || extra !== undefined) return null;
    const want = Buffer.from(this._sig(body)), got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    try {
      const d = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      return d?.v === 1 && Number.isSafeInteger(d.xp) && d.xp >= 0 ? d.xp : null;
    } catch { return null; }
  }
}
