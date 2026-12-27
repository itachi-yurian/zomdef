import { describe, it, expect } from 'vitest';
import { Packer, Unpacker, Crowd, practice, createRng } from '../index.js';

const wire = (v) => JSON.parse(JSON.stringify(v)); // the way it arrives

/** The server on one side, somebody's page on the other. */
function line(me = 'me', crowd = undefined) {
  const page = new Unpacker();
  let server = new Packer(me, crowd);
  return {
    page,
    anew() { server = new Packer(me, crowd); },
    pack: (snap, events) => { const m = server.update(snap, events); return m && wire(m); },
    you: (state) => { const by = server.you(state); return by && wire(by); },
  };
}
/** What a page has to end up with: everything as it was, only that the last commands of the others are left out. */
const whole = (snap, me = 'me') => wire({ ...snap, a: { [me]: snap.a[me] } });

/** A match in which anything can happen, step by step. */
function anything(seed) {
  const next = createRng(seed).next, int = (a, b) => a + Math.floor(next() * (b - a + 1)), chance = (c) => next() < c, r = (v, f) => Math.round(v * f) / f;
  const pick = (l) => l[int(0, l.length - 1)], T = { p: [], z: [], pr: [], h: [] };
  const make = {
    p: (id) => ({ row: (o) => [`pl${id}`, r(o.x, 10), r(o.y, 10), r(o.a, 100), o.hp, o.flags, o.w, ...(o.stars ? [o.stars] : [])] }),
    z: (id) => ({ row: (o) => [id, o.kind, r(o.x, 10), r(o.y, 10), o.hp, o.flags, r(o.a, 100), o.w] }),
    pr: (id) => ({ row: (o) => [id, o.kind, r(o.x, 10), r(o.y, 10), r(o.a, 10), ...(o.stars === 1 ? [1] : o.stars === 2 ? [0, o.hp] : [])] }),
    h: (id) => ({ row: (o) => [id, r(o.x, 10), r(o.y, 10), r(o.a, 100), o.hp, o.flags, o.w] }),
  };
  let t = 0, id = 0, seq = -1, wave = { n: 1, ph: 0, t: 60, left: 0, total: 9, c: [3, 0, 6], boss: null, s: null }, mode = null, rv = null;
  return () => {
    t++;
    if (chance(0.9)) seq += int(0, 2);
    for (const [k, list] of Object.entries(T)) {
      for (const o of list) {
        o.x += o.vx; o.y += o.vy;
        if (chance(0.1)) { o.vx = next() * 12 - 6; o.vy = next() * 12 - 6; }
        if (chance(0.01)) { o.x = next() * 9000; o.y = next() * 9000; } // (somewhere else at once)
        if (chance(0.3)) o.a = next() * 6.28 - 3.14;
        if (chance(0.1)) o.hp = int(0, 100);
        if (chance(0.05)) o.flags = int(0, 2 ** 17);
        if (chance(0.03)) o.w = int(0, 20);
        if (chance(0.02)) o.stars = int(0, 3);
        if (chance(0.01)) o.kind = int(0, 25);
      }
      while (list.length && chance(0.05)) list.splice(int(0, list.length - 1), 1); // gone
      while (list.length < 40 && chance(0.1)) { // new, mostly at the end
        const o = { ...make[k](++id), x: next() * 9000, y: next() * 9000, vx: next() * 12 - 6, vy: 0, a: 0, hp: 100, flags: 0, w: 1, kind: 2, stars: 0 };
        if (chance(0.8)) list.push(o); else list.splice(int(0, list.length), 0, o);
      }
      if (chance(0.01)) list.reverse(); // (never happens in the game)
      if (chance(0.005)) list.length = 0;
    }
    if (chance(0.05)) wave = { ...wave, t: wave.t - 1, left: int(0, 9), c: wave.c.map(() => int(0, 5)) };
    if (chance(0.05)) wave = { ...wave, s: chance(0.3) ? null : Array.from({ length: int(0, 4) }, () => [int(0, 9000), int(0, 9000)]) }; else if (wave.s) wave = { ...wave, s: wave.s.map(([x, y]) => [x + int(-9, 9), y + int(-9, 9)]) };
    if (chance(0.02)) wave = { ...wave, boss: chance(0.5) ? null : { id: int(1, 9), hp: next() } };
    if (chance(0.02)) { const { hd, ...other } = wave; wave = hd ? other : { ...wave, hd: 1 }; }
    if (chance(0.05)) mode = pick([null, { score: [1, int(0, 9)] }, { score: [2, 2], bomb: { x: next(), y: int(0, 9), who: 'pl1' } }, { left: undefined, on: chance(0.5) }]);
    if (chance(0.1)) rv = pick([null, [['pl1', int(0, 100)]], [['pl1', 5], ['pl2', int(0, 100)]]]);
    const snap = { t, p: T.p.map((o) => o.row(o)), a: { me: seq, other: seq + 3 }, z: T.z.map((o) => o.row(o)), pr: T.pr.map((o) => o.row(o)) };
    if (T.h.length) snap.h = T.h.map((o) => o.row(o));
    if (!chance(0.01)) snap.w = wave;
    if (mode) snap.m = mode;
    if (rv) snap.rv = rv;
    if (chance(0.1)) snap.gi = int(0, 100);
    const x = int(0, 9000), y = int(0, 9000);
    const events = Array.from({ length: chance(0.4) ? int(1, 6) : 0 }, () => pick([
      () => ({ k: 'fx', f: 'shot', x: x + int(-50, 50), y, a: r(next() * 6 - 3, 1000), w: pick(['pistol', 'smg']), p: `pl${int(1, 9)}` }),
      () => ({ k: 'fx', f: 'hit', x, y: y + int(-50, 50), z: int(1, 99), c: chance(0.2) || undefined }),
      () => ({ k: 'fx', f: 'boom', x: x + 0.5, y, r: next() * 99 }), // (more decimals than anybody needs)
      () => ({ k: 'dead', id: int(1, 99), by: chance(0.5) ? 'pl1' : null }),
      () => ({ k: 'say', who: 'pl1', text: pick(['hi', 'a "word" \\ and more', 'ÄÖ ✓ 😀', `${next()}`]) }),
      () => ({ k: 'built', b: { id: int(1, 99), at: [x, y], hp: 1 } }),
      () => ({ k: 'night', on: chance(0.5) }),
      () => ({ k: 'wave' }),
    ])());
    return [snap, events.length ? events : null];
  };
}

describe('a match on the wire', () => {
  it('comes out exactly as it went in, whatever happens', () => {
    for (const seed of [1, 2, 3, 4]) {
      const go = anything(seed), l = line();
      let old = 0, now = 0;
      for (let i = 0; i < 1500; i++) {
        const [snap, events] = go(), m = l.pack(snap, events);
        expect(m).not.toBeNull();
        expect(l.page.update(...m)).toEqual({ snap: whole(snap), events: events && wire(events) });
        old += JSON.stringify([snap, events]).length; now += JSON.stringify(m).length;
        if (i % 400 === 399) l.anew(); // (they lost their connection and are back)
      }
      expect(now).toBeLessThan(old / 3); // (in a real match, where things mostly go on as they were, it is much less, see backend/tests/packing.test.js)
    }
  });

  it('comes out right for everybody in the match, each with their own view, whoever comes and goes', () => {
    for (const seed of [51, 52, 53]) {
      const go = anything(seed), { next } = createRng(seed), crowd = new Crowd();
      const people = Array.from({ length: 5 }, (_, i) => ({ id: `pl${i}`, line: line(`pl${i}`, crowd), away: -1, sees: new Map() }));
      let odd = 0, alone = 0, last = 0;
      for (let i = 0; i < 1200; i++) {
        const [all, events] = go(), a = Object.fromEntries(people.map((m, n) => [m.id, all.a.me + n]));
        if (i > 900) all.t -= Math.floor((i - 900) / 50); // now and then the same step is told twice, like at the end of a match
        const twice = all.t === last;
        last = all.t;
        if (i === 600) all.p[0] = ['odd', 1.23456, 0, 0, 1, 1, 1]; // (can't be packed, for nobody)
        for (const m of people) {
          if (m.away > 0 && --m.away > 0) continue;
          if (next() < 0.004) { m.away = 1 + Math.floor(next() * 40); continue; } // the connection is gone for a while
          const back = m.away === 0 || next() < 0.004; // (or only for a moment)
          if (back) { m.line.anew(); m.away = -1; }
          const view = (rows) => rows.filter(([id]) => { if (!m.sees.has(id) || next() < 0.04) m.sees.set(id, next() < 0.6); return m.sees.get(id); });
          const snap = { ...all, a, z: view(all.z), pr: view(all.pr).map((q) => (q.length < 6 && q[0] % 5 === +m.id[2] ? [...q, 1] : q)) }; // (their own shots look different to them)
          if (all.h) snap.h = view(all.h);
          if (!snap.h?.length) delete snap.h;
          if (snap.w) snap.w = { ...snap.w, me: m.id };
          if (next() < 0.002) { snap.pr = [[7, 1, 2, 3.14159, 0]]; expect(m.line.pack(snap, events)).toBeNull(); alone++; continue; } // (only for this one)
          const got = m.line.pack(snap, events);
          if (i === 600) { expect(got).toBeNull(); odd++; continue; }
          if (!got && twice && back) continue; // (who comes back in the middle of a step gets it written out: rather that than something wrong)
          expect(m.line.page.update(...got), `${seed}, step ${i}, ${m.id}`).toEqual({ snap: whole(snap, m.id), events: events && wire(events) });
        }
      }
      expect(odd).toBeGreaterThan(0);
      expect(alone).toBeGreaterThan(0);
    }
  });

  it('takes one letter for everybody who just goes on', () => {
    const l = line(), at = (t) => ({ t, p: [['me', 100 + t * 4.3, 50, 0.5, 100, 0, 1]], a: { me: t }, z: Array.from({ length: 50 }, (_, i) => [i + 1, 3, 10 * i + t * 1.7, 900 - t * 2.1, 100, 1, -1.2, 0].map((v) => Math.round(v * 100) / 100)), pr: [], w: { n: 3, ph: 1, t: 0, c: [1, 2, 3] } });
    const round = (s) => ({ ...s, p: s.p.map((q) => q.map((v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v))), z: s.z.map((q) => q.map((v, i) => (i === 2 || i === 3 ? Math.round(v * 10) / 10 : v))) });
    for (let t = 1; t < 5; t++) l.page.update(...l.pack(round(at(t))));
    const m = l.pack(round(at(5)));
    expect(m).toHaveLength(1);
    expect(m[0].length).toBe(2 + 1 + 50);
    expect(l.page.update(...m).snap).toEqual(whole(round(at(5))));
    const shot = (x) => [{ k: 'fx', f: 'shot', x, y: 40, a: 1.125, w: 'smg', p: 'me' }]; // what happens is written out once, too
    expect(l.pack(round(at(6)), shot(10))[1]).toEqual({ e: shot(10) });
    const [short, ...more] = l.pack(round(at(7)), shot(12));
    expect(more).toEqual([]);
    expect(short.length).toBeLessThan(2 + 1 + 50 + 12);
  });

  it('never tells one player what is only true for another', () => {
    const at = (t, x) => ({ t, p: [['a', x, 0, 0, 100, 0, 1], ['b', 5, 5, 0, 100, 0, 1]], a: { a: t, b: t }, z: [[1, 2, x, 7, 100, 0, 0, 0]], pr: [] });
    const right = (l, me, snap, events = null) => { const m = l.pack(snap, events); if (m) expect(l.page.update(...m)).toEqual({ snap: whole(snap, me), events }); return !!m; };
    const pair = () => { const crowd = new Crowd(); return [line('a', crowd), line('b', crowd)]; };
    let [a, b] = pair(); // the same step again, but things have moved on, and somebody who was not told the first time comes first
    expect(right(a, 'a', at(1, 10))).toBe(true);
    expect(right(b, 'b', at(1, 20))).toBe(false); // (it goes written out)
    expect(right(a, 'a', at(1, 20))).toBe(true);
    for (const [l, me] of [[b, 'b'], [a, 'a']]) expect(right(l, me, at(2, 30))).toBe(true);
    [a, b] = pair(); // not the same has happened to both
    for (const [l, me] of [[a, 'a'], [b, 'b']]) expect(right(l, me, at(1, 10))).toBe(true);
    expect(right(a, 'a', at(2, 10), [{ k: 'wave', n: 1 }])).toBe(true);
    expect(right(b, 'b', at(2, 10), [{ k: 'wave', n: 2 }])).toBe(false);
    for (const [l, me] of [[a, 'a'], [b, 'b']]) expect(right(l, me, at(3, 10))).toBe(true);
    // half of it was packed when it went wrong, and then the same step comes again
    const snap = at(4, 77);
    snap.p.push(['c', 900, 800, 0, 100, 0, 1]);
    expect(right(a, 'a', { ...snap, z: [[1, 2, 0.123, 7, 100, 0, 0, 0]] })).toBe(false);
    expect(right(a, 'a', snap)).toBe(true);
  });

  it('can be practised before the first match, with everything that comes up in one', () => {
    expect(practice()).toBe(12); // (all of them could be packed)
  });

  it('knows numbers of any size', () => {
    const l = line(), at = (t, hp, x = 0) => ({ t, p: [['me', x, 0, 0, hp, 0, 0]], a: { me: 0 }, z: [], pr: [] });
    let t = 0;
    const same = (hp, x) => { const got = l.page.update(...l.pack(at(++t, hp, x)))?.snap.p[0]; if (got?.[4] !== hp || got[1] !== (x ?? 0)) expect(got).toEqual([hp, x]); };
    for (let v = 0; v <= 33000; v += v < 1400 ? 1 : 7) { same(v); same(0); same(-v); same(0); }
    for (const v of [31500, 31501, 1e5, 12345678, 2 ** 31, 2 ** 40 + 1, 1e15]) { same(v); same(-v); same(0); }
    for (const x of [0.1, -0.1, 99999.9, -12345.6, 0]) same(1, x);
  });

  it('says so when something in it can not be packed, and goes on with a new start', () => {
    const l = line(), at = (t, row, more) => ({ t, p: [row], a: { me: t }, z: [], pr: [], ...more }), good = ['me', 1.5, 2, 0.25, 100, 0, 1];
    l.page.update(...l.pack(at(1, good)));
    let t = 1;
    for (const bad of [['me', 1.23456, 2, 0, 100, 0, 1], ['me', NaN, 2, 0, 100, 0, 1], ['me', 1, 2, 0, null, 0, 1], ['me', 1, 2, 0, 100, 0, 1, 0, 5], ['me', 1], [7, 1, 2, 0, 100, 0, 1], ['me', 1e300, 2, 0, 100, 0, 1]]) {
      expect(l.pack(at(++t, bad), [{ k: 'wave' }]), JSON.stringify(bad)).toBeNull(); // (it goes written out)
      const snap = at(++t, good, { w: { n: t } }), m = l.pack(snap);
      expect(l.page.update(...m)).toEqual({ snap: whole(snap), events: null });
      expect(l.page.lost).toBe(false);
    }
    for (const nonsense of [[null], [{ k: 'wave' }, 5], 7]) expect(() => l.pack(at(++t, good), nonsense)).not.toThrow(); // (a match never stands still because of the packing)
    l.anew();
    l.page.update(...l.pack(at(++t, good)));
    l.pack(at(++t, good));
    const later = at(t + 5, good), m = l.pack(later); // (the server has left some steps out)
    expect(l.page.update(...m).snap).toEqual(whole(later));
  });

  it('notices when something is missing or damaged, and is right again after a new start', () => {
    for (let seed = 10; seed < 40; seed++) {
      const go = anything(seed), l = line(), { next } = createRng(seed), all = [];
      for (let i = 0; i < 60; i++) { const [snap, events] = go(); all.push([snap, events, l.pack(snap, events)]); }
      for (const [, , m] of all.slice(0, 50)) l.page.update(...m);
      const [text, data] = all[50][2], cut = Math.floor(next() * text.length);
      if (seed % 3) expect(l.page.update(seed % 3 === 1 ? text.slice(0, cut) : `${text}!`, data)).toBeNull(); // a piece is missing, or something too much; else all of it
      expect(l.page.update(...all[51][2])).toBeNull();
      expect(l.page.lost).toBe(true);
      expect(l.page.update(...all[52][2])).toBeNull(); // nothing is guessed
      l.anew();
      const [snap, events] = go(), m = l.pack(snap, events);
      expect(l.page.update(...m)).toEqual({ snap: whole(snap), events: events && wire(events) });
      expect(l.page.lost).toBe(false);
    }
    for (const junk of [['', undefined], ['~~~~~~~~', {}], ['"', null], ['ÄÖ', {}], [' '.repeat(500), { e: 5 }]]) { const p = new Unpacker(); expect(p.update(...junk)).toBeNull(); expect(p.lost).toBe(true); }
  });

  it('tells only what has changed in the state of the player', () => {
    const l = line(), S = { hp: 100, mags: { pistol: 12, smg: 30 }, xp: 5, rd: 0, bag: { wood: 3 }, w: ['axe', 'pistol'], veh: null, on: true, late: undefined };
    const go = (s) => { const by = l.you(s); return { by, got: by && l.page.you(by) }; };
    expect(go(S)).toEqual({ by: [wire(S)], got: wire(S) });
    expect(go({ ...S })).toEqual({ by: null, got: null }); // nothing new, nothing sent
    const steps = [
      [{ ...S, mags: { pistol: 11, smg: 30 } }, { mags: { pistol: 11 } }],
      [{ ...S, mags: { pistol: 11, smg: 30, rocket_launcher: 1 }, xp: 9 }, { mags: [{ pistol: 11, smg: 30, rocket_launcher: 1 }], xp: 9 }],
      [{ ...S, veh: { id: 'car', ride: true } }, { mags: [S.mags], xp: 5, veh: { id: 'car', ride: true } }],
      [{ ...S, veh: { id: 'car', ride: false }, w: ['axe'] }, { veh: { ride: false }, w: ['axe'] }],
      [{ ...S, veh: undefined, late: 0 }, { w: ['axe', 'pistol'], late: 0, '-': ['veh'] }],
      [{ ...S, bag: null }, { bag: [null], veh: null, '-': ['late'] }],
      [{ ...S, bag: [1, 2] }, { bag: [1, 2] }],
      [{ ...S, bag: { wood: 3 } }, { bag: { wood: 3 } }],
      [{ ...S, bag: [[3]] }, { bag: [[[3]]] }],
      [{ ...S, bag: { wood: { x: { y: 1 } } } }, { bag: { wood: { x: { y: 1 } } } }],
      [{ ...S, bag: { wood: { x: { y: 2 } } } }, { bag: { wood: { x: { y: 2 } } } }],
      [{ ...S, bag: {} }, { bag: [{}] }],
    ];
    for (const [s, by] of steps) expect(go(s)).toEqual({ by, got: wire(s) });
    l.anew();
    expect(go(S)).toEqual({ by: [wire(S)], got: wire(S) }); // a new start: all of it
    const lost = new Unpacker();
    expect(lost.you({ xp: 3 })).toBeNull();
    expect(lost.lost).toBe(true);
  });

  it('gives the game a copy of its own: what it does with it changes nothing', () => {
    const l = line(), at = (t) => ({ t, p: [['me', t, 0, 0, 100, 0, 1]], a: { me: t }, z: [[1, 2, t, t, 100, 0, 0, 0]], pr: [], w: { n: 1, c: [1, 2], s: [[t, t]] }, m: { score: { a: [1] } } });
    const S = { hp: 1, mags: { pistol: 12 } };
    l.page.you(l.you(S)).mags.pistol = 3; // (it counts the shots down on its own)
    expect(l.page.you(l.you({ ...S, hp: 2 }))).toEqual({ hp: 2, mags: { pistol: 12 } });
    for (let t = 1; t < 9; t++) {
      const { snap } = l.page.update(...l.pack(at(t)));
      expect(snap).toEqual(whole(at(t)));
      snap.p[0][1] = snap.z[0][2] = snap.w.c[0] = snap.w.s[0][0] = snap.m.score.a[0] = 77;
      snap.p.length = snap.z.length = 0; delete snap.w.n;
    }
  });
});
