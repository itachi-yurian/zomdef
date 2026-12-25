import { readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map();
vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
const { KINDS, VERSIONS } = await import('../src/versions.js');
const { newVersions } = await import('../src/ui/Versions.js');
const { ICON_NAMES } = await import('../src/ui/icons.js');
const { mapInfo, mapPicture } = await import('../src/ui/MapPicker.js');
afterAll(() => vi.unstubAllGlobals());

describe('the versions log', () => {
  it('has an entry for the version the game has now, on top', () => {
    for (const p of ['../../package.json', '../package.json']) expect(JSON.parse(readFileSync(new URL(p, import.meta.url))).version, p).toBe(VERSIONS[0].v);
  });

  it('goes from the newest to the oldest', () => {
    const num = (v) => { expect(v).toMatch(/^\d+\.\d+\.\d+$/); return v.split('.').reduce((n, x) => n * 1000 + Number(x), 0); };
    VERSIONS.forEach(({ v, date }, i) => {
      expect(new Date(date).toISOString().slice(0, 10), v).toBe(date); // a day that exists
      const older = VERSIONS[i + 1];
      if (older) expect([num(v) > num(older.v), date >= older.date], `${v} after ${older.v}`).toEqual([true, true]);
    });
  });

  it('says something about every version, short enough for a phone, with pictures that exist', () => {
    for (const { v, title, icon, news, maps = [] } of VERSIONS) {
      expect(ICON_NAMES, v).toContain(icon);
      expect([title.length > 0, title.length <= 36, news.length > 0], v).toEqual([true, true, true]);
      for (const [kind, text] of news) expect([Object.hasOwn(KINDS, kind), text.length > 9, text.length <= 105, /[^.]$/.test(text)], `${v}: ${text}`).toEqual([true, true, true, true]);
      for (const id of maps) expect([mapInfo(id).id, mapPicture(id)], v).toEqual([id, expect.stringContaining(id)]);
    }
  });
});

describe('what is new to a player', () => {
  const newest = VERSIONS[0].v;
  beforeEach(() => store.clear());

  it('nothing for somebody who opens the game for the first time, also later', () => {
    expect(newVersions()).toBe(0);
    store.set('zd.login', 'guest'); // (they have come in)
    expect([newVersions(), store.get('zd.version')]).toEqual([0, newest]);
  });

  it('the newest one for somebody who played before there was a log', () => {
    for (const k of ['zd.login', 'zd.name', 'zd.tut']) { store.clear(); store.set(k, '1'); expect([newVersions(), store.has('zd.version')], k).toEqual([1, false]); }
  });

  it('everything since the last time they looked', () => {
    store.set('zd.name', 'Mika');
    for (const i of [0, 1, 4]) { store.set('zd.version', VERSIONS[i].v); expect(newVersions()).toBe(i); }
    store.set('zd.version', 'rubbish');
    expect(newVersions()).toBe(1);
  });
});
