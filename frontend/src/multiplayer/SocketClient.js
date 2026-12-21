import { io } from 'socket.io-client';

const STORE_KEY = 'zd.session';

/** Backend URL: explicit build-time setting, else same host on port 3001 (handy for LAN testing). */
export function backendUrl() {
  return import.meta.env.VITE_BACKEND_URL || `${location.protocol}//${location.hostname}:3001`;
}

/**
 * Thin wrapper around socket.io-client:
 *  - persists the private reconnect token (sessionStorage => survives refresh, not shared across tabs)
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
  }

  static stored() {
    try { return JSON.parse(sessionStorage.getItem(STORE_KEY)); } catch { return null; }
  }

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

  /** Connect (or reuse the live connection). Resolves with the session. */
  connect(username, accessToken = null) {
    if (this.socket && this.session && this.username === username && this.accessToken === accessToken && this.socket.connected) return Promise.resolve(this.session);
    // Read the stored token BEFORE tearing anything down: a page refresh must be able to
    // resume the previous session. Only a *different* name starts a fresh identity.
    const stored = SocketClient.stored();
    const sameUser = !!stored && stored.username === username;
    this.disconnect(!sameUser);
    this.username = username;
    this.accessToken = accessToken;
    this._token = sameUser ? stored.token : undefined;

    return new Promise((resolve, reject) => {
      this._setStatus('connecting');
      const socket = io(backendUrl(), {
        // Evaluated again on every reconnect attempt, so the latest token is always used.
        auth: (cb) => cb({ ...(this.accessToken ? { accessToken: this.accessToken, reconnectToken: this._token } : { username: this.username, reconnectToken: this._token, progress: this.progressToken?.() }), challenges: this.challengeToken?.() }),
        transports: ['websocket', 'polling'],
        reconnectionDelay: 500,
        reconnectionDelayMax: 3000,
      });
      this.socket = socket;
      let settled = false;
      socket.on('session', (s) => {
        this.session = s;
        this._token = s.token;
        sessionStorage.setItem(STORE_KEY, JSON.stringify({ username: s.username, token: s.token }));
        this._setStatus('connected');
        this._emit('session', s);
        if (!settled) { settled = true; resolve(s); }
      });
      socket.on('connect_error', (err) => {
        if (!settled && err.message && !/websocket error|xhr poll error|timeout/i.test(err.message)) {
          settled = true;
          this.disconnect(false);
          reject(new Error(err.message));
        } else if (!settled && socket.io._reconnectionAttempts > 2) {
          settled = true;
          this._setStatus('offline');
          reject(new Error('server_unreachable'));
        } else this._setStatus(this.session ? 'reconnecting' : 'connecting');
      });
      socket.on('disconnect', (reason) => {
        this._setStatus(reason === 'io server disconnect' || reason === 'io client disconnect' ? 'offline' : 'reconnecting');
      });
      socket.io.on('reconnect_attempt', () => this._setStatus('reconnecting'));
      for (const ev of ['room:state', 'room:left', 'match:init', 'match:snapshot', 'match:events', 'match:you', 'match:end', 'match:rewards', 'match:playerLeft', 'match:searched', 'match:notice', 'session:replaced', 'progress']) {
        socket.on(ev, (p) => this._emit(ev, p));
      }
      clearInterval(this._pingTimer);
      this._pingTimer = setInterval(() => this._ping(), 2000);
    });
  }

  _ping() {
    if (!this.socket?.connected) return;
    const t = performance.now();
    this.socket.emit('ping:check', t, () => { this.rtt = Math.round(performance.now() - t); });
  }

  disconnect(forgetSession = true) {
    clearInterval(this._pingTimer);
    this.socket?.removeAllListeners();
    this.socket?.io?.removeAllListeners?.();
    this.socket?.disconnect();
    this.socket = null;
    if (forgetSession) { sessionStorage.removeItem(STORE_KEY); this.session = null; }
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
