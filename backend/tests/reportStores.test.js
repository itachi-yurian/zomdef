import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { FairPlay } from '../src/services/FairPlay.js';
import { MemoryReports, SupabaseReports } from '../src/services/reportStores.js';
import { fakeStorage } from './storage.helpers.js';

const KEY = 'service-key';
let api = null;
beforeEach(async () => { api = await fakeStorage(KEY); });
afterEach(() => api.close());
const client = (key = KEY) => createClient(api.url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const stores = [['in memory', () => new MemoryReports()], ['in Supabase Storage', () => new SupabaseReports(client())]];
describe.each(stores)('reports %s', (_name, make) => {
  it('are written, read, listed, replaced and deleted', async () => {
    const s = make();
    expect(await s.list('open')).toEqual([]);
    expect(await s.get('open/a.json')).toBe(null);
    await s.drop(['open/a.json']); // (nothing there: nothing happens)
    await s.put('open/a.json', { n: 1, text: 'Grüße 🧟' });
    await s.put('open/b.json', { n: 2 });
    await s.put('acts/a.quiet.0.json', {});
    expect(await s.get('open/a.json')).toEqual({ n: 1, text: 'Grüße 🧟' });
    await s.put('open/a.json', { n: 3 });
    expect(await s.get('open/a.json')).toEqual({ n: 3 });
    const list = await s.list('open');
    expect(list.map((f) => f.name).sort()).toEqual(['a.json', 'b.json']);
    for (const f of list) expect(Math.abs(Date.now() - f.at)).toBeLessThan(5000);
    expect((await s.list('acts')).map((f) => f.name)).toEqual(['a.quiet.0.json']);
    await s.drop(['open/a.json', 'open/b.json']);
    expect(await s.list('open')).toEqual([]);
  });
});

describe('the bucket in Supabase Storage', () => {
  it('is made with the first report, for nobody but the server, and only once', async () => {
    const a = new SupabaseReports(client()), b = new SupabaseReports(client());
    await a.list('open');
    expect(api.buckets.size).toBe(0);
    await Promise.all([a.put('open/a.json', {}), b.put('open/b.json', {})]); // (two servers at the same moment)
    expect([...api.buckets.values()]).toEqual([expect.objectContaining({ name: 'reports', public: false, allowed_mime_types: ['application/json'] })]);
    expect(api.files.size).toBe(2);
    await a.put('open/c.json', {});
    expect(api.calls.filter((c) => c === 'POST /bucket').length).toBeLessThanOrEqual(2);
  });

  it('more files than one answer holds', async () => {
    const s = new SupabaseReports(client());
    for (let i = 0; i < 1003; i++) api.files.set(`reports/open/${String(i).padStart(4, '0')}.json`, { text: '{}', at: new Date().toISOString() });
    api.files.set('reports/open/.emptyFolderPlaceholder', { text: '', at: new Date().toISOString() });
    expect(await s.list('open')).toHaveLength(1003);
    await s.drop((await s.list('open')).map((f) => `open/${f.name}`));
    expect(await s.list('open')).toEqual([]);
  });

  it('trouble is an error, not an empty list', async () => {
    const s = new SupabaseReports(client());
    await s.put('open/a.json', {});
    api.down = true;
    for (const f of [() => s.list('open'), () => s.get('open/a.json'), () => s.put('open/a.json', {}), () => s.drop(['open/a.json'])]) await expect(f()).rejects.toThrow();
    await expect(new SupabaseReports(client('anon-key')).put('open/x.json', {})).rejects.toThrow();
  });

  it('a whole story: reported, decided, and known again after a restart', async () => {
    const tokens = new ProgressTokens('s'), sessions = { byId: new Map(), get: (id) => sessions.byId.get(id) ?? null };
    const player = (id, n) => { const s = { id, username: id, who: tokens.who('g', `00000000-0000-0000-0000-00000000000${n}`), xp: 10 }; sessions.byId.set(id, s); return s; };
    const make = async () => { const f = new FairPlay({ store: new SupabaseReports(client()), tokens, sessions }); await f.ready(); for (const s of sessions.byId.values()) f.met(s); return f; };
    const ann = player('Ann', 1), ben = player('Ben', 2), boss = Object.assign(player('Boss', 3), { owner: true });
    const f = await make();
    f.heard(ben, 'rude');
    expect(await f.report(ann, { id: 'Ben', why: 'chat' })).toEqual({ ok: true });
    expect((await f.list(boss)).cases).toEqual([expect.objectContaining({ about: ben.who, name: 'Ben', lines: [[expect.any(Number), 'rude']] })]);
    expect(await f.decide(boss, { about: ben.who, verdict: 'mute' })).toEqual({ ok: true });
    f.stop();
    const g = await make();
    expect(g.quiet(ben.who)).toBe(0);
    expect(g.quiet(ann.who)).toBe(null);
    expect((await g.list(boss)).cases).toEqual([]);
    const [past] = (await g.list(boss, true)).cases;
    expect(past).toMatchObject({ name: 'Ben', verdict: 'mute', quiet: 0 });
    await g.undo(boss, { act: past.act });
    g.stop();
    const h = await make();
    expect(h.quiet(ben.who)).toBe(null);
    h.stop();
  });
});
