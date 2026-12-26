import { GOODS, GOODS_IDS, WEAPONS } from '@zd/shared';
import { el } from './dom.js';
import { icon } from './icons.js';
import { starRow } from './stars.js';
import { nameTag } from './pictures.js';

const HOLD = 380, EVERY = 95; // ms: from when on holding a thing goes on by itself, and how often then
const goodIcon = (g) => (g.kind === 'ammo' ? `ammo_${g.key}` : g.key);
const SIDES = ['give', 'get'];

/** Why it can't be done like this (see _problem in backend/src/game/Trades.js). */
const WRONG = {
  empty: () => 'Tap things to put them in.',
  bag: (me, name) => (me ? 'Your bag is too small for that.' : `${name}'s bag is too small for that.`),
  ammo: (me, name) => `${me ? "You can't" : `${name} can't`} carry that much ammo.`,
  gear: (me, name) => `${me ? "You can't" : `${name} can't`} carry more of those.`,
  owned: (me, name) => `${me ? 'You already have' : `${name} already has`} that weapon.`,
};

/**
 * The trade page of the bag. First your teammates: whoever stands next to you can be asked. Then the deal: at the top what each
 * of you gives, below what each of you has; a tap moves some of it, holding it moves more. It is built once and then only
 * changes where something has changed, so a finger can stay on it.
 */
export class TradeView {
  constructor(trading) {
    this.t = trading;
    this.node = el('div', { class: 'trade' });
    this.rows = new Map(); // player id -> their row
    this.tiles = {}; // 'box give' ... -> Map(good -> tile)
    this.mode = '';
    this.held = null;
  }

  /** What the window is called: {icon, text}. (There is no room for more than the name on a small phone.) */
  get title() { const d = this.t.deal; return d ? { icon: 'trade', text: [el('span', { class: 'with', text: 'Trade with' }), el('span', { class: 'who', text: d.name })] } : { icon: 'bag', text: ['Inventory'] }; }

  /** Once per frame, while it is on screen. */
  update() {
    const mode = this.t.deal ? 'deal' : 'list';
    if (mode !== this.mode) { this.mode = mode; this.let(); this[mode === 'deal' ? '_buildDeal' : '_buildList'](); }
    if (mode === 'deal') this._deal(); else this._list();
  }

  // ---- your teammates -----------------------------------------------------------------------------
  _buildList() {
    this.rows.clear();
    this.list = el('div', { class: 'trade-mates' });
    this.none = el('p', { class: 'hint', text: 'Nobody to trade with right now.' });
    this.node.replaceChildren(el('p', { class: 'hint first', text: 'Stand next to a teammate, ask, and swap what you carry. Nothing moves until you both say yes.' }), this.list, this.none);
  }

  _list() {
    const mates = this.t.mates(), here = new Set(mates.map((m) => m.p.id));
    for (const [id, r] of this.rows) if (!here.has(id)) { r.node.remove(); this.rows.delete(id); }
    for (const { p, near, wait } of mates) {
      let r = this.rows.get(p.id);
      if (!r) {
        const btn = el('button', { class: 'btn small accent', 'data-ask': p.id, onClick: () => this.t.ask(p.id) });
        r = { btn, node: el('div', { class: 'trade-mate' }, el('span', { class: 'dot', style: `background:${p.color}` }), el('b', {}, nameTag(p.name, p.nm)), p.bot ? icon('bot') : null, btn), said: '' };
        this.rows.set(p.id, r);
        this.list.append(r.node);
      }
      const text = this.t.asks.has(p.id) ? 'Yes, trade' : wait ? `Asked · ${wait}` : near ? 'Ask' : 'Go closer';
      if (text === r.said) continue;
      r.said = text;
      r.btn.textContent = text;
      r.btn.disabled = !!wait || !(near || this.t.asks.has(p.id));
    }
    this.none.hidden = mates.length > 0;
  }

  // ---- the deal -----------------------------------------------------------------------------------
  _buildDeal() {
    const box = {}, has = {};
    for (const s of SIDES) { box[s] = el('div', { class: 'trade-tiles' }); has[s] = el('div', { class: 'trade-tiles' }); }
    this.box = box;
    this.has = has;
    this.tiles = Object.fromEntries(SIDES.flatMap((s) => [[`box ${s}`, new Map()], [`has ${s}`, new Map()]]));
    this.ticks = Object.fromEntries(SIDES.map((s) => [s, el('span', { class: 'tick' }, icon('check'))]));
    this.empty = Object.fromEntries(SIDES.map((s) => [s, el('small', { class: 'trade-empty', text: s === 'give' ? 'Tap your things below' : 'Tap what you want' })]));
    this.sides = Object.fromEntries(SIDES.map((s) => [s, el('div', { class: 'trade-box', 'data-side': s }, el('h4', {}, s === 'give' ? 'You give' : 'You get', this.ticks[s]), this.empty[s], box[s])]));
    this.word = el('p', { class: 'trade-word', 'aria-live': 'polite' });
    this.yes = el('button', { class: 'btn primary', id: 'btn-trade-yes', onClick: () => this.t.agree() });
    this.node.replaceChildren(el('div', { class: 'trade-deal' },
      el('div', { class: 'trade-two' }, SIDES.map((s) => this.sides[s])),
      el('div', { class: 'trade-two trade-stock' }, SIDES.map((s) => el('div', { 'data-side': s }, el('h4', { text: s === 'give' ? 'Your things' : 'Their things' }), has[s]))),
      el('div', { class: 'trade-foot' }, this.word, this.yes)));
    this._said = '';
  }

  _deal() {
    const t = this.t, d = t.deal;
    for (const s of SIDES) {
      const stock = t.stock(s);
      let n = 0;
      for (const id of GOODS_IDS) {
        const has = stock[id] ?? 0, put = Math.min(t.has(s, id), has);
        this._tile(`box ${s}`, this.box[s], id, put, put > 0, !t.wish.has(`${s} ${id}`));
        this._tile(`has ${s}`, this.has[s], id, has - put, has > 0, true);
        if (put) n++;
      }
      this.empty[s].hidden = n > 0;
      const ok = d.yes[s === 'give' ? 0 : 1];
      this.sides[s].classList.toggle('ok', ok);
    }
    const [mine, theirs] = d.yes, bad = d.bad;
    const [cls, text] = bad ? [bad.what === 'empty' ? '' : 'bad', WRONG[bad.what](bad.who === 'you', d.name)]
      : d.mood === 'more' ? ['bad', `${d.name} wants more for that.`]
        : mine ? ['', `Waiting for ${d.name}…`] : theirs ? ['good', `${d.name} says yes!`] : ['', 'Nothing moves until you both say yes.'];
    const said = `${cls}|${text}|${mine}`;
    if (said !== this._said) {
      this._said = said;
      this.word.className = `trade-word ${cls}`;
      this.word.textContent = text;
      this.yes.className = `btn ${mine ? '' : 'primary'}`;
      this.yes.replaceChildren(mine ? 'Take back' : 'Trade!');
    }
    const off = !mine && !t.ready;
    if (this.yes.disabled !== off) this.yes.disabled = off;
  }

  /** One thing in one of the four lists: made when it is needed, gone when it is not, and only changed when its number does. */
  _tile(list, host, id, n, there, shows) {
    const l = this.tiles[list], [where, side] = list.split(' ');
    let x = l.get(id);
    if (!there) { if (x) { x.node.remove(); l.delete(id); if (this.held?.node === x.node) this.let(); } return; }
    if (!x) {
      const g = GOODS[id], add = where === 'has', label = g.kind === 'weapon' ? WEAPONS[g.key].name : g.name;
      x = { n: null, num: el('b') };
      x.node = el('button', { class: 'trade-tile', 'data-good': id, title: label, 'aria-label': `${add ? 'Put in' : 'Take out'}: ${label}` }, icon(goodIcon(g)), x.num);
      this._hold(x.node, side, id, add ? 1 : -1);
      const next = GOODS_IDS.slice(GOODS_IDS.indexOf(id) + 1).map((k) => l.get(k)).find(Boolean); // they stay in their order
      host.insertBefore(x.node, next?.node ?? null);
      l.set(id, x);
    }
    const stars = GOODS[id].kind === 'weapon' ? this.t.stars(side)[GOODS[id].key] ?? 0 : 0; // (they go along with a gun)
    if (stars !== (x.stars ?? 0)) { x.stars = stars; x.row?.remove(); x.row = stars ? starRow(stars) : null; if (x.row) x.node.append(x.row); }
    if (x.n === n) return;
    if (where === 'box' && x.n !== null && shows) { x.node.classList.remove('changed'); void x.node.offsetWidth; x.node.classList.add('changed'); } // not by you: look!
    x.n = n;
    x.num.textContent = GOODS[id].kind === 'weapon' ? '' : String(n);
    x.node.classList.toggle('used', n === 0);
  }

  /** A tap moves one step; holding it goes on, faster and faster. */
  _hold(node, side, id, dir) {
    let by = false; // (then the click at the end of it doesn't count)
    node.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      by = false;
      this.let();
      let n = 0;
      const more = () => { by = true; if (this.t.step(side, id, dir, n < 8 ? 1 : n < 20 ? 2 : 5)) { n++; held.timer = setTimeout(more, EVERY); } else this.let(); };
      const held = { node, timer: setTimeout(more, HOLD) };
      this.held = held;
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(ev, () => this.let());
    node.addEventListener('contextmenu', (e) => e.preventDefault());
    node.addEventListener('click', () => { if (by) by = false; else this.t.step(side, id, dir); });
  }

  /** The finger is gone (or what it was on). */
  let() { clearTimeout(this.held?.timer); this.held = null; }
}
