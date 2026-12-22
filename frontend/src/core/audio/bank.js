/**
 * SOUND FILES
 * All sounds and music are made offline (see /sound) and shipped as MP3: packs with many short sounds one after
 * another, and one file per loop. Decoding happens without an AudioContext, so sounds are ready before the first
 * tap switches sound on. Every decoder shifts MP3s a little differently; a click at a known place in each pack
 * tells by how much.
 */
import MAN from '../../assets/snd/snd.json';

const URLS = import.meta.glob('../../assets/snd/*.mp3', { eager: true, query: '?url&no-inline', import: 'default' });
const OAC = () => globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;

export const MANIFEST = MAN;

export class SoundBank {
  /** `rate`: samples per second to keep in memory (phones: less than a file has). */
  constructor(rate = 44100) {
    this.rate = rate;
    this.files = new Map(); // file name -> {buf, shift, wait, tries, retryAt}
    this.shift = 0.025; // seconds this browser's decoder puts in front
    this.queue = []; // [priority, name, done]
    this.busy = 0;
    this.last = Promise.resolve(); // one decode at a time: they need a lot of memory
    this.missing = new Set(); // could not be loaded so far (without the music: the engine keeps asking for what it wants to play)
    globalThis.addEventListener?.('online', () => this._again());
    globalThis.document?.addEventListener?.('visibilitychange', () => { if (!document.hidden) this._again(); }); // (phones cut off the downloads of an app you leave)
  }

  /** The connection works (again): ask at once for everything that is missing. */
  _again() { for (const n of [...this.missing]) this.load(n, 4, true); }

  /** The decoded file if it is there. */
  get(name) { return this.files.get(name)?.buf ?? null; }

  /** Seconds between a time in the list and that sound in the decoded file. */
  offset(name) { return this.files.get(name)?.shift ?? this.shift; }

  /** Load a file (0 = most urgent). Resolves to its buffer, or null if it could not be loaded this time. `now`: even if it failed a moment ago. */
  load(name, priority = 5, now = false) {
    let f = this.files.get(name);
    if (f?.buf) return Promise.resolve(f.buf);
    if (f?.wait) return f.wait;
    if (f && !now && f.retryAt > performance.now()) return Promise.resolve(null);
    f ??= { buf: null, shift: null, wait: null, tries: 0, retryAt: 0 };
    this.files.set(name, f);
    f.wait = new Promise((done) => {
      let i = this.queue.length;
      while (i > 0 && this.queue[i - 1][0] > priority) i--;
      this.queue.splice(i, 0, [priority, name, done]);
    });
    this._pump();
    return f.wait;
  }

  /** Let go of a decoded file (it comes back quickly: the download stays in the cache). */
  drop(name) { const f = this.files.get(name); if (f?.buf) this.files.delete(name); }

  /** Bytes of decoded sound in memory. */
  get bytes() { let n = 0; for (const f of this.files.values()) if (f.buf) n += f.buf.length * f.buf.numberOfChannels * 4; return n; }

  _pump() {
    while (this.busy < 2 && this.queue.length) {
      const [, name, done] = this.queue.shift();
      this.busy++;
      this._fetch(name).then(done, () => done(null)).finally(() => { this.busy--; this._pump(); });
    }
  }

  async _fetch(name) {
    const f = this.files.get(name);
    try {
      const src = URLS[`../../assets/snd/${name}.mp3`];
      if (!src || !OAC()) throw new Error('not available');
      const res = await fetch(src);
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.arrayBuffer();
      const turn = this.last.then(() => this._decode(data));
      this.last = turn.catch(() => {});
      f.buf = await turn;
      if (MAN.packs[name]) f.shift = this.shift = mark(f.buf);
      f.wait = null; f.tries = 0;
      this.missing.delete(name);
      if (this.missing.size && navigator.onLine !== false) this._again();
      return f.buf;
    } catch (e) {
      f.wait = null;
      f.retryAt = performance.now() + Math.min(30000, 1500 * 2 ** ++f.tries); // offline? asked for again later
      if (f.tries === 1) console.warn('[sound]', name, e.message);
      if (!name.startsWith('mus_')) this.missing.add(name);
      return null;
    }
  }

  _decode(data) {
    const C = OAC();
    let c;
    try { c = new C(1, 1, this.rate); } catch { c = new C(1, 1, 44100); }
    return new Promise((ok, no) => { c.decodeAudioData(data, ok, no)?.catch?.(no); }); // (older Safari has no promise)
  }
}

/** Where the click at the start of a pack ended up, minus where it was put. */
function mark(buf) {
  const d = buf.getChannelData(0), n = Math.min(d.length, Math.round(buf.sampleRate * 0.11));
  let k = 0;
  for (let i = 1; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[k])) k = i;
  return Math.max(-0.01, Math.min(0.06, k / buf.sampleRate - MAN.mark));
}
