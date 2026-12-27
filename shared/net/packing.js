/**
 * A match on the wire. Twenty times a second the server tells every player what is around them, and written out in full
 * most of that is the same again and again. So the server keeps a Packer for every player, which only writes down what is
 * different from the update before, and the game keeps an Unpacker, which puts the whole update together again: exactly the
 * one that went in, number for number.
 *
 * What is told about a zombie, and what happened, is the same for everybody in the match. That is worked out once in every step (Crowd),
 * however many are told about it.
 *
 * An update is one piece of text (and, now and then, some plain data next to it):
 *   [a new start] [what is in it] [which step] [the last command the server knows]
 *   the players, zombies, shots and survivors, one after the other: one letter each if they just went on the way they were going
 *   the last zombies of a wave, if they are being shown
 *   what happened since the update before
 * The connection keeps everything in order and loses nothing. Should the two sides ever disagree all the same, the Unpacker
 * notices (`lost`), and the game asks for a new start.
 */
export const PACKING = 1; // the way of packing a page knows: it says so when it connects (a page without it gets everything written out)

// ---- letters and numbers ---------------------------------------------------------------------------------------------
const ABC = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).filter((c) => c !== '"' && c !== '\\'); // 93 letters that JSON leaves as they are
const CODE = new Int16Array(128).fill(-1);
ABC.forEach((c, i) => { CODE[c.charCodeAt(0)] = i; });
const N = ABC.length, N2 = N * N;
// How long a number gets: one letter below ONE, two for the next TWO, three for the next THREE, and then as long as it takes.
const L2 = 59, L3 = 85, LONG = 92, ONE = L2, TWO = (L3 - L2) * N, THREE = (LONG - L3) * N2;

/** A whole number from 0 up. */
function whole(u) {
  if (u < ONE) return ABC[u];
  if ((u -= ONE) < TWO) return ABC[L2 + ((u / N) | 0)] + ABC[u % N];
  if ((u -= TWO) < THREE) return ABC[L3 + ((u / N2) | 0)] + ABC[((u / N) | 0) % N] + ABC[u % N];
  u -= THREE;
  let s = '';
  do { s = ABC[u % N] + s; u = Math.floor(u / N); } while (u);
  return ABC[LONG] + ABC[s.length] + s;
}
/** Any whole number: up to ±29 it takes one letter, up to ±1238 two, up to ±31500 three. */
const num = (v) => whole(v < 0 ? -2 * v - 1 : 2 * v);

const BIGGEST = 2 ** 50; // up to here every number is exact, whatever is done with it

class Reader {
  constructor(text) { this.s = text; this.i = 0; }
  letter() {
    const c = CODE[this.s.charCodeAt(this.i++)] ?? -1;
    if (c < 0) throw new Error('not a packed update'); // (or it ended too early)
    return c;
  }
  whole() {
    const c = this.letter();
    if (c < L2) return c;
    if (c < L3) return ONE + (c - L2) * N + this.letter();
    if (c < LONG) return ONE + TWO + (c - L3) * N2 + this.letter() * N + this.letter();
    let u = 0;
    for (let n = this.letter(); n > 0; n--) u = u * N + this.letter();
    return u + ONE + TWO + THREE;
  }
  num() { const u = this.whole(); return u % 2 ? -(u + 1) / 2 : u / 2; }
  text() { const n = this.whole(), t = this.s.slice(this.i, this.i + n); this.i += n; if (t.length !== n) throw new Error('cut off'); return t; }
}

// ---- plain data: only what changed -------------------------------------------------------------------------------------
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** The same once it has been sent? (Sending drops `undefined`.) */
function same(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false; return true; }
  for (const k in b) if (b[k] !== undefined && !same(a[k], b[k])) return false;
  for (const k in a) if (a[k] !== undefined && b[k] === undefined) return false;
  return true;
}
const sameKeys = (a, b) => { const x = Object.keys(a), y = Object.keys(b).filter((k) => b[k] !== undefined); return x.length === y.length && x.every((k, i) => k === y[i]); };

/**
 * What is different in the object `now` from `was`, null if nothing. A list `-` names what is gone. An object inside an
 * object is taken apart in the same way as long as it has the same keys, and is sent anew, as [object], when it hasn't.
 */
export function changes(was, now) {
  let out = null, gone = null;
  for (const k in now) {
    const a = was[k], b = now[k];
    if (b === undefined || same(a, b)) continue;
    (out ??= {})[k] = !isObject(a) ? b : isObject(b) && sameKeys(a, b) ? changes(a, b) : [b];
  }
  for (const k in was) if (now[k] === undefined) (gone ??= []).push(k);
  if (gone) (out ??= {})['-'] = gone;
  return out;
}
/** The other way round: `was` with the `changes` made. Leaves `was` as it is. */
export function changed(was, by) {
  const out = { ...was };
  for (const k in by) {
    if (k === '-') continue;
    out[k] = !isObject(was[k]) ? by[k] : Array.isArray(by[k]) ? by[k][0] : changed(was[k], by[k]);
  }
  if (by['-']) for (const k of by['-']) delete out[k];
  return out;
}
const sent = (v) => JSON.parse(JSON.stringify(v)); // the way it arrives
/** A copy of its own, all the way down. */
function copy(v) {
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) return v.map(copy);
  const out = {};
  for (const k in v) out[k] = copy(v[k]);
  return out;
}

// ---- rows: players, zombies, shots, survivors ----------------------------------------------------------------------------
/**
 * Every row is [id, numbers…]. `fine`: a number is a whole one after this many times; x, y: where they are (expected to go on
 * as they went); a, b: the two columns that change most; rest: the others. `named`: the ids are texts. `own`: with so many columns, a row
 * is only for one player (their own shots are marked).
 */
const TABLES = [
  { key: 'p', named: true, own: 0, fine: [0, 10, 10, 100, 1, 1, 1, 1], x: 1, y: 2, a: 3, b: 4, rest: [5, 6, 7] },
  { key: 'z', named: false, own: 0, fine: [0, 1, 10, 10, 1, 1, 100, 1], x: 2, y: 3, a: 6, b: 4, rest: [1, 5, 7] },
  { key: 'pr', named: false, own: 6, fine: [0, 1, 10, 10, 10, 1, 1], x: 2, y: 3, a: 6, b: 4, rest: [1, 5] },
  { key: 'h', named: false, own: 0, fine: [0, 10, 10, 100, 1, 1, 1], x: 1, y: 2, a: 3, b: 4, rest: [5, 6] },
];
const KNOWN = new Set(['t', 'a', ...TABLES.map((T) => T.key)]); // (everything else in an update goes as plain data)
// The letter of a row we know: 10 times what else changed (1: a, 2: b, 4: more) plus how far off the expected place it is: 0 to 8 for
// up to one step in x and y, 9 if it is further. Then come:
const GONE = 80, NEW = 81;
const LENGTH = 16; // in the list of what else changed: the row has got longer or shorter
// What is in an update: new rows at the end of the four tables (1, 2, 4, 8), and:
const HAPPENED = 16, COMMAND = 32, START = 64;

/** The numbers of a row as whole ones, in a list that always has the same length. Throws if one of them can't be told exactly. */
function wholes(T, r) {
  const q = [0, 0, 0, 0, 0, 0, 0, 0], n = r.length;
  if (n > T.fine.length || n <= T.y) throw new Error(`${T.key} has ${n} columns`);
  for (let i = 1; i < n; i++) {
    const v = r[i], f = T.fine[i], w = Math.round(v * f);
    if (w / f !== v || !(Math.abs(w) < BIGGEST)) throw new Error(`${T.key}[${i}] is ${v}`);
    q[i] = w;
  }
  return q;
}

/** In short what is different about `st` now that its numbers are `q`, and it remembers them. */
function change(T, st, q, n) {
  const was = st.q, vx = q[T.x] - was[T.x], vy = q[T.y] - was[T.y], ex = vx - st.vx, ey = vy - st.vy;
  const near = ex >= -1 && ex <= 1 && ey >= -1 && ey <= 1;
  let what = near ? (ex + 1) * 3 + ey + 1 : 9, s = near ? '' : num(ex) + num(ey), more = 0, m = '';
  if (q[T.a] !== was[T.a]) { what += 10; s += num(q[T.a] - was[T.a]); }
  if (q[T.b] !== was[T.b]) { what += 20; s += num(q[T.b] - was[T.b]); }
  if (n !== st.n) { more = LENGTH; m = whole(n); }
  for (let k = 0; k < T.rest.length; k++) { const i = T.rest[k]; if (q[i] !== was[i]) { more |= 1 << k; m += num(q[i] - was[i]); } }
  if (more) { what += 40; s += whole(more) + m; }
  st.q = q; st.n = n; st.vx = vx; st.vy = vy;
  return ABC[what] + s;
}

// ---- what happened ---------------------------------------------------------------------------------------------------------
const MOST = 400; // so many texts and kinds of events are learned by heart, not more
/**
 * Events are written out the first time. Both sides learn from that what one of this kind looks like (which keys, in which order,
 * what is in them) and the texts in it; from then on a number stands for the kind, one for every text, and places are told from the last one.
 */
class Phrases {
  constructor() { this.kinds = new Map(); this.list = []; this.words = new Map(); this.texts = []; this.x = 0; this.y = 0; }

  /** Which kind of event it is, as a text; null: with something in it that can't be shortened. */
  static kindOf(e) {
    if (typeof e.k !== 'string' || (e.f !== undefined && typeof e.f !== 'string')) return null;
    let s = `${e.k}|${e.f}`;
    for (const k in e) {
      if (k === 'k' || k === 'f') continue;
      const v = e[k], t = typeof v;
      if (v === undefined) continue;
      if (t === 'number' && Number.isFinite(v)) s += `|n${k}`; else if (t === 'string') s += `|s${k}`; else if (t === 'boolean') s += `|b${k}`; else return null;
    }
    return s;
  }

  /** How many times finer than whole numbers `v` is written (1, 10, 100, 1000), 0: finer than that. */
  static fineness(v) { for (let f = 1; f <= 1000; f *= 10) if (Math.round(v * f) / f === v) return f; return 0; }

  /** Both sides call this for every event that was written out. */
  learn(e, name = Phrases.kindOf(e)) {
    if (name === null) return;
    let kind = this.kinds.get(name);
    if (!kind) {
      if (this.list.length >= MOST) return;
      kind = { i: this.list.length, k: e.k, f: e.f, fields: [] };
      for (const k in e) if (k !== 'k' && k !== 'f' && e[k] !== undefined) kind.fields.push({ k, t: (typeof e[k])[0], fine: 1 }); // t: n, s or b
      this.kinds.set(name, kind);
      this.list.push(kind);
    }
    for (const w of kind.fields) {
      if (w.t === 'n') w.fine = Math.max(w.fine, Phrases.fineness(e[w.k]));
      else if (w.t === 's' && !this.words.has(e[w.k]) && this.texts.length < MOST) { this.words.set(e[w.k], this.texts.length); this.texts.push(e[w.k]); }
    }
  }

  /** All of them, one after the other: {text, long: those that have to be written out (null: none)}. */
  tell(events) {
    let text = whole(events.length), long = null;
    for (const e of events) {
      const name = Phrases.kindOf(e), s = this.write(e, name);
      if (s !== null) { text += s; continue; }
      text += ABC[0];
      (long ??= []).push(e);
      this.learn(e, name);
    }
    return { text, long };
  }

  /** The event in short, null if it has to be written out. */
  write(e, name) {
    const kind = name === null ? null : this.kinds.get(name);
    if (!kind) return null;
    let s = whole(kind.i + 1), x = this.x, y = this.y;
    for (const w of kind.fields) {
      const v = e[w.k];
      if (w.t === 'n') {
        let q = Math.round(v * w.fine);
        if (q / w.fine !== v || !(Math.abs(q) < BIGGEST)) return null;
        if (w.fine === 1) { if (w.k === 'x') { q -= x; x += q; } else if (w.k === 'y') { q -= y; y += q; } }
        s += num(q);
      } else if (w.t === 's') { const i = this.words.get(v); if (i === undefined) return null; s += whole(i); } else s += v ? ABC[1] : ABC[0];
    }
    this.x = x; this.y = y;
    return s;
  }

  read(r, i) {
    const kind = this.list[i - 1];
    if (!kind) throw new Error('unknown event');
    const e = { k: kind.k };
    if (kind.f !== undefined) e.f = kind.f;
    for (const w of kind.fields) {
      if (w.t === 'n') {
        let q = r.num();
        if (w.fine === 1) { if (w.k === 'x') q = this.x += q; else if (w.k === 'y') q = this.y += q; }
        e[w.k] = q / w.fine;
      } else if (w.t === 's') { const t = this.texts[r.whole()]; if (t === undefined) throw new Error('unknown text'); e[w.k] = t; } else e[w.k] = r.letter() === 1;
    }
    return e;
  }
}

/** The last zombies of a wave are shown as a list of places, [[x, y], …], which move all the time. */
const places = (rest) => { const s = rest.w?.s; return Array.isArray(s) && s.length > 0 && s.every((q) => q.length === 2 && Number.isInteger(q[0]) && Number.isInteger(q[1])) ? s : null; };

// ---- the server's side -------------------------------------------------------------------------------------------------------
/** What the Packers of one match share. In every round everybody is told once, and the first who needs something works it out for all. */
export class Crowd {
  constructor() { this.t = -1; this.round = 0; this.now = TABLES.map(() => new Map()); this.before = TABLES.map(() => new Map()); this.first = null; }

  /** The next round, for step `t` of the match. Whatever nobody was told about in the round before is forgotten. */
  next(t) {
    const next = this.before;
    this.before = this.now; this.now = next;
    for (const m of next) if (m.size) m.clear();
    if (t !== this.t + 1) for (const m of this.before) m.clear();
    this.t = t;
    this.round++;
  }

  /**
   * What is known about the thing in a row: {id, n: length of the row, q: its numbers, vx, vy: how it moved, code: in short what is
   * different from the round before}. It stays the same object for as long as somebody is told about the thing in every round.
   */
  about(ti, r) {
    const now = this.now[ti], id = r[0];
    let st = now.get(id);
    if (st) { if (st.row !== r && !same(st.row, r)) throw new Error(`two rows for one ${TABLES[ti].key}`); return st; }
    const T = TABLES[ti], q = wholes(T, r);
    st = this.before[ti].get(id);
    if (st) st.code = change(T, st, q, r.length);
    else {
      if (T.named ? typeof id !== 'string' : !Number.isInteger(id) || !(Math.abs(id) < BIGGEST)) throw new Error(`${T.key} is called ${id}`);
      st = { id, n: r.length, q, vx: 0, vy: 0, code: '', row: r };
    }
    st.row = r;
    now.set(id, st);
    return st;
  }

  /** Whoever starts in the same round is told what happens in the same words from then on. */
  words() {
    if (this.first?.since !== this.round) this.first = { since: this.round, phrases: new Phrases(), round: 0, events: null, told: null };
    return this.first;
  }
}

export class Packer {
  /** `me`: whose updates these are, in the match of this `crowd`. */
  constructor(me, crowd = new Crowd()) { this.me = me; this.crowd = crowd; this.mine = new Crowd(); this.round = -1; this.trouble = null; this.own = null; this.start(); }

  /** The next update starts anew: it holds everything. (The player's own state goes on.) */
  start() {
    this.fresh = true;
    this.t = 0;
    this.seq = 0;
    this.rest = {};
    this.said = '{}'; // the same, as a text
    this.at = 0; // how many places of the last zombies are in it
    this.lists = TABLES.map(() => []); // whom they know about
    this.ids = TABLES.map(() => 0);
    this.nx = this.ny = 0;
    this.tails = 0; // how many new ones came at the end of the table before
    this.words = null;
  }

  /**
   * One update: `snap` as it would be written out in full, `events`: what happened since the one before. Gives what to send:
   * [text] or [text, data]; null if something in it can't be packed (then it has to be sent written out, and the next one is a new
   * start). `trouble` says why; a match never stands still because of the packing.
   */
  update(snap, events = null) {
    const { crowd } = this;
    if (snap.t !== crowd.t || this.round === crowd.round) crowd.next(snap.t); // (the first one in this round. The last step of a match is told twice)
    if (!this.fresh && (snap.t !== this.t + 1 || crowd.round !== this.round + 1)) this.start(); // (something was left out)
    this.round = crowd.round;
    try { return this._update(snap, events); } catch (e) {
      this.trouble = e;
      this.start();
      return null;
    }
  }

  _update(snap, events) {
    const fresh = this.fresh, t = snap.t;
    let has = 0, rows = '', data = null;
    this.mine.next(t);
    if (fresh) { this.words = this.crowd.words(); data = { i: this.me }; }
    for (let i = 0; i < TABLES.length; i++) {
      const list = snap[TABLES[i].key];
      if (!list?.length && !this.lists[i].length) continue;
      rows += this._table(i, list ?? []);
      if (this.tails) has |= 1 << i;
    }
    // the wave, what the mode shows, and so on
    const rest = {};
    for (const k in snap) if (!KNOWN.has(k)) rest[k] = snap[k];
    const said = JSON.stringify(rest);
    let moved = '';
    if (said !== this.said) {
      const was = places(this.rest), now = places(rest);
      let by;
      if (was && now && was.length === now.length) { // (those go into the text)
        by = changes({ ...this.rest, w: { ...this.rest.w, s: 0 } }, { ...rest, w: { ...rest.w, s: 0 } });
        moved = now.map(([x, y], i) => num(x - was[i][0]) + num(y - was[i][1])).join('');
      } else by = changes(this.rest, rest);
      if (by) { (data ??= {}).r = by; if (moved) data.s = 1; }
      this.rest = JSON.parse(said);
      this.said = said;
      this.at = now ? now.length : 0;
    } else if (this.at) moved = ABC[0].repeat(2 * this.at); // (they all stand still)
    // what happened
    let told = '';
    if (events?.length) {
      const w = this.words;
      if (w.round !== this.round) { w.told = w.phrases.tell(events); w.events = events; w.round = this.round; } else if (w.events !== events) throw new Error('not the same has happened to everybody');
      has |= HAPPENED;
      told = w.told.text;
      if (w.told.long) (data ??= {}).e = w.told.long;
    }
    const seq = snap.a[this.me] ?? -1, off = seq - this.seq - 1;
    if (off) has |= COMMAND;
    this.seq = seq;
    this.t = t;
    this.fresh = false;
    const text = (fresh ? ABC[START] + ABC[has] + whole(t) : ABC[has] + ABC[t % N]) + (off ? num(off) : '') + rows + moved + told;
    return data ? [text, data] : [text];
  }

  /** The rows of one table against those of the update before. They keep their order; new ones mostly come at the end. */
  _table(ti, rows) {
    const old = this.lists[ti], now = [], { own } = TABLES[ti];
    let i = 0, s = '', tail = '', tails = 0;
    for (const r of rows) {
      const st = (r.length === own ? this.mine : this.crowd).about(ti, r);
      let j = i;
      while (j < old.length && old[j] !== st) j++;
      if (j < old.length) {
        for (; i < j; i++) s += ABC[GONE];
        s += st.code;
        i++;
      } else {
        const w = this._new(ti, st);
        if (i < old.length) s += ABC[NEW] + w; else { tail += w; tails++; }
      }
      now.push(st);
    }
    for (; i < old.length; i++) s += ABC[GONE];
    this.lists[ti] = now;
    this.tails = tails;
    return tails ? s + whole(tails) + tail : s;
  }

  /** Somebody they haven't known until now: all there is to say, and how it moves. */
  _new(ti, st) {
    const T = TABLES[ti], q = st.q;
    let s = whole(st.n) + num(st.vx) + num(st.vy);
    if (T.named) s += whole(st.id.length) + st.id; else { s += num(st.id - this.ids[ti]); this.ids[ti] = st.id; }
    for (let i = 1; i < st.n; i++) {
      if (i === T.x) { s += num(q[i] - this.nx); this.nx = q[i]; } else if (i === T.y) { s += num(q[i] - this.ny); this.ny = q[i]; } else s += num(q[i]);
    }
    return s;
  }

  /** The player's own state: what to send of it, null if nothing in it has changed. The first time, all of it: [state]. */
  you(state) {
    if (!this.own) { this.own = sent(state); return [state]; }
    const by = changes(this.own, state);
    if (by) this.own = changed(this.own, sent(by));
    return by;
  }
}

/**
 * A few made-up rounds with everything in them that a match can bring. The engine translates code that is used a lot, and does so
 * again whenever something of another kind turns up: the first zombie, the first shot, … A small server is busy with that for
 * longer than with the packing itself. After this practice, a few thousandths of a second long, it knows all kinds from the start.
 * Gives the number of updates that could be packed.
 */
export function practice() {
  const crowd = new Crowd(), all = ['a', 'b'].map((id) => new Packer(id, crowd));
  let done = 0;
  for (let t = 1; t <= 6; t++) {
    const odd = t % 2, x = Math.round(t * 33) / 10, far = Math.round(t * 700) / 10, w = { n: 1, ph: odd, t: 60 - t, left: 3, total: 9, c: [3, 0, t], boss: false, horde: !!odd, s: t < 3 ? null : [[t, 50], [70 + t, 80]] };
    const p = [['a', x, 2, 0.5, 100, 3, 1], t > 3 ? ['b', t, 5, odd, 100 - t, odd, 1, 2] : ['b', t, 5, odd, 100 - t, odd, 1]];
    const zombies = [[1, 0, x, x, 100, 1, 0.25, 0], [2, 3, t, t, 50 - t, odd, 1, 2], [3, 1, far, 9.5, 100, 1, -1.5, 0], [4, 1, 5.5, 5, 7, 0, 0, 0]].filter(([id]) => (id !== 3 || t !== 3) && (id !== 4 || t > 4));
    const shots = t === 5 ? [] : [[7, 1, t, t, 1], [8, 2, far, x, 0.3, 0, 1 + t], [8 + t, 1, x, far, 0.1]];
    const events = odd ? [
      { k: 'fx', f: 'shot', x: 10 * t, y: 50, a: 0.125 * t, w: 'pistol', p: 'a' }, { k: 'fx', f: 'shot', x: 40, y: 50, a: 1, w: 'smg', p: 'b' },
      { k: 'fx', f: 'hit', x: 10, y: 50 + t, c: true }, { k: 'built', b: { id: t } }, { k: 'timer', t: 0.5 },
    ] : null;
    for (const packer of all) {
      const mine = packer.me === 'a', snap = { t, p, a: { a: t, b: t }, z: zombies.map((r) => [...r]), pr: shots.map((r) => (mine && r.length < 6 ? [...r, 1] : [...r])) };
      if (t !== 4) snap.h = [[1, x, 4, 0.5, 100, 0, odd], [2, t, 4, 1, 90, 1, 0]];
      snap.w = w;
      if (t > 2) { snap.m = { score: [1, t] }; snap.rv = [['a', t]]; snap.gi = t; }
      if (packer.update(snap, events)) done++;
      packer.you({ hp: 100 - t, mags: { pistol: t, smg: 3 }, veh: odd ? null : { id: 'car' } });
    }
  }
  return done;
}

// ---- the game's side -----------------------------------------------------------------------------------------------------------
export class Unpacker {
  constructor() { this.lost = true; this.own = null; this._start(null); }

  _start(me) {
    this.me = me;
    this.t = 0;
    this.seq = 0;
    this.rest = {};
    this.lists = TABLES.map(() => []);
    this.ids = TABLES.map(() => 0);
    this.nx = this.ny = 0;
    this.phrases = new Phrases();
  }

  /** One update as it came: {snap, events}. null: we have lost the thread (`lost`), and need a new start. */
  update(text, data) {
    try { return this._update(new Reader(text), data ?? {}); } catch { this.lost = true; return null; }
  }

  _update(r, data) {
    let has = r.letter();
    const fresh = has === START;
    if (fresh) { this._start(data.i); has = r.letter(); this.t = r.whole(); this.lost = false; } else {
      if (this.lost) return null;
      if (r.letter() !== (this.t + 1) % N) throw new Error('an update is missing');
      this.t++;
    }
    this.seq += 1 + (has & COMMAND ? r.num() : 0);
    const snap = { t: this.t, p: null, a: { [this.me]: this.seq }, z: null, pr: null };
    for (let i = 0; i < TABLES.length; i++) snap[TABLES[i].key] = this._table(i, r, has & (1 << i));
    if (!snap.h.length) delete snap.h;
    const was = places(this.rest);
    if (data.r) this.rest = changed(this.rest, data.r);
    if (was && (!data.r || data.s)) this.rest = { ...this.rest, w: { ...this.rest.w, s: was.map(([x, y]) => [x + r.num(), y + r.num()]) } };
    for (const k in this.rest) snap[k] = copy(this.rest[k]);
    let events = null;
    if (has & HAPPENED) {
      events = [];
      let k = 0;
      for (let n = r.whole(); n > 0; n--) {
        const i = r.whole();
        if (i) { events.push(this.phrases.read(r, i)); continue; }
        const e = data.e[k++];
        events.push(e);
        this.phrases.learn(e);
      }
    }
    if (r.i !== r.s.length) throw new Error('more than there should be');
    return { snap, events };
  }

  _table(ti, r, tail) {
    const T = TABLES[ti], old = this.lists[ti], now = [], rows = [];
    const put = (st) => { now.push(st); const row = [st.id]; for (let i = 1; i < st.n; i++) row.push(st.q[i] / T.fine[i]); rows.push(row); };
    for (let i = 0; i < old.length;) {
      const what = r.letter();
      if (what === NEW) { put(this._new(ti, r)); continue; }
      const st = old[i++];
      if (what === GONE) continue;
      if (what > GONE) throw new Error('not a row');
      this._known(T, st, what, r);
      put(st);
    }
    if (tail) for (let n = r.whole(); n > 0; n--) put(this._new(ti, r));
    this.lists[ti] = now;
    return rows;
  }

  _new(ti, r) {
    const T = TABLES[ti], n = r.whole(), vx = r.num(), vy = r.num(), q = [0, 0, 0, 0, 0, 0, 0, 0];
    if (n > T.fine.length) throw new Error('too many columns');
    const id = T.named ? r.text() : (this.ids[ti] += r.num());
    for (let i = 1; i < n; i++) q[i] = i === T.x ? (this.nx += r.num()) : i === T.y ? (this.ny += r.num()) : r.num();
    return { id, n, q, vx, vy };
  }

  _known(T, st, what, r) {
    const q = st.q, off = what % 10, also = (what - off) / 10;
    const ex = off === 9 ? r.num() : ((off / 3) | 0) - 1, ey = off === 9 ? r.num() : (off % 3) - 1;
    q[T.x] += st.vx += ex;
    q[T.y] += st.vy += ey;
    if (also & 1) q[T.a] += r.num();
    if (also & 2) q[T.b] += r.num();
    if (also & 4) {
      const more = r.whole();
      if (more & LENGTH) { st.n = r.whole(); if (st.n > T.fine.length) throw new Error('too many columns'); }
      for (let k = 0; k < T.rest.length; k++) if (more & (1 << k)) q[T.rest[k]] += r.num();
    }
  }

  /** The player's own state, all of it again. null: we have lost the thread. */
  you(by) {
    if (Array.isArray(by)) this.own = by[0];
    else if (this.own) this.own = changed(this.own, by);
    else { this.lost = true; return null; }
    return copy(this.own); // (the game counts down the shots in it on its own)
  }
}
