import { io as ioc } from 'socket.io-client';
import { FAIR_RULES, PACKING, Unpacker } from '@zd/shared';
import { createGameServer } from '../src/server.js';

export async function startServer(overrides = {}) {
  const server = createGameServer({ port: 0, host: '127.0.0.1', corsOrigins: ['*'], reconnectGraceMs: 400, ...overrides });
  const port = await server.listen(0, '127.0.0.1');
  server.url = `http://127.0.0.1:${port}`;
  return server;
}

/** Thin test client: records every event and offers promise helpers. Like the page it gets a match packed, and unpacks it (with OLD_PAGE=1: written out, like a page from before 0.9.1). */
export class TestClient {
  constructor(url, auth) {
    this.url = url;
    this.socket = ioc(url, { auth: { rules: FAIR_RULES, pack: process.env.OLD_PAGE ? undefined : PACKING, ...auth }, transports: ['websocket'], forceNew: true, reconnection: false }); // (they have said yes to the rules)
    this.events = [];
    this.session = null;
    this.snapshots = [];
    this.init = null;
    this.room = null;
    this.unpacker = new Unpacker();
    this.socket.onAny((ev, payload, data) => {
      if (ev === 'u' || ev === 'y') { this._unpack(ev, payload, data); return; }
      this.events.push([ev, payload]);
      if (ev === 'session') this.session = payload;
      if (ev === 'match:snapshot') this.snapshots.push(payload);
      if (ev === 'match:init') this.init = payload;
      if (ev === 'room:state') this.room = payload;
    });
  }

  /** What was in it is recorded, and told to whoever waits for it, as if it had come written out. */
  _unpack(ev, payload, data) {
    const tell = (name, p) => { this.events.push([name, p]); if (name === 'match:snapshot') this.snapshots.push(p); for (const fn of this.socket.listeners(name)) fn(p); };
    if (ev === 'y') { const you = this.unpacker.you(payload); if (you) tell('match:you', you); return; }
    const got = this.unpacker.update(payload, data);
    if (got?.events) tell('match:events', got.events);
    if (got) tell('match:snapshot', got.snap);
  }

  static async connect(url, username, extraAuth = {}) {
    const c = new TestClient(url, { username, ...extraAuth });
    await c.ready();
    return c;
  }

  ready() {
    return new Promise((resolve, reject) => {
      if (this.session) return resolve(this);
      this.socket.once('session', () => resolve(this));
      this.socket.once('connect_error', (e) => reject(e));
    });
  }

  call(event, payload) {
    return new Promise((resolve) => this.socket.emit(event, payload, resolve));
  }

  waitFor(event, pred = () => true, timeout = 3000) {
    const seen = this.events.find(([e, p]) => e === event && pred(p));
    if (seen) return Promise.resolve(seen[1]);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeout);
      const h = (p) => {
        if (!pred(p)) return;
        clearTimeout(t);
        this.socket.off(event, h);
        resolve(p);
      };
      this.socket.on(event, h);
    });
  }

  /** Wait for a snapshot received AFTER this call satisfying pred. */
  nextSnapshot(pred = () => true, timeout = 3000) {
    const from = this.snapshots.length;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout waiting for snapshot')), timeout);
      const h = (s) => {
        if (!pred(s)) return;
        clearTimeout(t);
        this.socket.off('match:snapshot', h);
        resolve(s);
      };
      this.socket.on('match:snapshot', h);
      // also consider snapshots that raced in
      for (const s of this.snapshots.slice(from)) h(s);
    });
  }

  me(snap) { return snap.p.find((r) => r[0] === this.session.id); }
  close() { this.socket.close(); }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Two clients in a started coop match. */
export async function startedMatch(server, mode = 'coop') {
  const a = await TestClient.connect(server.url, 'Alice');
  const b = await TestClient.connect(server.url, 'Bobby');
  const created = await a.call('lobby:create', { mode, isPrivate: true });
  await b.call('lobby:join', { code: created.room.code });
  await b.call('lobby:ready', { ready: true });
  const res = await a.call('lobby:start');
  if (!res.ok) throw new Error('start failed: ' + res.error);
  await a.waitFor('match:init');
  await b.waitFor('match:init');
  return { a, b, code: created.room.code };
}
