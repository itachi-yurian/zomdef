/**
 * Token-bucket rate limiter. One instance per socket; `take(name)` returns false when the
 * caller exceeds the configured rate for that event category.
 */
export class RateLimiter {
  /** @param {Record<string,{rate:number, burst:number}>} rules  rate = tokens/sec */
  constructor(rules, now = () => performance.now()) {
    this.rules = rules;
    this.now = now;
    this.buckets = new Map();
    this.violations = 0;
  }

  take(name) {
    const rule = this.rules[name] ?? this.rules.default;
    const t = this.now();
    let b = this.buckets.get(name);
    if (!b) this.buckets.set(name, (b = { tokens: rule.burst, last: t }));
    b.tokens = Math.min(rule.burst, b.tokens + ((t - b.last) / 1000) * rule.rate);
    b.last = t;
    if (b.tokens < 1) {
      this.violations++;
      return false;
    }
    b.tokens -= 1;
    return true;
  }
}

export const SOCKET_RATE_RULES = {
  'game:input': { rate: 30, burst: 12 }, // client sends 20/s; headroom for jitter, not for speed hacks
  'lobby:list': { rate: 2, burst: 4 },
  'game:action': { rate: 14, burst: 24 }, // build/upgrade/weapon swaps; a human cannot exceed this
  'game:chat': { rate: 1, burst: 3 },
  'game:say': { rate: 0.5, burst: 2 },
  'game:emote': { rate: 2, burst: 5 },
  'game:trade': { rate: 12, burst: 24 }, // (holding + down)
  'match:again': { rate: 0.2, burst: 3 },
  'clan:chat': { rate: 0.5, burst: 3 },
  'friends:invite': { rate: 1, burst: 8 }, // a whole squad, one after the other
  'friends:request': { rate: 0.5, burst: 6 },
  'shop:buy': { rate: 1, burst: 5 },
  'account:name': { rate: 0.5, burst: 6 },
  'account:delete': { rate: 0.2, burst: 3 },
  'report:send': { rate: 0.2, burst: 5 },
  'block:set': { rate: 1, burst: 10 },
  'owner:code': { rate: 0.05, burst: 5 },
  default: { rate: 5, burst: 10 },
};
