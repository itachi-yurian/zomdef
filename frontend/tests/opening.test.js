import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** A server that only answers when the test says so. `calls`: every connection somebody opened. */
const calls = vi.hoisted(() => []);
vi.mock('socket.io-client', () => ({
  io: (url, opts) => {
    const on = new Map(), io = new Map(), line = { opts, state: 'opening', closed: 0, left: 0 };
    line.tell = (ev, ...m) => on.get(ev)?.(...m);
    line.fail = (text) => { on.get('connect_error')?.(new Error(text)); io.get('error')?.(); }; // (in the order of the real one)
    calls.push(line);
    return {
      on: (ev, fn) => on.set(ev, fn), onAny() {}, offAny() {}, emit() {}, get connected() { return line.state === 'open'; },
      removeAllListeners: () => on.clear(), disconnect: () => { line.left++; },
      io: { opts, on: (ev, fn) => io.set(ev, fn), removeAllListeners: () => io.clear(), engine: { get readyState() { return line.state; }, transport: { close: () => { line.closed++; line.state = 'closed'; } } } },
    };
  },
}));
const { SocketClient } = await import('../src/multiplayer/SocketClient.js');
const { ServerWake } = await import('../src/multiplayer/ServerWake.js');
const pass = (ms) => vi.advanceTimersByTimeAsync(ms);
const WS = ['websocket', 'polling'], HTTP = ['polling', 'websocket'], ME = { id: 'me', token: 't', username: 'Mika' };

beforeEach(() => {
  vi.useFakeTimers();
  calls.length = 0;
  vi.stubGlobal('location', { protocol: 'http:', hostname: 'localhost' });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { body: { classList: { contains: () => false } } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the line to the server', () => {
  /** What becomes of a try: its name, 'in' or what went wrong. */
  const start = (c, name = 'Mika') => { const t = { name, is: 'waiting' }; c.connect(name).then(() => { t.is = 'in'; }, (e) => { t.is = e.message; }); return t; };

  it('one that dies without a word is hung up, and the next try goes another way, in turn', async () => {
    const c = new SocketClient(), a = start(c);
    expect(calls[0].opts).toMatchObject({ transports: WS, timeout: 8000 });
    calls[0].fail('timeout'); await pass(0);
    expect([a.is, calls[0].closed, c.status, c.socket]).toEqual(['server_unreachable', 1, 'offline', null]); // really closed: the browser would let no other one past it
    expect(calls[0].opts.transports).toEqual(WS); // (this one is over)
    const b = start(c); expect(calls[1].opts.transports).toEqual(HTTP);
    calls[1].fail('xhr poll error'); await pass(0);
    expect(b.is).toBe('server_unreachable');
    const d = start(c); expect(calls[2].opts.transports).toEqual(WS);
    calls[2].state = 'open'; calls[2].tell('session', ME); await pass(0);
    expect([d.is, c.online]).toEqual(['in', true]);
    await pass(60e3);
    expect([c.online, calls.length, calls[2].left]).toEqual([true, 3, 0]); // no clock is left behind
    c.disconnect();
  });

  it('a server that answers but never lets anybody in is no way in either', async () => {
    const c = new SocketClient(), a = start(c);
    calls[0].state = 'open';
    await pass(19e3); expect(a.is).toBe('waiting'); // (it may be busy)
    await pass(1100); expect([a.is, calls[0].left, calls[0].closed]).toEqual(['server_unreachable', 1, 0]);
    start(c); expect(calls[1].opts.transports).toEqual(HTTP);
    c.disconnect();
  });

  it('what the server says is passed on, and the way stays the same', async () => {
    const c = new SocketClient();
    for (const why of ['shut_out', 'invalid_token', 'server_error', 'name_not_allowed']) {
      const a = start(c); calls.at(-1).fail(why); await pass(0);
      expect([a.is, calls.at(-1).opts.transports]).toEqual([why, WS]);
    }
    for (const why of ['websocket error', 'xhr post error', 'No transports available', '']) { const a = start(c); calls.at(-1).fail(why); await pass(0); expect(a.is).toBe('server_unreachable'); }
  });

  it('somebody else connects meanwhile: the try from before no longer counts for anything', async () => {
    const c = new SocketClient(), a = start(c); await pass(5000);
    const b = start(c, 'Olga'); expect(calls[0]).toMatchObject({ closed: 1, left: 1 });
    calls[1].state = 'open'; calls[1].tell('session', { ...ME, username: 'Olga' });
    await pass(60e3);
    expect([a.is, b.is, c.online, calls[1].left]).toEqual(['waiting', 'in', true, 0]);
    c.disconnect();
  });

  it('in a match it goes on by itself, now this way, now the other: a try that hangs is hung up, an open line is left alone', async () => {
    const c = new SocketClient(); start(c);
    calls[0].state = 'open'; calls[0].tell('session', ME); await pass(0);
    calls[0].fail('some trouble'); expect(calls[0]).toMatchObject({ closed: 0, left: 0, opts: { transports: HTTP } });
    calls[0].state = 'opening'; calls[0].fail('timeout');
    expect([calls[0].closed, calls[0].left, c.status, calls.length, calls[0].opts.transports]).toEqual([1, 0, 'reconnecting', 1, WS]);
    c.disconnect();
  });
});

describe('waking the server', () => {
  it('asks once more when a question got lost, at once, and waits a little when the answer is no', async () => {
    let how = 'silent', at = []; const t0 = Date.now();
    vi.stubGlobal('fetch', (_u, { signal }) => {
      at.push(Math.round((Date.now() - t0) / 100) / 10);
      if (how === 'silent') return new Promise((_, no) => { signal.addEventListener('abort', () => no(new Error('aborted'))); });
      return Promise.resolve({ ok: how === 'yes' });
    });
    const w = new ServerWake(), states = []; w.on((s) => states.push(s));
    let ok = null; w.wake().then((r) => { ok = r; });
    await pass(18.5e3); expect(at).toEqual([0, 9, 18]);
    how = 'no'; await pass(11.5e3); expect(at).toEqual([0, 9, 18, 27, 29.5]);
    how = 'yes'; await pass(2500); expect([ok, at.length, states]).toEqual([true, 6, ['checking', 'waking', 'ready']]);
  });

  it('gives up some time', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false }));
    const w = new ServerWake(); let ok = null; w.wake().then((r) => { ok = r; });
    await pass(99e3); expect(ok).toBe(null);
    await pass(4e3); expect([ok, w.state]).toEqual([false, 'failed']);
  });
});

describe('the account service is away', () => {
  // (with the real library: how it answers is the point here)
  let acc, how, asked;
  beforeEach(async () => {
    vi.useRealTimers(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://away.supabase.co'); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public');
    const old = { access_token: 'old', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 1, user: { id: 'u1' } };
    const store = Object.create({ getItem(k) { return this[k] ?? null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } });
    store['sb-away-auth-token'] = JSON.stringify(old);
    const page = { addEventListener() {}, removeEventListener() {} };
    vi.stubGlobal('localStorage', store); vi.stubGlobal('window', { ...page, localStorage: store });
    vi.stubGlobal('document', { ...page, visibilityState: 'visible', body: { classList: { contains: () => false } } });
    vi.stubGlobal('location', { href: 'http://localhost/', protocol: 'http:', hostname: 'localhost' });
    asked = 0;
    vi.stubGlobal('fetch', (_u, { signal } = {}) => {
      asked++;
      if (how === 'silent') return new Promise((_, no) => { signal?.addEventListener('abort', () => no(signal.reason)); });
      if (how === 'down') return Promise.reject(new TypeError('Load failed'));
      return Promise.resolve(new Response(JSON.stringify({ ...old, access_token: 'new', expires_at: Math.floor(Date.now() / 1000) + 3600 }), { status: 200, headers: { 'content-type': 'application/json' } }));
    });
    vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
    acc = new (await import('../src/auth/AccountClient.js')).AccountClient();
  });
  afterEach(() => { acc.client?.auth.stopAutoRefresh(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  const start = async (ms) => { let done = false; acc.init().then(() => { done = true; }); while (!asked) await new Promise((r) => setImmediate(r)); await pass(ms); return done; };

  it('a question without an answer is given up: nobody waits for ever', async () => {
    how = 'silent';
    expect(await start(45e3)).toBe(true);
    expect([acc.signedIn, acc.remembered]).toEqual([false, true]);
  });

  it('every new try really asks, and they are in as soon as it is back', async () => {
    how = 'down';
    expect(await start(45e3)).toBe(true);
    await acc.again(); const before = asked; // (the library had only just asked)
    how = 'fine';
    await acc.again();
    expect([asked - before, acc.signedIn, acc.session.access_token]).toEqual([1, true, 'new']);
  });
});
