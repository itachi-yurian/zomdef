import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map(), site = { origin: 'https://game.test', pathname: '/', href: 'https://game.test/' };
vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
vi.stubGlobal('location', site);
vi.stubGlobal('history', { replaceState: (_s, _t, to) => { site.href = new URL(to, site.origin).href; } });
const { AccountClient } = await import('../src/auth/AccountClient.js');
afterAll(() => vi.unstubAllGlobals());

/** An account as Supabase describes it. `ids`: {provider: what it knows about the player there}. */
const account = (ids, { email, meta = {}, on = ['google', 'apple', 'facebook'] } = {}) => {
  store.set('zd.ways', JSON.stringify(on));
  const acc = new AccountClient();
  acc.session = { access_token: 't', user: { id: 'u', email, user_metadata: meta, identities: Object.entries(ids).map(([provider, identity_data]) => ({ provider, identity_id: `i-${provider}`, identity_data })) } };
  return acc;
};
const ways = (acc) => Object.fromEntries(acc.bound);
beforeEach(() => { store.clear(); site.href = 'https://game.test/'; });

describe('what an account is bound with', () => {
  it('an account with an e-mail: Google, Apple and Facebook can be added, those that are switched on', () => {
    const acc = account({ email: { email: 'mia@a.b' } }, { email: 'mia@a.b' });
    expect(ways(acc)).toEqual({ email: 'mia@a.b' });
    expect(acc.bindable).toEqual(['google', 'apple', 'facebook']);
    expect(account({ email: {} }, { email: 'mia@a.b', on: ['facebook'] }).bindable).toEqual(['facebook']);
    expect(account({ email: {} }, { email: 'mia@a.b', on: [] }).bindable).toEqual([]);
  });

  it('one from Google has no password yet: the e-mail can be added; with a password it is bound', () => {
    const acc = account({ google: { email: 'gil@a.b' } }, { email: 'gil@a.b' });
    expect(ways(acc)).toEqual({ google: 'gil@a.b' });
    expect(acc.bindable).toEqual(['email', 'apple', 'facebook']);
    const both = account({ google: { email: 'gil@a.b' } }, { email: 'gil@a.b', meta: { password_set: true } });
    expect(ways(both)).toEqual({ email: 'gil@a.b', google: 'gil@a.b' });
    expect(both.bindable).toEqual(['apple', 'facebook']);
  });

  it('a hidden address of Apple is no good for logging in, and without any address there is no e-mail to add; the name stands in for it', () => {
    expect(account({ apple: { email: 'x1@privaterelay.appleid.com' } }, { email: 'x1@privaterelay.appleid.com' }).bindable).toEqual(['google', 'facebook']);
    const acc = account({ facebook: { full_name: 'Fay Real', name: 'Fay' } }, {});
    expect(ways(acc)).toEqual({ facebook: 'Fay Real' });
    expect(acc.bindable).toEqual(['google', 'apple']);
  });

  it('one can only go while another one stays that really works', () => {
    const can = (ids, o) => { const acc = account(ids, { email: 'a@b.c', ...o }); return Object.keys(ids).filter((w) => acc.canUnbind(w)); };
    expect(can({ google: {} })).toEqual([]);
    expect(can({ google: {} }, { meta: { password_set: true } })).toEqual([]); // (Supabase does not let the last one go, password or not)
    expect(can({ email: {}, google: {} })).toEqual(['google']); // (never the e-mail)
    expect(can({ google: {}, facebook: {} })).toEqual(['google', 'facebook']);
    expect(can({ google: {}, facebook: {} }, { on: ['google'] })).toEqual(['facebook']); // Facebook was switched off: Google is the only way in
  });

  it('nobody signed in: nothing', () => {
    const acc = new AccountClient();
    expect([ways(acc), acc.bindable, acc.canUnbind('google')]).toEqual([{}, [], false]);
  });
});

describe('back from Google, Apple or Facebook', () => {
  const off = (more = {}) => store.set('zd.away', JSON.stringify({ way: 'google', bind: true, at: Date.now(), ...more }));

  it('knows that it was to be bound, and what went wrong; nothing of it stays in the address', () => {
    off();
    site.href = 'https://game.test/?error=server_error&error_code=identity_already_exists&error_description=Identity+is+already+linked+to+another+user#error=server_error';
    expect(new AccountClient().arrival()).toMatchObject({ way: 'google', bind: true, code: null, error: 'server_error identity_already_exists Identity is already linked to another user' });
    expect(site.href).toBe('https://game.test/');
    expect(store.has('zd.away')).toBe(false);
    expect(new AccountClient().arrival()).toBe(null); // (told once)
  });

  it('a code is a log-in when nothing was to be bound; a trip from yesterday does not count', () => {
    off({ bind: undefined, join: 'ABCDEF' });
    site.href = 'https://game.test/?code=xyz';
    const back = new AccountClient().arrival();
    expect(back).toMatchObject({ way: 'google', join: 'ABCDEF', code: 'xyz' });
    expect(back.bind).toBeFalsy();
    off({ at: Date.now() - 24 * 3600e3 });
    expect(new AccountClient().arrival()).toEqual({ way: null, join: null, code: 'xyz', error: null });
  });
});
