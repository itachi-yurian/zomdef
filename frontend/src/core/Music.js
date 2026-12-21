/**
 * Background music, synthesised (no audio files). Each track is rendered once into a looping
 * AudioBuffer with an OfflineAudioContext, so playing it costs nothing per note on the main thread.
 * Tracks: calm (building between waves), battle (a wave attacks), boss (a boss wave) and bigboss
 * (every 10th wave: a slower, heavier theme with choir, war drums and brass), crossfaded.
 */
const OAC = typeof window !== 'undefined' ? window.OfflineAudioContext || window.webkitOfflineAudioContext : null;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// chords as MIDI notes, two bars each (8 bars a loop)
const TRACKS = {
  calm: { bpm: 88, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]] }, // Am F C G
  battle: { bpm: 128, chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]] }, // Am F G E
  boss: { bpm: 136, chords: [[50, 53, 57], [51, 55, 58], [50, 53, 57], [49, 53, 56]] }, // Dm Eb Dm Db
  bigboss: { bpm: 100, chords: [[45, 48, 52], [46, 50, 53], [43, 46, 50], [44, 48, 51]] }, // Am Bb Gm Ab: an epic half-time theme for the big bosses
};
export const TRACK_NAMES = Object.keys(TRACKS);

/** One synth "studio" on an offline context. */
function studio(off) {
  const len = off.sampleRate;
  const noise = off.createBuffer(1, len, off.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const out = off.createGain();
  out.connect(off.destination);
  return {
    tone(t, midi, dur, { type = 'triangle', vol = 0.1, attack = 0.005, cutoff = 0, slide = 0 } = {}) {
      const o = off.createOscillator(), g = off.createGain();
      o.type = type;
      o.frequency.setValueAtTime(hz(midi), t);
      if (slide) o.frequency.exponentialRampToValueAtTime(hz(midi + slide), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.01));
      let node = o.connect(g);
      if (cutoff) { const f = off.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 2; node = g.connect(f); }
      node.connect(out);
      o.start(t); o.stop(t + dur + 0.05);
    },
    hit(t, dur, { vol = 0.1, freq = 6000, type = 'highpass' } = {}) {
      const s = off.createBufferSource(), f = off.createBiquadFilter(), g = off.createGain();
      s.buffer = noise;
      f.type = type; f.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f).connect(g).connect(out);
      s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
    },
    kick(t, vol = 0.5) {
      const o = off.createOscillator(), g = off.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g).connect(out);
      o.start(t); o.stop(t + 0.35);
    },
  };
}

/** Writes the notes of one 8-bar loop. */
function compose(name, S, beat) {
  const { chords } = TRACKS[name];
  const bar = beat * 4, s16 = beat / 4;
  for (let b = 0; b < 8; b++) {
    const ch = chords[b >> 1], t0 = b * bar, root = ch[0], second = b & 1, late = b >= 4;
    if (name === 'calm') {
      if (!second) for (const n of ch) S.tone(t0, n, bar * 2, { type: 'triangle', vol: 0.035, attack: 0.6 }); // pad
      const arp = late ? [0, 2, 1, 2, 0, 2, 1, 3] : [0, 1, 2, 1, 0, 1, 2, 1];
      arp.forEach((k, i) => S.tone(t0 + i * beat / 2, (k === 3 ? ch[0] + 12 : ch[k]) + 12, 0.45, { type: 'sine', vol: 0.06 })); // pluck
      S.tone(t0, root - 12, beat * 1.6, { type: 'triangle', vol: 0.12 });
      S.tone(t0 + beat * 2, root - 12, beat * 1.2, { type: 'triangle', vol: 0.1 });
      S.kick(t0, 0.22); S.kick(t0 + beat * 2, 0.16);
      for (let i = 0; i < 4; i++) S.hit(t0 + i * beat + beat / 2, 0.04, { vol: 0.025, freq: 7000 });
      if (late && second) S.tone(t0 + beat * 3, ch[2] + 24, 0.8, { type: 'sine', vol: 0.03 }); // a little chime
      continue;
    }
    if (name === 'bigboss') { bigBoss(S, ch, t0, beat, s16, b, second); continue; }
    const boss = name === 'boss';
    // drums: four on the floor, snare on 2 and 4, 16th hats
    for (let i = 0; i < 4; i++) S.kick(t0 + i * beat, boss ? 0.55 : 0.48);
    for (const i of [1, 3]) { S.hit(t0 + i * beat, 0.18, { vol: 0.22, freq: 1800, type: 'bandpass' }); S.tone(t0 + i * beat, 55, 0.08, { type: 'triangle', vol: 0.08, slide: -12 }); }
    for (let i = 0; i < 16; i++) S.hit(t0 + i * s16, 0.035, { vol: i % 2 ? 0.025 : 0.045, freq: 7500 });
    if (b === 0) S.hit(t0, 1.6, { vol: 0.12, freq: 5000 }); // crash at the top of the loop
    // driving bass in 8ths with octave jumps (phone speakers cannot play the low notes alone)
    const bass = boss ? [0, 0, 0, 12, 0, 0, 1, 0] : [0, 0, 12, 0, 0, 12, 0, 12];
    bass.forEach((k, i) => S.tone(t0 + i * beat / 2, root - 12 + k, s16 * 1.8, { type: 'sawtooth', vol: 0.11, cutoff: boss ? 600 : 800 }));
    // stabs on the offbeats
    for (const i of [1, 5]) for (const n of ch) S.tone(t0 + i * beat / 2, n + 12, 0.12, { type: 'sawtooth', vol: 0.028, cutoff: 2000 });
    if (boss) { // a menacing two-note alarm and toms
      S.tone(t0, root + 24, beat * 1.8, { type: 'square', vol: 0.03, cutoff: 1600 });
      S.tone(t0 + beat * 2, root + 25, beat * 1.8, { type: 'square', vol: 0.03, cutoff: 1600 });
      if (second) [0, 1, 2].forEach((i) => S.tone(t0 + beat * 3 + i * s16 * 1.33, 45 - i * 3, 0.2, { type: 'sine', vol: 0.18, slide: -5 }));
    } else if (late) { // a lead riff in the second half
      const riff = [0, 2, 1, 2, 0, 2, 1, 0];
      riff.forEach((k, i) => S.tone(t0 + i * beat / 2, ch[k] + 24, 0.16, { type: 'square', vol: 0.025, cutoff: 3000 }));
    }
    if (b === 7) for (let i = 0; i < 4; i++) S.hit(t0 + beat * 3 + i * s16, 0.1, { vol: 0.12 + i * 0.03, freq: 1800, type: 'bandpass' }); // fill into the loop
  }
}

/** One bar of the big boss theme: choir pad, war drums, low brass and a rising lead in the second half. */
function bigBoss(S, ch, t0, beat, s16, b, second) {
  const root = ch[0], late = b >= 4;
  if (!second) for (const n of [...ch, ch[0] + 12]) for (const det of [-0.08, 0.08]) S.tone(t0, n + det, beat * 8, { type: 'sawtooth', vol: 0.014, attack: 0.5, cutoff: 1300 }); // "choir"
  // war drums: big hits on 1 and the "and" of 2, a snare-ish crack on 3, a tom roll at the end of each pair
  for (const i of [0, 1.5]) { S.kick(t0 + i * beat, 0.6); S.tone(t0 + i * beat, 38, 0.5, { type: 'sine', vol: 0.22, slide: -6 }); }
  S.hit(t0 + 2 * beat, 0.3, { vol: 0.24, freq: 1200, type: 'bandpass' });
  S.tone(t0 + 2 * beat, 50, 0.2, { type: 'triangle', vol: 0.12, slide: -10 });
  if (second) for (let i = 0; i < 6; i++) S.tone(t0 + 3 * beat + i * s16 * 0.67, 48 - i * 2, 0.18, { type: 'sine', vol: 0.16 + i * 0.02, slide: -5 });
  for (let i = 0; i < 8; i++) S.hit(t0 + i * beat / 2, 0.05, { vol: i % 2 ? 0.02 : 0.035, freq: 8000 });
  // low brass: root, fifth, octave stabs
  [[0, 0], [1.5, 7], [3, 12]].forEach(([at, k]) => S.tone(t0 + at * beat, root - 12 + k, beat * 1.3, { type: 'sawtooth', vol: 0.09, attack: 0.04, cutoff: 700 }));
  if (late) { // a heroic lead climbing over the chords
    const line = second ? [ch[2] + 12, ch[1] + 12, ch[0] + 24, ch[2] + 12] : [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[0] + 24];
    line.forEach((n, i) => S.tone(t0 + i * beat, n, beat * 0.9, { type: 'square', vol: 0.03, attack: 0.02, cutoff: 2400 }));
  }
  if (b === 0) S.hit(t0, 2.4, { vol: 0.14, freq: 4000 }); // a gong-like crash at the top
}

/** Renders one track into a seamlessly looping buffer of `ctx` (the tail of the last notes wraps to the start). */
export async function renderTrack(ctx, name) {
  if (!OAC) return null;
  const rate = Math.min(ctx.sampleRate, 24000) | 0; // phone speakers: half rate is plenty and halves the work
  const beat = 60 / TRACKS[name].bpm, loop = beat * 32, tail = 2;
  const n = Math.ceil(loop * rate), m = Math.ceil((loop + tail) * rate);
  const off = new OAC(1, m, rate);
  compose(name, studio(off), beat);
  const rendered = await new Promise((resolve, reject) => {
    const p = off.startRendering();
    if (p?.then) p.then(resolve, reject);
    else off.oncomplete = (e) => resolve(e.renderedBuffer); // older Safari
  });
  const src = rendered.getChannelData(0);
  const buf = ctx.createBuffer(1, n, rate), dst = buf.getChannelData(0);
  dst.set(src.subarray(0, n));
  for (let i = n; i < m; i++) dst[i - n] += src[i];
  // even loudness across tracks (calm is sparse, battle is dense), never clipping
  let pk = 0, ss = 0;
  for (let i = 0; i < n; i++) { const v = Math.abs(dst[i]); if (v > pk) pk = v; ss += v * v; }
  const rms = Math.sqrt(ss / n), k = rms > 0 ? Math.min(0.065 / rms, 0.9 / pk) : 1;
  for (let i = 0; i < n; i++) dst[i] *= k;
  return buf;
}

/** Plays the tracks: `want(name)` crossfades to a track (or silence with null). */
export class Music {
  constructor(ctx) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(ctx.destination);
    this.buffers = new Map();
    this.wanted = null;
    this.playing = null; // { name, src, gain }
    this.level = -1;
    this._render();
  }

  async _render() {
    for (const name of TRACK_NAMES) { // one at a time, calm first: no burst of work at start-up
      try { const b = await renderTrack(this.ctx, name); if (b) this.buffers.set(name, b); } catch { /* no music for this one */ }
      if (this.ctx.state === 'closed') return;
      if (this.wanted === name && this.playing?.name !== name) this._switch();
    }
  }

  /** Overall music level (0 mutes); applied smoothly. */
  setLevel(v) {
    if (Math.abs(v - this.level) < 0.001) return;
    this.level = v;
    this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.15);
  }

  want(name) {
    if (name === this.wanted) return;
    this.wanted = name;
    this._switch();
  }

  _switch() {
    const c = this.ctx, now = c.currentTime, name = this.wanted;
    const buf = name ? this.buffers.get(name) : null;
    if (name && !buf) return; // still rendering: switch when it is ready
    const fade = name === 'calm' || !name ? 2 : 0.7;
    if (this.playing) {
      const { src, gain } = this.playing;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + fade);
      src.stop(now + fade + 0.05);
      this.playing = null;
    }
    if (!buf) return;
    const src = c.createBufferSource(), gain = c.createGain();
    src.buffer = buf; src.loop = true;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + fade);
    src.connect(gain).connect(this.out);
    src.start(now);
    this.playing = { name, src, gain };
  }
}
