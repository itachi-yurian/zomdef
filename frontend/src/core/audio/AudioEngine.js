import { SoundBank, MANIFEST } from './bank.js';
import { mixOf, VOICES, TRACK_VOL, SECTIONS } from './mix.js';

const NEAR = 150; // world units around the listener at full loudness
const FAR = 1000; // nothing is heard beyond this (times the sound's reach)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** The music slider (0..1) as loudness: at its usual 60 % the music is clearly there between fights and still under the guns in one. */
export const musicGain = (v = 0.6) => 1.45 * clamp(v, 0, 1) ** 1.1;

/**
 * The game's sound: one engine for the menu, the lobby and the match.
 *
 *   effects ─┐
 *   ambience ┼─ all ─ limiter ─ volume ─ speakers
 *   music ───┘   (music: ducks under big moments, muffled when you are nearly dead)
 *
 * Sounds have a place in the world: they get quieter and duller with distance and move between left and right.
 * Every group of sounds has a limited number of voices, so a hundred zombies stay clear and cheap.
 * Browsers only allow sound after a tap or key press; until then everything is prepared silently.
 */
export class AudioEngine {
  constructor(settings, { rate = 44100, light = false } = {}) {
    this.settings = settings;
    this.bank = new SoundBank(rate);
    this.light = light; // weak device: fewer voices, no filters per sound
    this.ctx = null;
    this.voices = []; // sounding now
    this.last = new Map(); // sound -> when it last started
    this.takes = new Map(); // sound -> the take played last
    this.loops = new Map(); // key -> loop kept alive by keep()
    this.tunes = []; // what was danced to last, newest first
    this.lx = 0; this.ly = 0; // the listener
    this.tick = 0;
    this.want = null; // the track that should play
    this.deck = null; // the track that does
    this.heat = 0; // 0..1: how much of the battle track's second layer is heard
    this.sect = {}; // track -> section to start with next time
    this.trace = null; // (film recording) told about every call
    this.offline = false; // (film recording) renders into a file instead of playing
    if (typeof window === 'undefined') return;
    this._unlock = () => this.unlock();
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, this._unlock, { passive: true, capture: true });
    // no sound (and no battery use) while the app is in the background
    document.addEventListener('visibilitychange', () => { if (!this.ctx) return; if (document.hidden) this.ctx.suspend?.(); else this._resume(); });
    window.addEventListener('pageshow', () => this._resume());
    window.addEventListener('zd:settings', () => this.applySettings());
  }

  get on() { return this.settings.sound !== false && (this.settings.volume ?? 1) > 0; }
  get musicOn() { return this.on && this.settings.music !== false && (this.settings.musicVolume ?? 0.6) > 0; }
  get now() { return this.ctx?.currentTime ?? 0; }
  /** Is anything heard right now (switched on and allowed by the browser)? */
  get live() { return this.on && !!this.ctx && (this.offline || this.ctx.state === 'running'); }

  // ---- switching on -----------------------------------------------------------------------------------------
  unlock() {
    if (!this.on) return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return;
      try { this.attach(new AC({ latencyHint: 'interactive' })); } catch { return; }
    }
    if (this.ctx.state === 'running') { this._stuck = 0; return; }
    // iPhones can leave the audio "interrupted" for good after a call or an alarm: then start afresh
    const t = performance.now();
    this._stuck ||= t;
    if (t - this._stuck > 6000) {
      this._stuck = 0;
      const old = this.ctx;
      this._forget();
      old.close?.().catch?.(() => {});
      this.unlock();
      return;
    }
    this._resume();
  }

  _resume() { if (this.ctx && this.on && !document.hidden && this.ctx.state !== 'running') this.ctx.resume?.()?.catch?.(() => {}); }

  _forget() {
    this.ctx = null;
    this.voices.length = 0;
    this.loops.clear();
    this.deck = null;
  }

  /** Build the mixer on an AudioContext (or on an offline one, to render a film's soundtrack). */
  attach(ctx) {
    this.ctx = ctx;
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    this.out = gain(0, ctx.destination);
    const lim = ctx.createDynamicsCompressor(); // keeps a big fight from clipping
    lim.threshold.value = -3; lim.knee.value = 3; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.18;
    lim.connect(gain(0.9, this.out)); // the node boosts everything by 1.1 on its own: take that back
    this.all = gain(1, lim);
    this.sfx = gain(0.8, this.all);
    this.amb = gain(0.55, this.all);
    this.music_ = gain(0, this.all); // the player's music volume
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.lp.Q.value = 0.5;
    this.lp.connect(this.music_);
    this.dip = gain(1, this.lp); // ducking
    this.trim = gain(1, this.dip); // set by the match (quieter before a wave)
    this._vol = -1;
    this.applySettings();
    if (this.want) this._ready(this.want);
  }

  /** Volume switches and sliders. */
  applySettings() {
    const s = this.settings;
    if (!this.ctx) return;
    const v = this.on ? clamp(s.volume ?? 1, 0, 1) ** 1.6 : 0, m = this.musicOn ? musicGain(s.musicVolume) : 0, t = this.now;
    this.out.gain.setTargetAtTime(v, t, 0.03);
    this.music_.gain.setTargetAtTime(m, t, 0.05);
    if (!this.on) { if (this.ctx.state === 'running') this._quiet ??= setTimeout(() => { this._quiet = null; if (!this.on) this.ctx?.suspend?.(); }, 400); } else this._resume();
    if (this.musicOn && this.want && !this.deck) this._ready(this.want);
    if (!this.musicOn) this._endDeck(0.3);
  }

  /** Fetch files ahead of time. */
  async preload(names, priority = 5) { if (this.on) await Promise.all(names.map((n) => this.bank.load(n, priority, true))); }

  // ---- short sounds ---------------------------------------------------------------------------------------------
  listen(x, y) { this.trace?.('listen', x, y); this.lx = x; this.ly = y; }

  /** Loudness (0..1), side (-1..1) and dullness (0..1) of something at (x, y). */
  place(x, y, reach = 1) {
    const dx = x - this.lx, dy = y - this.ly, d = Math.hypot(dx, dy), max = FAR * reach;
    if (d >= max) return { v: 0, pan: 0, far: 1 };
    const k = Math.max(0, d - NEAR) / (300 * reach);
    return { v: (1 / (1 + k ** 1.5)) * Math.min(1, (max - d) / (max * 0.25)), pan: clamp(dx / 560, -1, 1) * 0.78, far: clamp((d - 380) / (900 * reach), 0, 1) };
  }

  /**
   * Play a sound. `x, y` give it a place in the world (without: right here).
   * vol 0..1+, rate = speed/pitch, delay in seconds, take = a certain variation, cat = another voice group, force = ignore the gap.
   */
  play(name, o = {}) {
    this.trace?.('play', name, o);
    const s = MANIFEST.s[name];
    if (!s || !this.on) return null;
    if (!this.live) { if (s.p !== 'jingles') this.bank.load(s.p, 2); return null; }
    const buf = this.bank.get(s.p);
    if (!buf) { this.bank.load(s.p, 1); return null; }
    const m = mixOf(name), t = this.now;
    if (!o.force && t - (this.last.get(name) ?? -9) < m.gap) return null;
    let vol = o.vol ?? 1, pan = o.pan ?? 0, far = 0;
    if (o.x !== undefined) { const p = this.place(o.x, o.y, m.reach); vol *= p.v; pan = p.pan; far = p.far; }
    if (vol < 0.015) return null;
    const cat = o.cat ?? m.cat, prio = o.prio ?? m.prio;
    if (!this._room(cat, prio, vol)) return null;
    this.last.set(name, t);
    const take = o.take ?? this._take(name, s.v.length), [at, len] = s.v[take % s.v.length];
    const rate = clamp((o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * m.jit), 0.25, 4), when = t + (o.delay ?? 0);
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate;
    g.gain.value = vol * s.g;
    let tail = src;
    if (far > 0.12 && !this.light) { // air takes the treble
      const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 15000 * (600 / 15000) ** Math.min(1, far * 1.1); f.Q.value = 0.4;
      tail = tail.connect(f);
    }
    tail = tail.connect(g);
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; tail = tail.connect(p); }
    tail.connect(this.sfx);
    src.start(when, at + this.bank.offset(s.p), len);
    const v = { src, g, cat, prio, vol, t: when, end: when + len / rate };
    this.voices.push(v);
    src.onended = () => { const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); tail.disconnect(); };
    if (m.duck && vol > 0.25) this.duck(m.duck[0] * Math.min(1, vol * 1.2), m.duck[1]);
    return v;
  }

  /** A take, but not the same one twice in a row. */
  _take(name, n) {
    if (n < 2) return 0;
    const was = this.takes.get(name);
    let k = Math.floor(Math.random() * (was === undefined ? n : n - 1));
    if (was !== undefined && k >= was) k++;
    this.takes.set(name, k);
    return k;
  }

  /** Is there a free voice? Otherwise the least important, quietest one makes room if it matters less than the new one. */
  _room(cat, prio, vol) {
    const vs = this.voices, t = this.now, max = this.light ? 18 : 34;
    let n = 0, worst = null, low = null;
    const less = (a, b) => b === null || a.prio < b.prio || (a.prio === b.prio && a.vol * (a.end - t) < b.vol * (b.end - t));
    for (const v of vs) {
      if (v.end <= t || v.cut) continue;
      if (v.cat === cat) { n++; if (less(v, worst)) worst = v; }
      if (less(v, low)) low = v;
    }
    const limit = Math.max(2, Math.round((VOICES[cat] ?? 5) * (this.light ? 0.65 : 1)));
    const out = n >= limit ? worst : vs.length >= max ? low : null;
    if (!out) return true;
    if (out.prio > prio || (out.prio === prio && out.vol > vol * 1.6)) return false;
    this._cut(out);
    return true;
  }

  /** That sound (what `play` gave you) is not needed any more. */
  stop(v, fade = 0.12) { if (v && !v.cut && v.end > this.now) this._cut(v, fade); }

  _cut(v, fade = 0.015) {
    v.cut = true;
    const t = this.now;
    v.g.gain.setTargetAtTime(0, t, fade);
    try { v.src.stop(t + fade * 5); } catch { /* it had not started or has just ended */ }
  }

  // ---- loops ---------------------------------------------------------------------------------------------------------
  /**
   * Keeps a loop sounding as long as it is asked for every frame (engines, flames, wind, the horde).
   * `key` tells several of the same kind apart; loops nobody asks for any more fade out by themselves.
   * `at`: how many seconds into the loop this moment is (without it, a loop starts anywhere).
   */
  keep(key, name, { vol = 1, rate = 1, x, y, reach = 1.1, fade = 0.12, bus = 'sfx', at, pan = 0 } = {}) {
    this.trace?.('keep', key, name, { vol, rate, x, y, reach, fade, bus, at, pan });
    if (!this.live) return;
    let l = this.loops.get(key);
    if (x !== undefined) { const p = this.place(x, y, reach); vol *= p.v; pan = p.pan; }
    if (l && at !== undefined) { // out of step (the app was asleep, the clocks were set anew)? Then it starts afresh
      const d = MANIFEST.loops[l.name].d, off = (at - l.at - (this.now - l.t0)) % d;
      if (Math.min(Math.abs(off), d - Math.abs(off)) > 0.09) { this._endLoop(key, l); l = null; }
    }
    if (l && l.name !== name) { this._endLoop(key, l); l = null; }
    if (!l) {
      if (vol < 0.02) return;
      const buf = this.bank.get(name), info = MANIFEST.loops[name];
      if (!info) return;
      if (!buf) { this.bank.load(name, at === undefined ? 4 : 1); return; }
      const c = this.ctx, src = c.createBufferSource(), g = c.createGain(), p = (x !== undefined || at !== undefined) && c.createStereoPanner ? c.createStereoPanner() : null;
      const a = MANIFEST.lead + this.bank.offset(name);
      src.buffer = buf; src.loop = true; src.loopStart = a; src.loopEnd = a + info.d;
      g.gain.value = 0;
      if (p) src.connect(g).connect(p).connect(this[bus]); else src.connect(g).connect(this[bus]);
      src.start(this.now, a + ((at === undefined ? Math.random() * info.d : at + (c.outputLatency || c.baseLatency || 0)) % info.d));
      l = { name, src, g, p, k: info.g, v: 0, r: 1, pan: 0, at, t0: this.now };
      src.playbackRate.value = l.r = rate;
      this.loops.set(key, l);
    }
    l.seen = this.tick; l.fade = fade;
    const t = this.now;
    if (Math.abs(vol - l.v) > 0.01 || (vol === 0 && l.v > 0)) { l.v = vol; l.g.gain.setTargetAtTime(vol * l.k, t, fade); }
    if (Math.abs(rate - l.r) > 0.004) { l.r = rate; l.src.playbackRate.setTargetAtTime(rate, t, 0.08); }
    if (l.p && Math.abs(pan - l.pan) > 0.03) { l.pan = pan; l.p.pan.setTargetAtTime(pan, t, 0.05); }
  }

  /** The music of a dance, `at` seconds after its first beat. (Only the last few tunes stay in memory.) */
  dance(key, tune, at, o) {
    this.keep(key, `dance_${tune}`, { bus: 'lp', fade: 0.22, at, ...o });
    if (this.tunes[0] === tune) return;
    this.tunes = [tune, ...this.tunes.filter((t) => t !== tune)];
    this.forgetTunes(4);
  }

  /** The music of old dances leaves the memory, all but the last `keep`. */
  forgetTunes(keep = 0) { for (const t of this.tunes.splice(keep)) this.bank.drop(`dance_${t}`); }

  /** Outside a match somebody shows you a dance: ask for its music every frame. Without a `tune` it is over. The menu's music steps back meanwhile. */
  demo(tune, at) {
    const l = this.loops.get('demo');
    if (tune && this.musicOn) this.dance('demo', tune, at, { vol: 0.9 }); else if (l) this._endLoop('demo', l);
    this.level(tune && this.loops.has('demo') ? 0.1 : 1);
  }

  _endLoop(key, l) {
    this.loops.delete(key);
    const t = this.now;
    l.g.gain.setTargetAtTime(0, t, l.fade ?? 0.12);
    try { l.src.stop(t + (l.fade ?? 0.12) * 6); } catch { /* already stopped */ }
  }

  /** Once per frame of a match, after everything that wants a loop has asked for it. */
  update() {
    this.trace?.('update');
    this.tick++;
    for (const [key, l] of this.loops) if (l.seen < this.tick - 2) this._endLoop(key, l);
  }

  /** Everything that belongs to a match stops; the music goes on. */
  hush(fade = 0.2) {
    this.trace?.('hush', fade);
    for (const [key, l] of [...this.loops]) { l.fade = fade; this._endLoop(key, l); }
    for (const v of this.voices) if (v.cat !== 'ui' && v.cat !== 'jingle' && !v.cut) this._cut(v, fade);
    this.muffle(0);
    this.level(1);
  }

  // ---- music ---------------------------------------------------------------------------------------------------------------
  /** The music steps back by `depth` (0..1) for `hold` seconds. */
  duck(depth, hold = 0.3, back = 0.45) {
    if (!this.live) return;
    const t = this.now, k = 1 - depth;
    if (this._duck && t < this._duck.until && k > this._duck.k + 0.02) return; // already further back
    this._duck = { k, until: t + hold };
    const p = this.dip.gain;
    p.cancelScheduledValues(t);
    p.setTargetAtTime(k, t, 0.03);
    p.setTargetAtTime(1, t + hold, back);
  }

  /** 0 = clear, 1 = as if heard under water (nearly dead, down). */
  muffle(k) {
    this.trace?.('muffle', k);
    if (!this.ctx || Math.abs(k - (this._muf ?? 0)) < 0.02) return;
    this._muf = k;
    this.lp.frequency.setTargetAtTime(20000 * (420 / 20000) ** clamp(k, 0, 1), this.now, 0.25);
  }

  /** Overall level of the music set by the match, 0..1. */
  level(k) {
    this.trace?.('level', k);
    if (!this.ctx || Math.abs(k - (this._lev ?? 1)) < 0.02) return;
    this._lev = k;
    this.trim.gain.setTargetAtTime(k, this.now, 0.5);
  }

  /** How intense the fight is, 0..1: fades the second layer of the battle track in and out. */
  intensity(k) {
    this.trace?.('intensity', k);
    this.heat = k;
    const d = this.deck;
    if (d?.hot && Math.abs(k - d.heat) > 0.02) { d.hot.gain.setTargetAtTime(k, this.now, k > d.heat ? 0.6 : 2.2); d.heat = k; }
  }

  /** Change the music (null = silence). `at`: context time for the downbeat, otherwise now with a crossfade. */
  music(name, { fade = 0.9, at = 0, section } = {}) {
    this.trace?.('music', name, { fade, at, section });
    if (name === this.want) return; // (it is asked for in every frame)
    this.want = name;
    this._next = { at, fade, section };
    this._endDeck(fade);
    if (name) this._ready(name);
  }

  /** A jingle, then a track that comes in exactly on its last beat. */
  jingle(name, track) {
    this.trace?.('jingle', name, track);
    const j = MANIFEST.s[name], live = this.live && this.musicOn;
    if (track !== undefined) this.want = track;
    this._endDeck(0.12);
    if (!live || !this.bank.get('jingles')) { // not there (yet): simply change the music
      if (this.on) this.bank.load('jingles', 2);
      this._next = { at: 0, fade: 0.8 };
      if (track) this._ready(track);
      return;
    }
    const v = this.play(name, { delay: 0.05, force: true });
    if (!track) return;
    this._next = { at: (v?.t ?? this.now) + (j.cue || 1), fade: 0.05 };
    this._ready(track);
  }

  async _ready(name) {
    if (!this.musicOn || !this.ctx) { if (this.musicOn) this.bank.load(`mus_${name}`, 3); return; }
    const info = MANIFEST.music[name], next = this._next ?? { at: 0, fade: 0.9 };
    const have = this.bank.get(`mus_${name}`);
    if (!have) {
      const [a] = await Promise.all([this.bank.load(`mus_${name}`, 1), info.hot ? this.bank.load(`mus_${name}_hot`, 1) : null]);
      if (!a) { setTimeout(() => { if (this.want === name && !this.deck) this._ready(name); }, 4000); return; }
      if (this.want !== name || this.deck?.name === name || !this.ctx || !this.musicOn) return; // plans changed meanwhile
    } else if (info.hot && !this.bank.get(`mus_${name}_hot`)) this.bank.load(`mus_${name}_hot`, 1).then(() => this._addHot(name));
    if (this.deck?.name === name) return;
    this._endDeck(0.3);
    const c = this.ctx, t = Math.max(this.now + 0.03, next.at), late = next.at > 0 && t > next.at + 0.05;
    const fade = late ? 0.6 : next.fade, n = SECTIONS[name] ?? 1, sec = next.section ?? this.sect[name] ?? 0;
    this.sect[name] = (sec + 1) % n;
    const a = MANIFEST.lead + this.bank.shift, from = a + (info.d / n) * sec;
    const g = c.createGain(), vol = info.g * (TRACK_VOL[name] ?? 1);
    g.gain.value = 0;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.max(0.01, fade));
    g.connect(this.trim);
    this.deck = { name, g, srcs: [], hot: null, heat: this.heat, t, a, d: info.d, from: from - a };
    this._layer(this.deck, this.bank.get(`mus_${name}`), g);
    this._addHot(name);
  }

  /** Play a file on the deck, in step with what already plays there. */
  _layer(d, buf, to) {
    const src = this.ctx.createBufferSource(), t = Math.max(this.now + 0.03, d.t);
    src.buffer = buf; src.loop = true; src.loopStart = d.a; src.loopEnd = d.a + d.d;
    src.connect(to);
    src.start(t, d.a + ((d.from + t - d.t) % d.d));
    d.srcs.push(src);
  }

  /** The second layer of the battle track, as soon as it is loaded. */
  _addHot(name) {
    const d = this.deck, buf = d?.name === name && !d.hot && this.bank.get(`mus_${name}_hot`);
    if (!buf) return;
    d.hot = this.ctx.createGain();
    d.hot.gain.value = this.heat;
    d.heat = this.heat;
    d.hot.connect(d.g);
    this._layer(d, buf, d.hot);
  }

  _endDeck(fade) {
    const d = this.deck;
    if (!d) return;
    this.deck = null;
    const t = this.now, p = d.g.gain;
    if (t < d.t) for (const s of d.srcs) s.stop(); // it had not even begun
    else {
      p.cancelScheduledValues(t);
      p.setTargetAtTime(0, t, Math.max(0.02, fade / 3));
      for (const s of d.srcs) s.stop(t + fade * 2 + 0.1);
    }
    d.srcs[0].onended = () => d.g.disconnect();
  }

  /** Free decoded music that is not needed in the coming minutes. */
  keepOnly(names) {
    const keep = new Set(names.flatMap((n) => [`mus_${n}`, `mus_${n}_hot`]));
    for (const n of [...this.bank.files.keys()]) if (n.startsWith('mus_') && !keep.has(n) && this.deck?.name !== n.slice(4).replace('_hot', '')) this.bank.drop(n);
  }
}
