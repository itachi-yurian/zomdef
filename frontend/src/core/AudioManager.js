import { Music } from './Music.js';

/**
 * Procedural sound effects (WebAudio synth) — no audio files, so nothing can be missing.
 * The context is created/resumed from a user gesture (browser autoplay policy).
 */
export class AudioManager {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.master = null;
    this.last = new Map(); // per-sound throttle
    this.music = null; // background music, once the context exists
    this._track = null; // the track the game wants ('calm' | 'battle' | 'boss' | null)
    this._unlock = () => this.unlock();
    window.addEventListener('pointerdown', this._unlock, { once: false, passive: true });
    window.addEventListener('keydown', this._unlock, { passive: true });
    // no sound (and no battery use) while the app is in the background
    this._vis = () => { if (!this.ctx) return; if (document.hidden) this.ctx.suspend?.(); else this.ctx.resume?.(); };
    document.addEventListener('visibilitychange', this._vis);
  }

  destroy() {
    window.removeEventListener('pointerdown', this._unlock);
    window.removeEventListener('keydown', this._unlock);
    document.removeEventListener('visibilitychange', this._vis);
    this.ctx?.close?.();
    this.ctx = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._volume = -1;
      this._prerender();
      try { this.music = new Music(this.ctx); this.music.want(this._track); this.updateMusic(); } catch { this.music = null; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  /**
   * Renders every effect once into an AudioBuffer (offline, off the main thread). Playing one is then a
   * single buffer node instead of building 2–6 oscillator/filter/gain nodes per sound, which matters on
   * phones when shots, hits and turrets fire many times a second. Until a buffer is ready the effect is
   * synthesised live as before.
   */
  _prerender() {
    this.buffers = new Map();
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return;
    const rate = this.ctx.sampleRate;
    for (const [name, f] of Object.entries(SOUNDS)) {
      // dry run: how long is this effect?
      let end = 0;
      const probe = { _tone: (fq, dur, o = {}) => { end = Math.max(end, (o.delay ?? 0) + dur); }, _noise: (dur, o = {}) => { end = Math.max(end, (o.delay ?? 0) + dur); } };
      f(probe);
      try {
        const off = new OAC(1, Math.ceil((end + 0.05) * rate), rate);
        const voice = { ctx: off, master: off.destination, noiseBuf: this.noiseBuf, _tone: this._tone, _noise: this._noise };
        f(voice);
        const done = (buf) => { if (buf) this.buffers.set(name, buf); };
        const p = off.startRendering();
        if (p?.then) p.then(done, () => {});
        else off.oncomplete = (e) => done(e.renderedBuffer); // older Safari
      } catch { /* keep live synthesis for this one */ }
    }
  }

  /** Which music should play: 'calm' between waves, 'battle' during one, 'boss' on a boss wave, null for none. */
  setTrack(name) {
    if (name === this._track) return;
    this._track = name;
    this.music?.want(name);
  }

  /** Applies the music settings (cheap: call every frame). */
  updateMusic() {
    if (!this.music) return;
    const s = this.settings, on = s.music !== false && s.sound !== false;
    const v = on ? 0.55 * Math.max(0, Math.min(1, s.volume ?? 1)) * Math.max(0, Math.min(1, s.musicVolume ?? 0.6)) : 0;
    this.music.setLevel(v);
  }

  get enabled() { return this.settings.sound !== false && this.ctx && this.ctx.state === 'running'; }

  _tone(freq, dur, { type = 'square', vol = 0.3, slide = 0, delay = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  _noise(dur, { vol = 0.3, freq = 1800, delay = 0, type = 'lowpass', to = 0, q = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = type; f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); // filter sweep (explosions darken as they fade)
    if (q) f.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t); s.stop(t + dur + 0.02);
  }

  /**
   * Play a named effect. Spammy sounds are throttled per name (GAPS, seconds).
   * `vol` 0..1 (quieter for things further away or done by others), `rate` playback speed (pitch variety).
   */
  play(name, opts) {
    if (!this.enabled) return;
    const vol = Math.max(0, Math.min(1, this.settings.volume ?? 1));
    if (vol === 0) return;
    if (vol !== this._volume) { this.master.gain.value = 0.35 * vol; this._volume = vol; }
    const now = this.ctx.currentTime;
    const gap = GAPS[name] ?? 0.03;
    if (now - (this.last.get(name) ?? -1) < gap) return;
    this.last.set(name, now);
    const buf = this.buffers?.get(name);
    if (buf) {
      const s = this.ctx.createBufferSource();
      s.buffer = buf;
      if (opts?.rate) s.playbackRate.value = opts.rate;
      if (opts?.vol !== undefined && opts.vol < 0.999) {
        const g = this.ctx.createGain();
        g.gain.value = Math.max(0, opts.vol);
        s.connect(g).connect(this.master);
      } else s.connect(this.master);
      s.start();
      return;
    }
    const f = SOUNDS[name];
    if (f) f(this);
  }
}

const GAPS = {
  shot: 0.04, hit: 0.05, zdie: 0.06, swing: 0.1, gather: 0.08, hurt: 0.2, spark: 0.06, boom: 0.08, frost: 0.4,
  shot_pistol: 0.03, shot_shotgun: 0.05, shot_rifle: 0.03, shot_smg: 0.035, shot_sniper: 0.05, shot_bow: 0.05, shot_flame: 0.1, shot_rocket: 0.1, throw: 0.1,
  hitme: 0.035, crit: 0.05, kill: 0.04, empty: 0.2, reload: 0.3, reloaded: 0.3, dash: 0.2, combo: 0.12, combo2: 0.3, thwack: 0.05,
};
/** Gunshot sound for each weapon (the rest use 'shot' / 'swing'). */
export const SHOT_SOUND = {
  pistol: 'shot_pistol', shotgun: 'shot_shotgun', assault_rifle: 'shot_rifle', smg: 'shot_smg', sniper_rifle: 'shot_sniper',
  crossbow: 'shot_bow', flamethrower: 'shot_flame', rocket_launcher: 'shot_rocket', grenade: 'throw',
};
const SOUNDS = {
  shot: (a) => { a._noise(0.09, { vol: 0.22, freq: 3200 }); a._tone(210, 0.08, { type: 'sawtooth', vol: 0.12, slide: -120 }); },
  // ---- one voice per gun: a crack (noise) over a body (tone), sized to the weapon ----
  shot_pistol: (a) => {
    a._noise(0.07, { vol: 0.26, freq: 3600 });
    a._tone(260, 0.07, { type: 'sawtooth', vol: 0.11, slide: -160 });
    a._tone(118, 0.07, { type: 'sine', vol: 0.16, slide: -50 });
  },
  shot_shotgun: (a) => { // a fat boom, then the pump racks
    a._noise(0.05, { vol: 0.3, freq: 4200, type: 'highpass' });
    a._noise(0.26, { vol: 0.5, freq: 2200, to: 380 });
    a._tone(88, 0.24, { type: 'sine', vol: 0.4, slide: -40 });
    a._noise(0.03, { vol: 0.1, freq: 2600, type: 'bandpass', q: 3, delay: 0.3 });
    a._noise(0.03, { vol: 0.1, freq: 1900, type: 'bandpass', q: 3, delay: 0.4 });
  },
  shot_rifle: (a) => {
    a._noise(0.06, { vol: 0.26, freq: 4200, type: 'bandpass', q: 0.7 });
    a._tone(180, 0.06, { type: 'sawtooth', vol: 0.1, slide: -100 });
    a._tone(92, 0.07, { type: 'sine', vol: 0.14, slide: -30 });
  },
  shot_smg: (a) => {
    a._noise(0.045, { vol: 0.2, freq: 4800 });
    a._tone(300, 0.04, { type: 'square', vol: 0.05, slide: -180 });
    a._tone(130, 0.045, { type: 'sine', vol: 0.1, slide: -40 });
  },
  shot_sniper: (a) => { // a sharp crack, a heavy boom and a long echo
    a._noise(0.04, { vol: 0.38, freq: 5000, type: 'highpass' });
    a._noise(0.5, { vol: 0.36, freq: 1800, to: 200 });
    a._tone(70, 0.42, { type: 'sine', vol: 0.42, slide: -30 });
    a._noise(0.6, { vol: 0.07, freq: 600, type: 'bandpass', q: 0.5, delay: 0.09 });
  },
  shot_bow: (a) => { // string twang
    a._tone(180, 0.18, { type: 'triangle', vol: 0.2, slide: 70 });
    a._tone(362, 0.12, { type: 'sine', vol: 0.07 });
    a._noise(0.08, { vol: 0.08, freq: 1500, type: 'bandpass', q: 1 });
  },
  shot_flame: (a) => {
    a._noise(0.16, { vol: 0.16, freq: 700, to: 1500, type: 'bandpass', q: 0.6 });
    a._tone(70, 0.12, { type: 'sine', vol: 0.06 });
  },
  shot_rocket: (a) => { // ignition and a rising whoosh
    a._noise(0.06, { vol: 0.25, freq: 3000, type: 'highpass' });
    a._noise(0.5, { vol: 0.3, freq: 900, to: 3000, type: 'bandpass', q: 0.8 });
    a._tone(120, 0.35, { type: 'sawtooth', vol: 0.07, slide: 120 });
    a._tone(60, 0.3, { type: 'sine', vol: 0.3, slide: -20 });
  },
  throw: (a) => { a._tone(520, 0.12, { type: 'sine', vol: 0.08, slide: -260 }); a._noise(0.12, { vol: 0.09, freq: 1200, type: 'bandpass', q: 1 }); },
  // ---- your hits and kills ----
  hitme: (a) => { // crisp tick on top of a small thud
    a._tone(1900, 0.03, { type: 'square', vol: 0.06 });
    a._noise(0.03, { vol: 0.16, freq: 3000, type: 'bandpass', q: 1.5 });
    a._tone(160, 0.07, { type: 'sine', vol: 0.2, slide: -80 });
  },
  crit: (a) => {
    a._noise(0.04, { vol: 0.18, freq: 4000, type: 'highpass' });
    a._tone(2093, 0.12, { type: 'triangle', vol: 0.13 });
    a._tone(3136, 0.1, { type: 'sine', vol: 0.07, delay: 0.02 });
    a._tone(150, 0.1, { type: 'sine', vol: 0.22, slide: -80 });
  },
  kill: (a) => { // a wet crunch and a little ding
    a._noise(0.13, { vol: 0.24, freq: 1100, to: 300, type: 'bandpass', q: 1.6 });
    a._tone(110, 0.16, { type: 'sine', vol: 0.26, slide: -60 });
    a._tone(1568, 0.1, { type: 'triangle', vol: 0.07, delay: 0.03 });
    a._tone(2349, 0.13, { type: 'triangle', vol: 0.05, delay: 0.07 });
  },
  thwack: (a) => { a._noise(0.06, { vol: 0.26, freq: 1400, type: 'bandpass', q: 1 }); a._tone(140, 0.1, { type: 'sine', vol: 0.26, slide: -70 }); },
  empty: (a) => { a._tone(2400, 0.02, { type: 'square', vol: 0.12 }); a._tone(900, 0.03, { type: 'square', vol: 0.1, delay: 0.03 }); },
  reload: (a) => {
    a._noise(0.05, { vol: 0.3, freq: 2500, type: 'bandpass', q: 2 });
    a._tone(600, 0.03, { type: 'square', vol: 0.09, delay: 0.06 });
    a._noise(0.06, { vol: 0.26, freq: 1800, type: 'bandpass', q: 2, delay: 0.12 });
  },
  reloaded: (a) => {
    a._tone(1400, 0.025, { type: 'square', vol: 0.1 });
    a._noise(0.04, { vol: 0.28, freq: 3000, type: 'bandpass', q: 2, delay: 0.05 });
    a._tone(900, 0.035, { type: 'square', vol: 0.1, delay: 0.07 });
  },
  dash: (a) => { a._noise(0.2, { vol: 0.22, freq: 500, to: 2400, type: 'bandpass', q: 0.9 }); a._tone(220, 0.12, { type: 'sine', vol: 0.05, slide: 300 }); },
  combo: (a) => { [784, 988].forEach((f, i) => a._tone(f, 0.08, { type: 'triangle', vol: 0.1, delay: i * 0.05 })); },
  combo2: (a) => { [659, 784, 988, 1319].forEach((f, i) => a._tone(f, 0.12, { type: 'square', vol: 0.09, delay: i * 0.06 })); a._noise(0.3, { vol: 0.05, freq: 6000, type: 'highpass', delay: 0.18 }); },
  swing: (a) => a._noise(0.12, { vol: 0.12, freq: 900 }),
  hit: (a) => { // a sharp crack on top of a meaty thud
    a._noise(0.035, { vol: 0.16, freq: 2600, type: 'bandpass', q: 1.2 });
    a._tone(170, 0.08, { type: 'sine', vol: 0.2, slide: -90 });
    a._tone(320, 0.04, { type: 'square', vol: 0.05, slide: -160 });
  },
  zdie: (a) => { // squelch and a dying groan
    a._noise(0.14, { vol: 0.18, freq: 900, type: 'bandpass', to: 300, q: 2 });
    a._tone(150, 0.24, { type: 'sawtooth', vol: 0.12, slide: -100 });
    a._tone(75, 0.2, { type: 'sine', vol: 0.16, slide: -30, delay: 0.02 });
  },
  hurt: (a) => a._tone(300, 0.18, { type: 'triangle', vol: 0.25, slide: -180 }),
  gather: (a) => a._tone(520, 0.07, { type: 'triangle', vol: 0.16, slide: 160 }),
  build: (a) => { a._tone(330, 0.07, { type: 'square', vol: 0.15 }); a._tone(495, 0.1, { type: 'square', vol: 0.15, delay: 0.07 }); },
  upgrade: (a) => { [392, 523, 659].forEach((f, i) => a._tone(f, 0.12, { type: 'triangle', vol: 0.2, delay: i * 0.07 })); },
  error: (a) => a._tone(130, 0.16, { type: 'square', vol: 0.14, slide: -40 }),
  click: (a) => a._tone(700, 0.04, { type: 'square', vol: 0.08 }),
  boom: (a) => { // crack, a fireball that darkens as it fades, a sub-bass thump and falling debris
    a._noise(0.06, { vol: 0.35, freq: 3000, type: 'highpass' });
    a._noise(0.8, { vol: 0.6, freq: 2400, to: 160 });
    a._tone(80, 0.55, { type: 'sine', vol: 0.5, slide: -45 });
    a._tone(48, 0.7, { type: 'sine', vol: 0.3, slide: -18, delay: 0.03 });
    a._noise(0.35, { vol: 0.12, freq: 5000, type: 'bandpass', q: 0.8, delay: 0.32 });
  },
  slam: (a) => {
    a._noise(0.5, { vol: 0.45, freq: 900, to: 120 });
    a._tone(62, 0.45, { type: 'sine', vol: 0.5, slide: -26 });
    a._tone(124, 0.12, { type: 'square', vol: 0.08, slide: -60 });
  },
  frost: (a) => { [1568, 2093, 2637].forEach((f, i) => a._tone(f, 0.25, { type: 'sine', vol: 0.06, delay: i * 0.05 })); a._noise(0.3, { vol: 0.06, freq: 6000, type: 'highpass' }); },
  roar: (a) => { // a big boss shows up
    for (const [f, d] of [[98, 0], [104, 0.01], [147, 0.02]]) a._tone(f, 1.1, { type: 'sawtooth', vol: 0.16, slide: -45, delay: d });
    a._noise(1, { vol: 0.3, freq: 1400, to: 200, type: 'bandpass', q: 0.9 });
    a._tone(41, 1.2, { type: 'sine', vol: 0.4, slide: -8 });
  },
  wave: (a) => { a._tone(196, 0.5, { type: 'sawtooth', vol: 0.2 }); a._tone(147, 0.7, { type: 'sawtooth', vol: 0.2, delay: 0.25 }); },
  boss: (a) => { for (let i = 0; i < 3; i++) a._tone(110 - i * 12, 0.5, { type: 'sawtooth', vol: 0.25, delay: i * 0.35 }); },
  clear: (a) => { [523, 659, 784, 1047].forEach((f, i) => a._tone(f, 0.14, { type: 'triangle', vol: 0.2, delay: i * 0.08 })); },
  level: (a) => { [440, 554, 659, 880].forEach((f, i) => a._tone(f, 0.12, { type: 'square', vol: 0.14, delay: i * 0.06 })); },
  down: (a) => a._tone(260, 0.6, { type: 'sawtooth', vol: 0.25, slide: -200 }),
  revive: (a) => { [330, 440, 554].forEach((f, i) => a._tone(f, 0.12, { type: 'triangle', vol: 0.22, delay: i * 0.08 })); },
  pickup: (a) => { a._tone(880, 0.06, { type: 'triangle', vol: 0.16 }); a._tone(1175, 0.09, { type: 'triangle', vol: 0.16, delay: 0.06 }); },
  tick: (a) => a._tone(880, 0.06, { type: 'square', vol: 0.1 }),
  tickHi: (a) => { a._tone(1320, 0.12, { type: 'square', vol: 0.16 }); a._tone(660, 0.12, { type: 'triangle', vol: 0.12 }); },
  win: (a) => { [523, 659, 784, 1047, 1319].forEach((f, i) => a._tone(f, 0.2, { type: 'triangle', vol: 0.22, delay: i * 0.12 })); },
  lose: (a) => { [392, 330, 262, 196].forEach((f, i) => a._tone(f, 0.3, { type: 'sawtooth', vol: 0.2, delay: i * 0.18 })); },
};
