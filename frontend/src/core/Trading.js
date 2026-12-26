import { GOODS, TRADE, goodsOf } from '@zd/shared';
import { clearNotes, note } from '../ui/dom.js';
import { REASON_TEXT } from '../systems/ClientWorld.js';

const GAP = 0.09; // seconds between two changes we send
const LOOK = 0.9; // seconds you can't say yes after the other one has changed something
const QUIET = new Set(['no_trade', 'changed']); // (over already, or something newer is on its way)
const SIGN = '🔄', TIP = 'zd.tip.trade';

/** "20 Wood, 5 Iron, Shotgun": what is in `goods` ({id: how many}), three things at most by name. */
export function goodsText(goods) {
  const all = Object.entries(goods).sort((a, b) => GOODS[b[0]].worth * b[1] - GOODS[a[0]].worth * a[1]);
  const said = all.slice(0, 3).map(([id, n]) => (GOODS[id].kind === 'weapon' ? GOODS[id].name : `${n} ${GOODS[id].name}`));
  return said.join(', ') + (all.length > 3 ? ` +${all.length - 3} more` : '');
}

/**
 * Trading with somebody next to you, the player's end of backend/src/game/Trades.js: the server keeps the deal, this
 * shows it and says what you would like. What you change is shown at once and sent bit by bit.
 */
export class Trading {
  /** `open()`: show the window. `done()`: it is no longer needed. */
  constructor(game, { open, done }) {
    this.g = game;
    this.open = open;
    this.done = done;
    this.fill(game.init.trade);
  }

  /** You (come back) into the match, or it has ended (`on`: false): whatever was going on is over. */
  fill(on) {
    clearNotes(SIGN); // (a question nobody can answer any more)
    this.on = !!on; // (a server from before there was trading says nothing)
    this.asked = new Map(); // player id -> until when they may answer
    this.asks = new Map(); // player id -> until when you may answer them
    this.wish = new Map(); // `side good` -> how many you want there; not yet sent, or not yet confirmed
    this.deal = null;
    this.sent = -1; // when the last change was sent
    this.busy = false;
    this.lookUntil = 0;
    this.tipAt = 0;
  }

  _name(id) { return this.g.entities.get(id)?.name ?? 'They'; }
  _send(d) { return this.g.socket.request('game:trade', d); }
  _wrong(r) {
    if (r?.ok || QUIET.has(r?.error)) return;
    note(REASON_TEXT[r?.error] ?? "That didn't work", { kind: 'bad', ms: 2200 });
    this.g.audio.play('error');
  }

  // ---- finding each other -----------------------------------------------------------------------
  /** Whoever you could trade with if they stood next to you: [{p, near, wait}], always in the same order. */
  mates() {
    const g = this.g, me = g.entities.get(g.me);
    if (!me) return [];
    const now = g.time;
    return g.drawPlayers.filter((p) => p.id !== g.me && p.state === 0 && !p.zombie).map((p) => {
      const until = this.asked.get(p.id);
      return { p, near: Math.hypot(p.x - me.x, p.y - me.y) <= TRADE.range - 6, wait: until > now ? Math.ceil(until - now) : 0 };
    });
  }

  async ask(id) {
    if (this.asks.has(id)) { this.answer(id, true); return; }
    this.asked.set(id, this.g.time + TRADE.wait);
    const r = await this._send({ t: 'ask', p: id });
    if (!r?.ok) this.asked.delete(id);
    this._wrong(r);
  }

  async answer(id, yes) {
    if (!this.asks.delete(id)) return;
    this._wrong(await this._send({ t: 'answer', p: id, yes }));
  }

  /** The key: say yes to who has asked, or open the window. */
  key() {
    const [who] = [...this.asks].filter(([, until]) => until > this.g.time).pop() ?? [];
    if (who) this.answer(who, true); else this.open();
  }

  // ---- the deal ---------------------------------------------------------------------------------
  /** How many of `good` are in the deal on that `side` ('give' or 'get'), the way you want it. */
  has(side, good) { return this.wish.get(`${side} ${good}`) ?? this.deal?.[side][good] ?? 0; }
  /** What could be put there at all: {good: how many}. */
  stock(side) { return side === 'get' ? this.deal?.theirs ?? {} : this.g.you ? goodsOf(this.g.you) : {}; }

  /** The stars of the guns of that side, {gun: how many}. */
  stars(side) { return (side === 'get' ? this.deal?.stars : this.g.you?.stars) ?? {}; }

  /** One step more (or less) of it. Returns false when there is nothing left to move. */
  step(side, good, dir, times = 1) {
    if (!this.deal) return false;
    const now = this.has(side, good), most = this.stock(side)[good] ?? 0, by = GOODS[good].step * times;
    const n = Math.max(0, Math.min(most, dir > 0 ? now + by : now - by));
    if (n === now) return false;
    this.wish.set(`${side} ${good}`, n);
    this.flush();
    return true;
  }

  async flush() {
    if (this.busy || !this.deal || !this.wish.size || this.g.time - this.sent < GAP) return;
    const [[k, n]] = this.wish, [side, good] = k.split(' ');
    this.busy = true;
    this.sent = this.g.time;
    const r = await this._send({ t: 'set', side, good, n });
    this.busy = false;
    if (this.wish.get(k) === n || !r?.ok) this.wish.delete(k); // (the server has told us the new deal by now)
    this._wrong(r);
  }

  /** You can say yes: everything is sent, it is possible, and you had a moment to look at it. */
  get ready() { return !!this.deal && !this.deal.bad && !this.wish.size && this.g.time >= this.lookUntil; }
  async agree() {
    const d = this.deal, on = !d?.yes[0];
    if (!d || (on && !this.ready)) return;
    this._wrong(await this._send({ t: 'ok', rev: d.rev, on }));
  }

  /** Enough: you don't want to trade any more. */
  stop() {
    if (!this.deal) return;
    this.deal = null;
    this.wish.clear();
    this._send({ t: 'stop' });
  }

  // ---- what the server says ---------------------------------------------------------------------
  heard(m) {
    const { g } = this;
    if (m.ask) {
      this.asks.set(m.ask, g.time + m.s);
      if (note(`${SIGN} ${this._name(m.ask)} wants to trade`, { ms: m.s * 1000, action: { label: 'Yes', onClick: () => this.answer(m.ask, true) }, no: () => this.answer(m.ask, false) })) g.audio.play('join');
    } else if (m.no) {
      this.asked.delete(m.no);
      note(`${SIGN} ${this._name(m.no)} ${m.late ? "didn't answer" : "can't trade now"}`, { ms: 2600 });
    } else if (m.closed) this._over(m);
    else if (m.with) this._news(m);
  }

  _news(m) {
    const d = this.deal;
    this.asked.delete(m.with);
    this.asks.delete(m.with);
    if (d?.with === m.with && m.rev > d.rev && ['give', 'get'].some((side) => Object.keys({ ...d[side], ...m[side] }).some((id) => (m[side][id] ?? 0) !== (d[side][id] ?? 0) && this.has(side, id) !== (m[side][id] ?? 0)))) this.lookUntil = this.g.time + LOOK;
    this.deal = { ...m, name: this._name(m.with) };
    if (d) return;
    this.wish.clear();
    this.lookUntil = 0;
    this.open();
    this.g.audio.play('info');
  }

  _over(m) {
    const name = this._name(m.with), was = this.deal;
    this.deal = null;
    this.wish.clear();
    if (m.closed === 'done') {
      note(Object.keys(m.got).length ? `${SIGN} ${name} gave you ${goodsText(m.got)}` : `${SIGN} You gave ${name} ${goodsText(m.gave)}`, { kind: 'good', ms: 4200 });
      this.done();
    } else if (!m.mine && was) note(`${SIGN} ${{ stopped: `${name} stopped the trade`, too_far: 'Too far apart: the trade is over', busy: `${name} has to go`, gone: 'The trade is over' }[m.closed]}`, { ms: 2800 });
  }

  /** Once ever, while nothing is going on and somebody stands next to you: there is such a thing. */
  _tip() {
    const { g } = this;
    if (g.time < this.tipAt || !this.on) return;
    this.tipAt = g.time + 1;
    if (localStorage.getItem(TIP)) { this.tipAt = Infinity; return; }
    this.near = g.time > 12 && !g.ended && g.alive && g.wave?.ph === 0 && this.mates().some((m) => m.near) ? (this.near ?? 0) + 1 : 0;
    if (this.near < 4 || g.inventory.open || g.buildMenu.open) return;
    localStorage.setItem(TIP, '1');
    note(`${SIGN} Trade with whoever stands next to you: ${g.input.touchMode ? 'Bag → Trade' : 'press X'}`, { ms: 7000 });
  }

  update() {
    const now = this.g.time;
    for (const l of [this.asked, this.asks]) for (const [id, until] of l) if (now >= until) l.delete(id);
    this.flush();
    this._tip();
  }
}
