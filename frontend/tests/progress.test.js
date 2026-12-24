import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { COLORS, HATS, NAMES, SKINS, TRAILS, LEVELS_WITH_LOOKS, levelCoinsBetween, levelReward, printedShirt, xpForLevel } from '@zd/shared';
import { readFileSync } from 'node:fs';

const store = new Map();
vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
const { progress, loadLook } = await import('../src/ui/Customize.js');
const { levelAt, levelGives } = await import('../src/ui/Levels.js');
afterAll(() => vi.unstubAllGlobals());

/** What a server signs (the signature is none of the device's business). */
const token = (d) => `${Buffer.from(JSON.stringify({ v: 1, st: 0, c: 0, o: [], iat: 1, ...d })).toString('base64url')}.sig`;

describe('what the device remembers', () => {
  beforeEach(() => { store.clear(); progress.setAccountXp(undefined); });

  it('a new player owns nothing, whatever level they reach', () => {
    expect(progress.owned).toEqual([]);
    progress.save(token({ xp: xpForLevel(6), p: 1 }), xpForLevel(6));
    expect(progress.owned).toEqual([]);
    progress.setShop(20, ['dog']);
    expect([progress.coins, progress.owned]).toEqual([20, ['dog']]);
  });

  it('pets from before they were sold are shown as yours, even before the server has spoken', () => {
    store.set('zd.owned', '["party_hat"]');
    progress.save(token({ xp: xpForLevel(6), o: ['party_hat'] }), xpForLevel(6));
    expect(progress.owned).toEqual(['party_hat', 'dog', 'dog_choco', 'drone']);
    progress.setAccountXp(0); // signed in: that is somebody else's list
    expect(progress.owned).toEqual(['party_hat']);
  });

  it('survives rubbish in the storage', () => {
    for (const t of ['x', 'x.y', '.', '%%%.sig', `${btoa('null')}.sig`]) {
      store.set('zd.progress', t); store.set('zd.xp', '9000'); store.set('zd.owned', '{"a":1}');
      expect(progress.owned, t).toEqual([]);
    }
  });

  it('until you choose a pet it is Rusty, in case he is yours', () => {
    expect(loadLook()).toMatchObject({ hat: 'none', pet: 'dog' });
    store.set('zd.look', JSON.stringify({ ...loadLook(), pet: 'none' }));
    expect(loadLook().pet).toBe('none');
  });
});

describe('what the levels page and the messages say', () => {
  it('where you are between two levels', () => {
    expect(levelAt(0)).toEqual({ level: 1, left: xpForLevel(2), pct: 0 });
    const half = (xpForLevel(7) + xpForLevel(8)) / 2;
    expect(levelAt(half)).toMatchObject({ level: 7, left: xpForLevel(8) - half });
    expect(levelAt(half).pct).toBeCloseTo(50);
    expect(levelAt(xpForLevel(8) - 1).level).toBe(7);
  });

  it('what a level gives, in a few words', () => {
    expect(levelGives(8)).toBe('+4 health · +1.5% damage · 1 skill point · 80 coins · Army Helmet · Shrug emote');
    expect(levelGives(5)).toMatch(/50 coins.* · classes$/);
    expect(levelGives(9)).toContain('Navy colour');
    expect(levelGives(13)).toContain('Slime weapon skin');
    expect(levelGives(4, { from: 1 })).toBe('new map: Frozen North · +12 health · +4.5% damage · 3 skill points · 90 coins · Cap · Laugh emote · Teal colour · Bandana · Clap emote');
    expect(levelGives(18)).toContain('Twist dance');
    expect(levelGives(LEVELS_WITH_LOOKS + 1)).toBe('300 coins'); // (the tree is full by then)
  });

  it('every level up to the last one gives something to look forward to', () => {
    for (let l = 2; l <= LEVELS_WITH_LOOKS; l++) {
      const r = levelReward(l), text = levelGives(l);
      expect(r.looks.length + r.shop.length + (r.classes ? 1 : 0), `level ${l}`).toBeGreaterThan(0);
      expect(text, `level ${l}`).toMatch(/\d+ coins/);
      expect(text, `level ${l}`).not.toMatch(/undefined|null|NaN/);
    }
    expect(levelReward(LEVELS_WITH_LOOKS).looks.length).toBeGreaterThan(2); // the end of the way is worth it
  });

  it('in a match where a level alone makes nobody stronger it promises no strength', () => {
    expect(levelGives(8, { even: true })).toBe('1 skill point · 80 coins · Army Helmet · Shrug emote');
    expect(levelGives(20, { from: 1, even: true })).toMatch(new RegExp(`^new maps: Burning Lands, Rotten Swamp, Ruined City, Dead Desert, Frozen North · 19 skill points · ${levelCoinsBetween(1, 20)} coins · `));
  });

  it('every look you can get has a picture or a pattern', () => {
    const looks = readFileSync(new URL('../src/core/art/looks.js', import.meta.url), 'utf8'), art = JSON.parse(readFileSync(new URL('../src/assets/art/h.json', import.meta.url), 'utf8'));
    const names = JSON.stringify(art);
    for (const h of HATS.filter((it) => it.id !== 'none')) expect(names.includes(h.id) || looks.includes(h.id), `hat ${h.id}`).toBe(true);
    for (const s of SKINS.filter((it) => it.id !== 'none')) expect(looks, `skin ${s.id}`).toMatch(new RegExp(`\\b${s.id}\\b`));
    const dyes = readFileSync(new URL('../src/core/art/dye.js', import.meta.url), 'utf8'), bits = JSON.stringify(art);
    for (const c of COLORS.filter((it) => it.id !== 'auto')) { expect(c.value, `colour ${c.id}`).toMatch(/^#[0-9a-f]{6}$/); if (printedShirt(c.id)) expect(looks + dyes, `shirt ${c.id}`).toMatch(new RegExp(`\\b${printedShirt(c.id).print ?? c.id}\\b`)); }
    for (const n of NAMES.filter((it) => it.id !== 'none')) expect(n.colors.every((c) => /^#[0-9a-f]{6}$/.test(c)) && n.colors.length > 1, `name ${n.id}`).toBe(true);
    for (const t of TRAILS.filter((it) => it.id !== 'none')) expect(t.bands ? t.bands.length > 1 : t.bits.every((b) => bits.includes(`"${b}"`) || bits.includes(b)), `trail ${t.id}`).toBe(true);
  });
});
