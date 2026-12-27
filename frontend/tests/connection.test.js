import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PACKING, Packer } from '@zd/shared';

/** A socket without a network: the test plays the server. */
const line = vi.hoisted(() => ({ on: new Map(), any: null, sent: [], opts: null }));
vi.mock('socket.io-client', () => ({
  io: (url, opts) => {
    Object.assign(line, { on: new Map(), any: null, sent: [], opts });
    return {
      connected: true, io: { on() {}, removeAllListeners() {} },
      on: (ev, fn) => line.on.set(ev, fn), onAny: (fn) => { line.any = fn; }, offAny() {}, removeAllListeners() {}, disconnect() {},
      emit: (...m) => line.sent.push(m),
    };
  },
}));
const { SocketClient } = await import('../src/multiplayer/SocketClient.js');

describe('a match comes packed', () => {
  let c, heard, now;
  const tell = (ev, ...m) => { line.on.get(ev)?.(...m); line.any(ev, ...JSON.parse(JSON.stringify(m))); };
  beforeEach(async () => {
    now = 1000;
    vi.stubGlobal('location', { protocol: 'http:', hostname: 'localhost' });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    c = new SocketClient(); heard = [];
    for (const ev of ['match:init', 'match:events', 'match:snapshot', 'match:you', 'match:notice', 'u', 'y']) c.on(ev, (p) => heard.push([ev, p]));
    const p = c.connect('Tester');
    tell('session', { id: 'me', token: 't', username: 'Tester' });
    await p;
  });
  afterEach(() => { c.disconnect(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  const at = (t) => ({ t, p: [['me', t, 0, 0, 100, 0, 1]], a: { me: t }, z: [], pr: [] });
  const again = () => line.sent.filter(([ev]) => ev === 'match:again').length;

  it('the page says that it can unpack, and passes everything on in the order it always came', () => {
    let hello; line.opts.auth((h) => { hello = h; });
    expect(hello).toMatchObject({ username: 'Tester', pack: PACKING, maps: 1 });
    const server = new Packer('me'), fx = { k: 'fx', f: 'shot', x: 1, y: 2, a: 0.5 };
    tell('match:init', { code: 'ABCDEF' });
    tell('u', ...server.update(at(1), [fx]));
    tell('y', server.you({ hp: 100, mags: { pistol: 12 } }));
    tell('u', ...server.update(at(2)));
    tell('match:notice', { k: 'boss' });
    tell('u', ...server.update(at(3), [{ ...fx, x: 9 }, { k: 'wave' }]));
    tell('y', server.you({ hp: 100, mags: { pistol: 11 } }));
    expect(heard).toEqual([
      ['match:init', { code: 'ABCDEF' }], ['match:events', [fx]], ['match:snapshot', at(1)], ['match:you', { hp: 100, mags: { pistol: 12 } }],
      ['match:snapshot', at(2)], ['match:notice', { k: 'boss' }], ['match:events', [{ ...fx, x: 9 }, { k: 'wave' }]], ['match:snapshot', at(3)], ['match:you', { hp: 100, mags: { pistol: 11 } }],
    ]);
    expect(again()).toBe(0);
  });

  it('what a server from before sends (or what could not be packed) goes straight on', () => {
    tell('match:events', [{ k: 'wave' }]); tell('match:snapshot', at(1)); tell('match:you', { hp: 1 });
    expect(heard).toEqual([['match:events', [{ k: 'wave' }]], ['match:snapshot', at(1)], ['match:you', { hp: 1 }]]);
  });

  it('asks for a new start when it has lost the thread, but not twenty times a second', () => {
    const server = new Packer('me');
    tell('u', ...server.update(at(1)));
    server.update(at(2)); // (this one never arrives)
    for (let t = 3; t < 23; t++) { tell('u', ...server.update(at(t))); now += 50; }
    expect(heard).toEqual([['match:snapshot', at(1)]]);
    expect(again()).toBe(1);
    for (let t = 23; t < 63; t++) { tell('u', ...server.update(at(t))); now += 50; }
    expect(again()).toBe(2); // (no answer for two seconds)
    tell('match:init', {});
    tell('u', ...new Packer('me').update(at(70)));
    expect(heard.at(-1)).toEqual(['match:snapshot', at(70)]);
    now += 5000;
    expect(again()).toBe(2);
  });

  it('a mistake in telling what happened does not swallow where everybody is', () => {
    const server = new Packer('me');
    c.on('match:events', () => { throw new Error('oops'); });
    expect(() => tell('u', ...server.update(at(1), [{ k: 'wave' }]))).toThrow('oops');
    expect(heard.at(-1)).toEqual(['match:snapshot', at(1)]);
  });
});
