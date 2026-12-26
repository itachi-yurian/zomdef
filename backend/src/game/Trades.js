import { GEAR, GOODS, TRADE, TRADE_MODES, goodsOf, goodsWorth, slotsUsed } from '@zd/shared';

const fail = (error) => ({ ok: false, error });
const EVERY = 0.2; // seconds between two looks at what both have (and the least time between two updates)
const BOT_THINKS = 0.9; // seconds a bot looks at a deal before it answers...
const BOT_WAITS = 45; // ...and how long it stands there with nothing happening

/**
 * Trading. A deal belongs to two players: what `a` gives and what `b` gives, and whether each has said yes to it. Every
 * change makes a new version (`rev`) that nobody has said yes to yet, so nobody can agree to one thing and get another.
 * The swap itself happens in one go, after checking both sides once more: nothing is ever there twice, or lost.
 */
export class Trades {
  constructor(room) {
    this.room = room;
    this.on = TRADE_MODES.has(room.mode) && !room.tutorial;
    this.asks = new Map(); // `from>to` -> {from, to, until}
    this.deals = new Map(); // player id -> the deal they are in (both of them the same one)
    this.lookAt = 0;
  }

  /** One request of a player (already checked for its shape, see tradeSchema). */
  handle(p, d) {
    if (!this.on) return fail('no_trading');
    if (d.t === 'ask') return this.ask(p, this.room.players.get(d.p));
    if (d.t === 'answer') return this.answer(p, this.room.players.get(d.p), d.yes);
    const deal = this.deals.get(p.id);
    if (!deal) return fail('no_trade');
    if (d.t === 'set') return this.set(deal, p, d);
    if (d.t === 'ok') return this.agree(deal, p, d.rev, d.on);
    this.close(deal, 'stopped', p);
    return { ok: true };
  }

  /** Somebody who can trade at all: alive, on foot or not, and still themselves. */
  _able(p) { return !!p && p.alive && !p.zombie && p.connected && this.room.players.get(p.id) === p; }
  _apart(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  // ---- finding each other -----------------------------------------------------------------------
  ask(p, q) {
    const { room } = this;
    if (!q || q === p || !this._able(p) || !this._able(q) || room.hostile(p, q)) return fail('cannot_trade');
    if (this._apart(p, q) > TRADE.range) return fail('too_far');
    if (this.deals.has(p.id)) return fail('trading');
    if (this.deals.has(q.id)) return fail('they_are_trading');
    if (this.asks.delete(`${q.id}>${p.id}`)) { this._open(q, p); return { ok: true }; } // they had asked, too
    if (room.time < (p.askAt ?? 0)) return fail('too_fast');
    p.askAt = room.time + TRADE.again;
    this.asks.set(`${p.id}>${q.id}`, { from: p, to: q, until: room.time + TRADE.wait, bot: q.bot ? room.time + 0.6 : 0 });
    if (!q.bot) room.emitTo(q.id, 'match:trade', { ask: p.id, s: TRADE.wait });
    return { ok: true, s: TRADE.wait };
  }

  answer(p, q, yes) {
    if (!q || !this.asks.delete(`${q.id}>${p.id}`)) return fail('no_trade');
    if (!yes) { this._tell(q, { no: p.id }); return { ok: true }; }
    if (this.deals.has(p.id) || this.deals.has(q.id)) return fail('they_are_trading');
    if (!this._able(p) || !this._able(q)) return fail('cannot_trade');
    if (this._apart(p, q) > TRADE.far) return fail('too_far');
    this._open(q, p);
    return { ok: true };
  }

  _tell(p, msg) { if (!p.bot) this.room.emitTo(p.id, 'match:trade', msg); }

  _open(a, b) {
    for (const [k, x] of this.asks) if (x.from === a || x.from === b) this.asks.delete(k);
    const deal = { a, b, give: new Map([[a, {}], [b, {}]]), yes: new Set(), rev: 1, at: this.room.time, sent: '' };
    this.deals.set(a.id, deal);
    this.deals.set(b.id, deal);
    this._send(deal);
  }

  close(deal, why, by = null) {
    this.deals.delete(deal.a.id);
    this.deals.delete(deal.b.id);
    for (const [p, q] of [[deal.a, deal.b], [deal.b, deal.a]]) this._tell(p, { closed: why, with: q.id, mine: by === p || undefined });
  }

  /** The deal of `p`, if they are in one. */
  of(p) { return this.deals.get(p.id) ?? null; }
  other(deal, p) { return deal.a === p ? deal.b : deal.a; }

  // ---- the deal ---------------------------------------------------------------------------------
  goods(p) { return goodsOf({ res: this.room.poolOf(p).res, reserve: p.reserve, gear: p.gear, owned: p.owned }); }
  /** The stars of their guns, {gun: how many}: they go along with it. */
  stars(p) { return Object.fromEntries(p.owned.filter((id) => p.starsOf(id)).map((id) => [id, p.starsOf(id)])); }

  /** Either of them may change either half: how much of `good` the one side gives. */
  set(deal, p, { side, good, n }) {
    const owner = side === 'give' ? p : this.other(deal, p), give = deal.give.get(owner);
    const most = this.goods(owner)[good] ?? 0, now = Math.min(most, n);
    if ((give[good] ?? 0) === now) return { ok: true };
    if (now) give[good] = now; else delete give[good];
    this._changed(deal);
    this._send(deal);
    return { ok: true };
  }

  _changed(deal) { deal.rev++; deal.yes.clear(); deal.at = this.room.time; deal.mood = null; }

  agree(deal, p, rev, on) {
    if (rev !== deal.rev) return fail('changed');
    if (on && this._problem(deal)) return fail('trade_impossible');
    if (on) deal.yes.add(p); else deal.yes.delete(p);
    if (deal.yes.size === 2) this._swap(deal); else this._send(deal);
    return { ok: true };
  }

  /** Why the deal can't be made: {who, what} ('empty', 'bag', 'ammo', 'gear' or 'owned'), or null. */
  _problem(deal) {
    const { a, b, give } = deal;
    if (!Object.keys(give.get(a)).length && !Object.keys(give.get(b)).length) return { who: null, what: 'empty' };
    for (const p of [a, b]) {
      const out = give.get(p), into = give.get(this.other(deal, p)), pool = this.room.poolOf(p);
      const after = Object.fromEntries(Object.entries(pool.res).map(([r, n]) => [r, n - (out[r] ?? 0) + (into[r] ?? 0)]));
      if (slotsUsed(after) > Math.max(pool.slots, pool.used)) return { who: p, what: 'bag' };
      for (const [id, n] of Object.entries(into)) {
        const g = GOODS[id];
        if (g.kind === 'ammo' && p.reserve[g.key] - (out[id] ?? 0) + n > Math.max(p.ammoMax(g.key), p.reserve[g.key])) return { who: p, what: 'ammo' };
        if (g.kind === 'gear' && p.gear[g.key] - (out[id] ?? 0) + n > GEAR[g.key].max) return { who: p, what: 'gear' };
        if (g.kind === 'weapon' && p.weapons.has(g.key)) return { who: p, what: 'owned' };
      }
    }
    return null;
  }

  /** Both have said yes to this version: everything changes hands at once. */
  _swap(deal) {
    const { a, b, give } = deal, { room } = this;
    if (this._short(deal) || this._problem(deal)) { this._changed(deal); this._send(deal); return; }
    const stock = (p, kind) => (kind === 'res' ? room.poolOf(p).res : kind === 'ammo' ? p.reserve : p.gear);
    const take = (p) => Object.entries(give.get(p)).map(([id, n]) => {
      const { kind, key } = GOODS[id];
      if (kind === 'weapon') return { kind, key, held: p.dropWeapon(key) }; // (with its stars and what is in its magazine)
      stock(p, kind)[key] -= n;
      return { kind, key, n };
    });
    const put = (p, things) => { for (const { kind, key, n, held } of things) if (kind === 'weapon') p.giveWeapon(key, held); else stock(p, kind)[key] += n; };
    const from = [take(a), take(b)]; // first everything leaves, then it arrives
    put(b, from[0]);
    put(a, from[1]);
    for (const p of [a, b]) { p.dirty = true; room.poolOf(p).dirty = true; }
    this.deals.delete(a.id);
    this.deals.delete(b.id);
    for (const [p, q] of [[a, b], [b, a]]) this._tell(p, { closed: 'done', with: q.id, got: give.get(q), gave: give.get(p) });
    room.fx('trade', (a.x + b.x) / 2, (a.y + b.y) / 2, { p: a.id, q: b.id });
    room.bots?.traded(a, b);
  }

  /** Somebody no longer has what they were going to give (they built with it, or fired it): the deal shrinks. */
  _short(deal) {
    let less = false;
    for (const p of [deal.a, deal.b]) {
      const give = deal.give.get(p), has = this.goods(p);
      for (const id of Object.keys(give)) {
        const n = Math.min(give[id], has[id] ?? 0);
        if (n === give[id]) continue;
        if (n) give[id] = n; else delete give[id];
        less = true;
      }
    }
    return less;
  }

  _send(deal) {
    const bad = this._problem(deal);
    for (const p of [deal.a, deal.b]) {
      const q = this.other(deal, p);
      this._tell(p, {
        with: q.id, rev: deal.rev, give: { ...deal.give.get(p) }, get: { ...deal.give.get(q) }, theirs: this.goods(q), stars: this.stars(q), yes: [deal.yes.has(p), deal.yes.has(q)],
        bad: bad ? { what: bad.what, who: bad.who ? (bad.who === p ? 'you' : 'they') : undefined } : undefined, mood: deal.mood || undefined,
      });
    }
    deal.sent = this._state(deal);
  }
  /** What both have, as one text: when it changes, both have to hear about it. */
  _state(deal) { return JSON.stringify([deal.a, deal.b].map((p) => [this.goods(p), this.stars(p), this.room.poolOf(p).slots])); }

  // ---- every tick --------------------------------------------------------------------------------
  update() {
    const { time } = this.room;
    if (!this.on || time < this.lookAt) return;
    this.lookAt = time + EVERY;
    for (const [k, x] of this.asks) {
      if (time >= x.until || !this._able(x.from) || !this._able(x.to)) { this.asks.delete(k); this._tell(x.from, { no: x.to.id, late: true }); } else if (x.bot && time >= x.bot) {
        this.asks.delete(k);
        if (this.deals.has(x.from.id) || this.deals.has(x.to.id) || this._apart(x.from, x.to) > TRADE.far || this.room.bots?.busy(x.to)) this._tell(x.from, { no: x.to.id }); else this._open(x.from, x.to);
      }
    }
    for (const deal of new Set(this.deals.values())) {
      const { a, b } = deal;
      if (!this._able(a) || !this._able(b)) this.close(deal, 'gone');
      else if (this._apart(a, b) > TRADE.far) this.close(deal, 'too_far');
      else {
        if (this._short(deal)) { this._changed(deal); this._send(deal); } else if (this._state(deal) !== deal.sent) this._send(deal);
        const bot = a.bot ? a : b.bot ? b : null;
        if (bot) this._bot(deal, bot, time);
      }
    }
  }

  /** A bot says yes to what is worth it, and to every present. */
  _bot(deal, bot, time) {
    if (this.room.bots?.busy(bot) || time - deal.at > BOT_WAITS) { this.close(deal, 'busy', bot); return; }
    if (deal.yes.has(bot) || deal.mood || time - deal.at < BOT_THINKS || this._problem(deal)) return;
    const other = this.other(deal, bot), gives = goodsWorth(deal.give.get(bot), this.stars(bot)), gets = goodsWorth(deal.give.get(other), this.stars(other));
    if (gets >= gives - 1e-9) this.agree(deal, bot, deal.rev, true); else { deal.mood = 'more'; this._send(deal); }
  }
}
