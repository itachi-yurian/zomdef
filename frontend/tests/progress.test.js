import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { xpForLevel } from '@zd/shared';

const store = new Map();
vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
const { progress, loadLook } = await import('../src/ui/Customize.js');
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
