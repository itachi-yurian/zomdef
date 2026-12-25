import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { EMOTES, EMOTE_COOLDOWN, GOODS, TRADE, TUNES, WEAPONS, danceTime, emoteInfo, gestureTime, isDance } from '@zd/shared';
import { AudioEngine } from '../src/core/audio/AudioEngine.js';
import { MANIFEST } from '../src/core/audio/bank.js';
import { MatchAudio } from '../src/core/audio/MatchAudio.js';
import { Emotes } from '../src/core/Emotes.js';

const notes = [];
vi.mock('../src/ui/dom.js', () => ({ note: (text, o = {}) => { notes.push({ text, ...o }); return {}; }, clearNotes: (sign) => { for (const n of [...notes]) if (!sign || n.text.startsWith(sign)) notes.splice(notes.indexOf(n), 1); }, toast() {}, el() {} }));
const store = new Map();
vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) });
const { Trading, goodsText } = await import('../src/core/Trading.js');
afterAll(() => vi.unstubAllGlobals());

const tick = () => new Promise((r) => { setTimeout(r, 0); });
const person = (id, x = 0, o = {}) => ({ id, name: `P${id}`, x, y: 0, state: 0, trail: 'none', ...o });

/** A match as far as these two parts know it. `answer(type, d)`: what the server says. */
function match(answer = () => ({ ok: true }), init = {}) {
  const sent = [], heard = [], people = [person(1), person(2, 100), person(3, 900)];
  const g = {
    me: 1, time: 100, init, ended: false, alive: true, entities: new Map(people.map((p) => [p.id, p])), drawPlayers: people, interp: { offset: 0 }, wave: { ph: 0 }, input: {}, inventory: {}, buildMenu: {}, map: {},
    you: { res: { wood: 25, stone: 0, iron: 3, gold: 0 }, reserve: { pistol: 30 }, gear: { antidote: 2 }, owned: ['pistol', 'axe', 'shotgun'] },
    socket: { request: async (type, d) => { sent.push([type, d]); return answer(type, d); } }, audio: { emote: (p) => heard.push(p.move.e.id), play: (n) => heard.push(n), stop() {} }, cancelBuild() {},
  };
  return { g, sent, heard, people };
}

describe('music to dance to', () => {
  const beats = (n) => (MANIFEST.loops[`dance_${n}`].d * TUNES[n]) / 60;

  it('there is a tune for every dance, as long as a whole number of rounds', () => {
    for (const e of EMOTES.filter(isDance)) {
      const n = beats(e.tune), round = e.beats * (e.pair ? 2 : 1);
      expect(Math.abs(n - Math.round(n)), `${e.id}: ${n} beats`).toBeLessThan(0.002);
      expect(Math.round(n) % round, `${e.id} dances ${round} beats to ${n}`).toBe(0);
      expect(MANIFEST.loops[`dance_${e.tune}`].g, e.tune).toBeGreaterThan(0.5);
    }
    for (const n of Object.keys(MANIFEST.loops).filter((k) => k.startsWith('dance_'))) expect(EMOTES.some((e) => `dance_${e.tune}` === n), `${n} is danced to`).toBe(true);
  });

  it('there is a sound for every gesture, about as long as the gesture', () => {
    for (const e of EMOTES.filter((x) => !isDance(x))) {
      const s = MANIFEST.s[`em_${e.tune}`];
      expect(s?.p, e.id).toBe('emotes');
      for (const [, d] of s.v) { expect(d, e.id).toBeLessThan(gestureTime(e) + 0.6); expect(d, e.id).toBeGreaterThan(gestureTime(e) * 0.6); }
    }
  });

  it('plays for whoever dances: you before all others, then the nearest, in step with them, and the match steps back', () => {
    const { g, people: [me, near, far] } = match(), kept = [];
    const e = { lx: 0, ly: 0, now: 0, musicOn: true, preload() {}, bank: {}, dance: (key, tune, at, o) => kept.push({ tune, at, ...o }), play: () => ({}), stop: (v) => kept.push({ cut: v }) };
    g.renderer = { style: {} };
    const a = new MatchAudio(e, g), move = (p, id) => { p.move = id ? { e: emoteInfo(id) } : null; };
    g.emotes = { clock: 7.25 };
    const once = () => { kept.length = 0; a._dances(0.1); return kept[0]; };
    expect(once()).toBeUndefined();
    move(far, 'disco'); expect(once()).toBeUndefined(); // too far away
    move(near, 'groove'); expect(once()).toMatchObject({ tune: 'funk', at: 7.25 });
    expect(kept[0].vol).toBeGreaterThan(0.4); expect(kept[0].vol).toBeLessThan(0.85);
    g.wave.ph = 1; const quiet = once().vol; g.wave.ph = 0; expect(quiet).toBeLessThan(once().vol); // not in the middle of a fight
    move(me, 'pirouette'); expect(once()).toMatchObject({ tune: 'waltz', vol: 1 });
    for (let i = 0; i < 40; i++) once();
    expect(a.dance).toBeGreaterThan(0.95);
    move(me); move(near); for (let i = 0; i < 40; i++) once();
    expect(a.dance).toBeLessThan(0.05);
    // a gesture is heard as long as it lasts
    const v = {}; e.play = () => v;
    move(near, 'cheer'); a.emote(near); g.time += 0.5; expect(once()).toBeUndefined();
    move(near); expect(once()).toEqual({ cut: v }); expect(once()).toBeUndefined();
    move(near, 'cheer'); a.emote(near); g.time += gestureTime(emoteInfo('cheer')); move(near); expect(once()).toBeUndefined();
  });

  it('only the last four tunes stay in memory, and none after the match', () => {
    const e = new AudioEngine({}), gone = [], { g } = match(), tunes = [...new Set(EMOTES.filter(isDance).map((x) => x.tune))];
    e.preload = () => {}; e.bank.drop = (n) => gone.push(n);
    g.renderer = { style: {} };
    const a = new MatchAudio(e, g);
    for (const t of [...tunes.slice(0, 6), tunes[0]]) for (let i = 0; i < 3; i++) e.dance('dance', t, i / 60, { vol: 1 });
    expect(e.tunes).toEqual([tunes[0], tunes[5], tunes[4], tunes[3]]);
    expect(gone).toEqual([0, 1, 2].map((i) => `dance_${tunes[i]}`));
    gone.length = 0;
    a.destroy();
    expect(e.tunes).toEqual([]); expect(gone.sort()).toEqual([0, 3, 4, 5].map((i) => `dance_${tunes[i]}`).sort());
  });
});

describe('dancing on your screen', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'], now: 1000 }); return () => vi.useRealTimers(); });

  it('starts at once, asks the server, and is over when you do something else', async () => {
    const { g, sent, heard, people: [me] } = match(undefined, { emotes: {} }), m = new Emotes(g), p = m.play('disco');
    expect(me.move.e.id).toBe('disco'); expect(heard).toEqual(['disco']);
    expect(await p).toBe(true); expect(sent).toEqual([['game:emote', { id: 'disco' }]]);
    expect(await m.play('wave')).toBe(false); expect(me.move.e.id).toBe('disco'); // too soon
    m.stop(); expect(me.move).toBe(null);
    vi.advanceTimersByTime(EMOTE_COOLDOWN * 1000 + 1);
    m.play('wave'); expect(me.move.e.id).toBe('wave');
    g.time += gestureTime(emoteInfo('wave')) - 0.05; m.update(); expect(me.move).toBeTruthy();
    g.time += 0.1; m.update(); expect(me.move).toBe(null); // once is enough
  });

  it('does not happen if the server says no, nor in a car, nor on a server that knows no dances', async () => {
    const { g, people: [me] } = match(() => ({ ok: false, error: 'locked' }), { emotes: {} }), m = new Emotes(g);
    expect(await m.play('disco')).toBe(false); expect(me.move).toBe(null);
    vi.advanceTimersByTime(1000); me.seated = true; expect(await m.play('wave')).toBe(false); me.seated = false;
    g.alive = false; expect(await m.play('wave')).toBe(false); g.alive = true;
    m.fill(undefined); expect(await m.play('wave')).toBe(false); expect(me.move).toBe(null);
  });

  it('everybody who dances the same one is in step, whenever they began', () => {
    const { g, people: [me, a, b] } = match(undefined, { emotes: { 2: 'disco' } }), m = new Emotes(g);
    expect(a.move.e.id).toBe('disco'); // they danced already when you came
    vi.advanceTimersByTime(777); g.time += 0.777;
    m.heard({ p: 3, e: 'disco' }); m.play('disco'); m.update();
    expect(b.move.at).toBeCloseTo(a.move.at, 9); expect(me.move.at).toBeCloseTo(a.move.at, 9);
    const was = b.move.at;
    vi.advanceTimersByTime(danceTime(emoteInfo('disco')) * 1000); m.update();
    expect(b.move.at - was).toBeCloseTo(1, 6); // one round further
    m.heard({ p: 3, e: null }); expect(b.move).toBe(null); expect(a.move).toBeTruthy();
    m.heard({ p: 99, e: 'disco' }); // somebody who has left
  });

  it('what the server says about you counts only once it has heard of it', () => {
    const { g, people: [me] } = match(undefined, { emotes: {} }), m = new Emotes(g);
    m.play('groove');
    m.heard({ p: 1, e: null }); expect(me.move.e.id).toBe('groove'); // that was about the one before
    m.heard({ p: 1, e: 'groove' }); m.heard({ p: 1, e: null }); expect(me.move).toBe(null);
  });
});

describe('trading on your screen', () => {
  let m, t, log;
  const start = (answer) => { notes.length = 0; store.clear(); log = []; m = match(answer, { trade: true }); t = new Trading(m.g, { open: () => log.push('open'), done: () => log.push('done') }); return t; };
  const deal = (o = {}) => ({ with: 2, rev: 1, give: {}, get: {}, theirs: { wood: 40, w_smg: 1 }, yes: [false, false], ...o });

  it('says in a few words what is in a deal, the best first', () => {
    expect(goodsText({ wood: 20 })).toBe(`20 ${GOODS.wood.name}`);
    expect(goodsText({ wood: 5, w_shotgun: 1 })).toBe(`${WEAPONS.shotgun.name}, 5 Wood`);
    expect(goodsText({ wood: 5, stone: 5, iron: 5, gold: 5, antidote: 1 })).toMatch(/\+2 more$/);
  });

  it('knows who stands next to you, and asks once', async () => {
    start();
    expect(t.mates().map((x) => [x.p.id, x.near, x.wait])).toEqual([[2, true, 0], [3, false, 0]]);
    await t.ask(2);
    expect(m.sent).toEqual([['game:trade', { t: 'ask', p: 2 }]]);
    expect(t.mates()[0].wait).toBe(TRADE.wait);
    m.g.time += TRADE.wait + 1; t.update(); expect(t.mates()[0].wait).toBe(0);
    m.people[1].state = 2; expect(t.mates().map((x) => x.p.id)).toEqual([3]); // not with somebody who is down
  });

  it('when they ask you: a small message with yes and no, and the key says yes', async () => {
    start(); t.heard({ ask: 2, s: 15 });
    expect(notes[0]).toMatchObject({ text: expect.stringContaining('P2 wants to trade'), action: { label: 'Yes' } });
    notes[0].no(); await tick(); expect(m.sent.pop()).toEqual(['game:trade', { t: 'answer', p: 2, yes: false }]);
    notes[0].action.onClick(); await tick(); expect(m.sent).toEqual([]); // that is answered
    t.heard({ ask: 2, s: 15 }); t.key(); await tick(); expect(m.sent.pop()).toEqual(['game:trade', { t: 'answer', p: 2, yes: true }]);
    t.key(); expect(log).toEqual(['open']); // nobody asks: it opens the window
    t.heard({ ask: 3, s: 15 }); m.g.time += 16; t.update(); t.key(); expect(log).toEqual(['open', 'open']);
  });

  it('the question goes with the match', async () => {
    start(); notes.length = 0; notes.push({ text: 'A new version is ready' }); t.heard({ ask: 2, s: 15 });
    const [, question] = notes;
    t.fill(false); expect(notes.map((x) => x.text)).toEqual(['A new version is ready']);
    question.action.onClick(); t.heard({ closed: 'gone', with: 2 }); await tick();
    expect(m.sent).toEqual([]); expect(notes.length).toBe(1);
  });

  it('moves things step by step, never more than there are, and sends one change at a time', async () => {
    let let_; start((type, d) => (d.t === 'set' ? new Promise((r) => { let_ = () => r({ ok: true }); }) : { ok: true })); t.heard(deal());
    expect(log).toEqual(['open']);
    expect(t.step('give', 'wood', 1)).toBe(true); expect(t.has('give', 'wood')).toBe(10);
    t.step('give', 'wood', 1); t.step('give', 'wood', 1); expect(t.has('give', 'wood')).toBe(25);
    expect(t.step('give', 'wood', 1)).toBe(false); expect(t.step('give', 'stone', 1)).toBe(false); expect(t.step('get', 'w_smg', 1)).toBe(true);
    expect(m.sent.map(([, d]) => d)).toEqual([{ t: 'set', side: 'give', good: 'wood', n: 10 }]);
    expect(t.ready).toBe(false);
    m.g.time += 0.2; let_(); await tick(); t.update(); await tick();
    expect(m.sent[1][1]).toEqual({ t: 'set', side: 'give', good: 'wood', n: 25 });
    t.heard(deal({ rev: 3, give: { wood: 25 } })); m.g.time += 0.2; let_(); await tick(); t.update(); await tick();
    expect(m.sent[2][1]).toEqual({ t: 'set', side: 'get', good: 'w_smg', n: 1 });
    t.heard(deal({ rev: 4, give: { wood: 25 }, get: { w_smg: 1 } })); let_(); await tick();
    expect(t.wish.size).toBe(0); expect(t.ready).toBe(true); // your own changes don't make you wait
    expect(t.step('give', 'wood', -1)).toBe(true); expect(t.has('give', 'wood')).toBe(15);
  });

  it('yes only to what you have seen: not a moment after they changed it, nor to something impossible', async () => {
    start(); t.heard(deal({ give: { wood: 20 } })); t.heard(deal({ rev: 2, give: { wood: 20 }, get: { wood: 10 }, yes: [false, true] }));
    expect(t.ready).toBe(false); await t.agree(); expect(m.sent).toEqual([]);
    m.g.time += 1; expect(t.ready).toBe(true); await t.agree(); expect(m.sent.pop()[1]).toEqual({ t: 'ok', rev: 2, on: true });
    t.heard(deal({ rev: 2, give: { wood: 20 }, get: { wood: 10 }, yes: [true, false] })); await t.agree(); expect(m.sent.pop()[1]).toEqual({ t: 'ok', rev: 2, on: false });
    t.heard(deal({ rev: 3, bad: { what: 'empty' } })); m.g.time += 2; expect(t.ready).toBe(false);
  });

  it('tells how it ended, and closes the window only when it worked', () => {
    start(); t.heard(deal()); t.heard({ closed: 'done', with: 2, got: { w_smg: 1 }, gave: { wood: 20 } });
    expect(notes.pop()).toMatchObject({ text: expect.stringContaining(`P2 gave you ${WEAPONS.smg.name}`), kind: 'good' }); expect(log).toEqual(['open', 'done']); expect(t.deal).toBe(null);
    t.heard(deal()); t.heard({ closed: 'done', with: 2, got: {}, gave: { wood: 20 } }); expect(notes.pop().text).toContain('You gave P2 20 Wood');
    for (const [why, text] of [['stopped', 'P2 stopped'], ['too_far', 'Too far apart'], ['busy', 'has to go'], ['gone', 'is over']]) { log.length = 0; t.heard(deal()); t.heard({ closed: why, with: 2 }); expect(notes.pop().text, why).toContain(text); expect(log).toEqual(['open']); }
    notes.length = 0; t.heard(deal()); t.stop(); expect(m.sent.pop()[1]).toEqual({ t: 'stop' }); t.heard({ closed: 'stopped', with: 2, mine: true }); expect(notes).toEqual([]);
  });

  it('mentions once that trading exists, between the waves, to somebody with company', () => {
    start(); const pass = (s) => { for (let i = 0; i < s; i++) { m.g.time++; t.update(); } };
    m.g.wave.ph = 1; pass(8); expect(notes).toEqual([]);
    m.g.wave.ph = 0; m.people[1].x = 700; pass(8); expect(notes).toEqual([]);
    m.people[1].x = 60; pass(8); expect(notes.length).toBe(1); expect(notes[0].text).toContain('press X'); pass(20); expect(notes.length).toBe(1);
    t.fill(true); expect(notes).toEqual([]); pass(20); expect(notes).toEqual([]); // back in the match: not again
  });
});

describe('the pictures', () => {
  it('there is a sheet for every emote, for strong and for weak devices, and a key picture of each', () => {
    const at = (f) => new URL(`../src/assets/art/${f}`, import.meta.url);
    for (const tier of ['h', 'l']) for (const e of EMOTES) expect(existsSync(at(`${tier}/e_${e.id}.webp`)), `${tier} ${e.id}`).toBe(true);
  });
});
