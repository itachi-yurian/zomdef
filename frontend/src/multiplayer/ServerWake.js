import { backendUrl } from './SocketClient.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The free game server sleeps when nobody has played for a while, and the first request wakes it
 * (30–60 seconds). This pings /health as soon as the page opens, so the server is usually awake by the
 * time a name is typed, and lets the menu say what is happening instead of failing to connect.
 * States: unknown → checking → (waking, if slow) → ready | failed.
 */
export class ServerWake {
  constructor() {
    this.state = 'unknown';
    this.listeners = new Set();
    this._p = null;
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  _set(s) {
    if (s === this.state) return;
    this.state = s;
    for (const fn of this.listeners) fn(s);
  }

  /** Resolves true once the server answers (tries for up to `maxMs`). One wake at a time. */
  wake(maxMs = 100000) {
    if (this.state === 'ready') return Promise.resolve(true);
    if (this._p) return this._p;
    const t0 = Date.now();
    this._set('checking');
    const slow = setTimeout(() => { if (this.state === 'checking') this._set('waking'); }, 1500);
    this._p = (async () => {
      let ok = false;
      while (Date.now() - t0 < maxMs) {
        try {
          const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 25000);
          const r = await fetch(`${backendUrl()}/health`, { cache: 'no-store', signal: ctl.signal });
          clearTimeout(to);
          if (r.ok) { ok = true; break; }
        } catch { /* asleep, booting or offline: try again */ }
        if (!navigator.onLine) break;
        await sleep(2500);
      }
      clearTimeout(slow);
      this._p = null;
      this._set(ok ? 'ready' : 'failed');
      return ok;
    })();
    return this._p;
  }

  /** The server may have gone back to sleep since it last answered. */
  reset() { if (!this._p) this.state = 'unknown'; }
}
