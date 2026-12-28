import { io } from 'socket.io-client';
import { WORLDS_VERSION, PACKING, Unpacker } from '@zd/shared';
import { isStandalone } from '../pwa/install.js';

const STORE_KEY = 'zd.session';
const KEEP_MS = 10 * 60e3; // the server keeps a place in a lobby that long
const WAIT = { line: 8e3, in: 20e3 }; // ms until nobody answers any more, and until a server that has answered should have let us in

/**
 * Hangs up a connection nobody has answered yet. The network library alone would wait for the answer first, and as long as
 * a WebSocket is on its way the browser lets no other one to the same server go.
 */
const hangUp = (line) => { if (line?.readyState === 'opening') line.transport.close(); };

/** Backend URL: explicit build-time setting, else same host on port 3001 (handy for LAN testing). */
export function backendUrl() {
  return import.meta.env.VITE_BACKEND_URL || `${location.protocol}//${location.hostname}:3001`;
}

/**
 * Thin wrapper around socket.io-client:
 *  - persists the private reconnect token (sessionStorage => survives refresh, not shared across tabs; the
 *    installed app has one window and phones close it at will, so there it is kept a little longer)
 *  - promise based requests with timeouts
 *  - tiny event emitter for the UI
 *  - connection status + round-trip time
 */
export class SocketClient {
  constructor() {
    this.socket = null;
    this.session = null;
    this.status = 'offline'; // offline | connecting | connected | reconnecting
    this.rtt = 0;
    this.handlers = new Map();
    this.username = '';
    this._pingTimer = null;
    this._pending = null; // {key, promise} while connecting
    this.byHttp = false; // how the next connection begins, see _open
    this.unpacker = new Unpacker(); // a match comes packed
    this._askedAt = -Infinity;
  }

  /** Who we were a moment ago: {username, as, token, acc (signed in)}. */
  static stored() {
    try {
      const s = JSON.parse(sessionStorage.getItem(STORE_KEY));
      if (s || !isStandalone()) return s;
      const last = JSON.parse(localStorage.getItem(STORE_KEY));
      return last && Date.now() - last.at < KEEP_MS ? last : null;
    } catch { return null; }
  }

  _store(s) {
    const rec = JSON.stringify({ username: s.username, as: this.username, token: s.token, acc: s.signedIn || undefined, at: Date.now() });
    try { sessionStorage.setItem(STORE_KEY, rec); if (isStandalone()) localStorage.setItem(STORE_KEY, rec); } catch { /* full or forbidden: then a refresh starts anew */ }
  }

  static forget() { try { sessionStorage.removeItem(STORE_KEY); if (isStandalone()) localStorage.removeItem(STORE_KEY); } catch { /* nothing kept */ } }

  get online() { return !!this.socket?.connected && !!this.session; }

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(fn);
    return () => this.handlers.get(event).delete(fn);
  }

  _emit(event, payload) { this.handlers.get(event)?.forEach((fn) => fn(payload)); }

  _setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    this._emit('status', s);
  }

  /**
   * Connect (or reuse the live connection, or the attempt that is under way). Resolves with the session. `username`: the
   * name of a guest; for an account (`accessToken`) its id, as its name may change.
   */
  connect(username, accessToken = null) {
    if (this.online && this.username === username && !!this.accessToken === !!accessToken) {
      this.accessToken = accessToken; // (they are renewed every hour: the newest one is for the next reconnect)
      return Promise.resolve(this.session);
    }
    const key = `${username}|${accessToken ?? ''}`;
    if (this._pending?.key === key) return this._pending.promise;
    // Read the stored token BEFORE tearing anything down: a page refresh must be able to
    // resume the previous session. Only a *different* player starts a fresh identity.
    const stored = SocketClient.stored();
    const sameUser = !!stored && (stored.username === username || stored.as === username || (!!accessToken && !stored.acc)); // (a guest who signs in keeps the place in a lobby)
    this.disconnect(!sameUser);
    this.username = username;
    this.accessToken = accessToken;
    this._token = sameUser ? stored.token : undefined;
    const promise = this._open(), mine = { key, promise };
    this._pending = mine;
    const done = () => { if (this._pending === mine) this._pending = null; };
    promise.then(done, done);
    return promise;
  }

  /**
   * One try. By WebSocket at first; if that comes to nothing (a line can die without a word, and some networks let no
   * WebSocket through), the next one begins with plain HTTP requests and changes to a WebSocket if there is one to be had.
   * Once we are in, the library goes on trying by itself when the line breaks, and takes turns in the same way.
   */
  _open() {
    return new Promise((resolve, reject) => {
      this._setStatus('connecting');
      const socket = io(backendUrl(), {
        // Evaluated again on every reconnect attempt, so the latest token is always used.
        auth: (cb) => cb({ ...(this.accessToken ? { accessToken: this.accessToken } : { username: this.username }), reconnectToken: this._token, progress: this.progressToken?.(), challenges: this.challengeToken?.(), rules: this.rules?.(), blocked: this.blockList?.(), pack: PACKING, maps: 1, worlds: WORLDS_VERSION }), // (maps: for a server from before `worlds`) which worlds this version can draw
        transports: this.byHttp ? ['polling', 'websocket'] : ['websocket', 'polling'],
        timeout: WAIT.line,
        reconnectionDelay: 500,
        reconnectionDelayMax: 3000,
      });
      this.socket = socket;
      let settled = false;
      const fail = (why) => {
        settled = true;
        if (why === 'server_unreachable') this.byHttp = !this.byHttp;
        this.disconnect(false);
        reject(new Error(why));
      };
      this._late = setTimeout(() => fail('server_unreachable'), WAIT.in);
      socket.on('session', (s) => {
        clearTimeout(this._late);
        this.session = s;
        this._token = s.token;
        this._store(s);
        this._setStatus('connected');
        this._emit('session', s);
        if (!settled) { settled = true; resolve(s); }
      });
      socket.on('connect_error', (err) => {
        if (settled) this._setStatus(this.session ? 'reconnecting' : 'connecting');
        else fail(/^[a-z]+_[a-z_]+$/.test(err.message) ? err.message : 'server_unreachable'); // (what the server says, or the network)
      });
      socket.on('disconnect', (reason) => {
        this._setStatus(reason === 'io server disconnect' || reason === 'io client disconnect' ? 'offline' : 'reconnecting');
      });
      socket.io.on('error', () => {
        hangUp(socket.io.engine);
        if (this.socket === socket) socket.io.opts.transports = [...socket.io.opts.transports].reverse(); // (not if we gave it up, see `fail`)
      });
      socket.io.on('reconnect_attempt', () => this._setStatus('reconnecting'));
      socket.onAny((ev, p, data) => { // everything else goes straight to whoever listens
        if (ev === 'u' || ev === 'y') this._unpack(ev, p, data);
        else if (ev !== 'session') this._emit(ev, p);
      });
      clearInterval(this._pingTimer);
      this._pingTimer = setInterval(() => this._ping(), 2000);
    });
  }

  /** A match comes packed, only with what has changed: goes on to whoever listens as if everything had been written out (see shared/net/packing.js). */
  _unpack(ev, p, data) {
    const u = this.unpacker, got = ev === 'u' ? u.update(p, data) : null, you = ev === 'y' ? u.you(p) : null;
    if (u.lost && performance.now() - this._askedAt > 2000) { // (should never happen)
      this._askedAt = performance.now();
      this.socket?.emit('match:again');
    }
    if (you) this._emit('match:you', you);
    if (!got) return;
    try { if (got.events) this._emit('match:events', got.events); } finally { this._emit('match:snapshot', got.snap); }
  }

  /**
   * Back from the background: a phone may have cut the line without telling anybody. No answer within a moment
   * means connecting again right away instead of finding out later.
   */
  check() {
    const s = this.socket;
    if (!s?.connected) return;
    s.timeout(2500).emit('ping:check', 0, (gone) => {
      if (!gone || this.socket !== s) return;
      s.disconnect();
      this._setStatus('reconnecting');
      s.connect();
    });
  }

  _ping() {
    if (!this.socket?.connected || !document.body.classList.contains('in-game')) return; // (only a match shows it)
    const t = performance.now();
    this.socket.emit('ping:check', t, () => { this.rtt = Math.round(performance.now() - t); });
  }

  disconnect(forgetSession = true) {
    clearInterval(this._pingTimer);
    clearTimeout(this._late);
    this._pending = null;
    hangUp(this.socket?.io?.engine);
    this.socket?.removeAllListeners();
    this.socket?.offAny();
    this.socket?.io?.removeAllListeners?.();
    this.socket?.disconnect();
    this.socket = null;
    if (forgetSession) { SocketClient.forget(); this.session = null; }
    this._setStatus('offline');
  }

  /** Request/response with timeout. Always resolves {ok, ...}. */
  request(event, payload) {
    return new Promise((resolve) => {
      if (!this.socket?.connected) return resolve({ ok: false, error: 'offline' });
      const t = setTimeout(() => resolve({ ok: false, error: 'timeout' }), 5000);
      this.socket.emit(event, payload, (res) => { clearTimeout(t); resolve(res ?? { ok: false, error: 'server_error' }); });
    });
  }

  /** Volatile: dropped (not buffered) while disconnected, so stale inputs never replay later. */
  sendInput(cmd) { this.socket?.volatile.emit('game:input', cmd); }
}
