import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SheetBank } from '../src/core/art/sheets.js';
import { SoundBank } from '../src/core/audio/bank.js';

/** A line that can be cut: what was fetched, and what is refused. */
let line, asked;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  line = true; asked = [];
  vi.stubGlobal('fetch', async (u) => { asked.push(u); if (!line || (line instanceof RegExp && !line.test(u))) throw new TypeError('Load failed'); return { ok: true, blob: async () => ({}), arrayBuffer: async () => new ArrayBuffer(8) }; });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 8, close() {} }));
  vi.stubGlobal('OfflineAudioContext', class { decodeAudioData(_, ok) { ok({ length: 10, numberOfChannels: 1, sampleRate: 44100, getChannelData: () => new Float32Array(10) }); } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const pass = (ms) => vi.advanceTimersByTimeAsync(ms);
const count = (re) => asked.filter((u) => re.test(u)).length;

describe('pictures on a line that breaks off', () => {
  const names = ['w_house0', 'b_struct', 'p_legs'];

  it('gives up after a few tries (a match can start), and has everything as soon as something gets through', async () => {
    const bank = new SheetBank(), step = vi.fn();
    await bank.load(['w_decal']); // (all is well at first)
    line = false;
    let done = false; bank.load(names, 0, step).then(() => { done = true; });
    await pass(6000);
    expect(done).toBe(true); // nobody waits for ever
    expect(names.map((n) => bank.get(n).ready)).toEqual([false, false, false]);
    expect(step).toHaveBeenLastCalledWith(3, 3);
    line = true;
    const before = asked.length;
    await pass(500);
    expect(asked.length).toBe(before); // by themselves they would wait for a while now
    await bank.load(['w_big']); await pass(10);
    expect(names.map((n) => bank.get(n).ready)).toEqual([true, true, true]);
    expect(bank.missing.size).toBe(0);
  });

  it('asks again at once, and waits for it, when a match needs what is missing', async () => {
    const bank = new SheetBank();
    line = false; bank.load(names); await pass(6000);
    line = true; await bank.load(names);
    expect(names.map((n) => bank.get(n).ready)).toEqual([true, true, true]);
  });

  it('waits for a sheet that was let go to save memory', async () => {
    const bank = new SheetBank(); bank.budget = 1;
    await bank.load(['w_house0']); bank.now = 100; await bank.load(['b_struct']); // over the budget: the house goes
    expect(bank.sheets.get('w_house0').ready).toBe(false);
    await bank.load(['w_house0']);
    expect(bank.sheets.get('w_house0').ready).toBe(true);
  });

  it('ends with the right size when the picture quality goes back and forth quickly', async () => {
    const bank = new SheetBank(), sizes = () => names.map((n) => bank.get(n).tier);
    await bank.load(names); await bank._manifest('l');
    bank.setTier('l'); bank.setTier('h'); await pass(100); // back before the small ones were there
    expect(sizes()).toEqual(['h', 'h', 'h']);
    expect(names.map((n) => bank.get(n).want)).toEqual(['', '', '']);
    bank.setTier('l'); await pass(100);
    expect(sizes()).toEqual(['l', 'l', 'l']);
    bank.setTier('h'); line = false; bank.setTier('l'); await pass(100); line = true; // (and what fails then was not needed any more)
    expect(sizes()).toEqual(['l', 'l', 'l']);
    expect(bank.missing.size).toBe(0);
    bank.setTier('h'); bank.setTier('l'); bank.setTier('h'); await pass(100);
    expect(sizes()).toEqual(['h', 'h', 'h']);
  });

  it('does not ask for a broken file over and over', async () => {
    const bank = new SheetBank();
    line = /^(?!.*w_house0)/;
    await Promise.all([bank.load(['w_house0', 'b_struct', 'p_legs', 'w_big', 'w_decal', 'w_fence']), pass(20000)]);
    for (let i = 0; i < 600; i++) { bank.get('w_house0'); await pass(100); } // a minute of drawing
    expect(bank.get('w_big').ready).toBe(true);
    expect(count(/w_house0/)).toBeLessThan(16);
  });
});

describe('sounds on a line that breaks off', () => {
  it('has every pack as soon as something gets through', async () => {
    const bank = new SoundBank();
    line = false;
    expect(await Promise.all(['game', 'world', 'jingles'].map((n) => bank.load(n)))).toEqual([null, null, null]);
    line = true;
    expect(await bank.load('game')).toBe(null); // (not on every shot)
    await bank.load('ui'); await pass(10);
    for (const n of ['game', 'world', 'jingles', 'ui']) expect(bank.get(n), n).toBeTruthy();
    expect(bank.missing.size).toBe(0);
  });

  it('asks again at once when a match starts', async () => {
    const bank = new SoundBank();
    line = false; await bank.load('game'); line = true;
    expect(await bank.load('game', 1, true)).toBeTruthy();
  });
});
