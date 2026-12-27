import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUTO_QUIET, BLOCK_MAX, FAIR_RULES, REPORT_DAYS, REPORT_IDS, REPORTS, TRADE, VERDICTS, plainName, xpForLevel } from '@zd/shared';
import { blockSchema, reportSchema, ownerActSchema, whoSchema } from '@zd/shared/schemas';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';
import { SupabaseRepo } from '../src/services/SupabaseRepo.js';
import { MemoryReports } from '../src/services/reportStores.js';
import { pgClient } from './pgrest.helpers.js';
import { startServer, TestClient, sleep } from './helpers.js';

const SECRET = 'fair-secret', CODE = 'AB12-CD34-EF56', DAY = 86400e3, tokens = new ProgressTokens(SECRET);
let server = null;
const clients = [];
afterEach(async () => { for (const c of clients.splice(0)) c.close(); await server?.close(); server = null; });

/** A server with accounts and reports in memory, whose clock can be moved. */
async function world(more = {}) {
  const repo = more.repo ?? new MemoryRepo(), w = { repo, late: 0 };
  const now = () => Date.now() + w.late;
  w.store = more.store ?? new MemoryReports(now);
  server = await startServer({ accountRepo: repo, reportStore: w.store, progressSecret: SECRET, ownerCode: CODE, resultsLingerMs: 200, now, gameRules: { firstPrepSeconds: 600 }, ...more.config });
  w.fair = server.fair;
  w.files = (folder) => [...w.store.files.keys()].filter((f) => f.startsWith(folder));
  w.open = async (folder = 'open/') => Promise.all(w.files(folder).map((f) => w.store.get(f)));
  return w;
}
const join = async (auth) => { const c = new TestClient(server.url, auth); clients.push(c); await c.ready(); return c; };
const guest = (name, level = 2, more = {}) => join({ username: name, progress: tokens.sign(xpForLevel(level)), ...more });
const member = async (w, name, more = {}) => { const u = w.repo.accounts?.[name] ?? w.repo.register(name); (w.repo.accounts ??= {})[name] = u; const c = await join({ accessToken: u.token, ...more }); c.account = u; return c; };
/** The same player on a new connection (which may type again at once). */
const back = (c) => join({ username: c.session.username, reconnectToken: c.session.token });
const refused = async (auth) => { const c = new TestClient(server.url, auth); clients.push(c); return c.ready().then(() => null, (e) => e.message); };
/** Everybody in one co-op match. */
async function play(first, ...others) {
  const { room } = await first.call('lobby:create', { mode: 'coop', isPrivate: true });
  for (const c of others) { await c.call('lobby:join', { code: room.code }); await c.call('lobby:ready', { ready: true }); }
  expect(await first.call('lobby:start')).toEqual({ ok: true });
  for (const c of [first, ...others]) await c.waitFor('match:init');
  return room.code;
}
const got = (c, ev) => c.events.filter(([e]) => e === ev).map(([, p]) => p);
const who = (c) => server.sessions.get(c.session.id).who;
const quietNow = expect.objectContaining({ ok: false, error: 'chat_off' });

describe('the rules come first', () => {
  it('typing, a clan and a name need a yes to the rules; playing and the quick phrases do not', async () => {
    const w = await world();
    const a = await member(w, 'Ann', { rules: 0 }), b = await guest('Ben');
    await play(a, b);
    expect(await a.call('game:say', { text: 'hello' })).toEqual({ ok: false, error: 'rules_first' });
    expect(await a.call('game:chat', { i: 0 })).toEqual({ ok: true });
    expect(await b.call('game:say', { text: 'hello' })).toEqual({ ok: true });
    expect(await a.call('clan:create', { name: 'Night Owls', tag: 'OWL' })).toEqual({ ok: false, error: 'rules_first' });
    expect(await a.call('clan:chat', { text: 'hi' })).toEqual({ ok: false, error: 'rules_first' });
    expect(await a.call('account:name', { username: 'Annie' })).toEqual({ ok: false, error: 'rules_first' });
    const again = await member(w, 'Ann'); // the page has asked them by now
    expect(await again.call('clan:create', { name: 'Night Owls', tag: 'OWL' })).toEqual({ ok: true });
  });

  it('an older yes is not enough for newer rules', async () => {
    const w = await world(), a = await member(w, 'Ann', { rules: FAIR_RULES - 1 });
    expect(await a.call('clan:create', { name: 'Night Owls', tag: 'OWL' })).toEqual({ ok: false, error: 'rules_first' });
  });
});

describe('who somebody is', () => {
  it('a guest stays the same guest with the progress their device keeps, an account everywhere', async () => {
    const w = await world();
    const a = await guest('Ann'), first = who(a), token = a.session.progress;
    expect(first).toMatch(/^g[a-p]{32}$/);
    expect(who(await join({ username: 'Another name', progress: token }))).toBe(first);
    expect(who(await guest('Ann'))).not.toBe(first); // (a token from before there was an id gets a new one)
    const m = await member(w, 'Mia'), n = await member(w, 'Mia');
    expect(who(m)).toBe(who(n));
    expect(tokens.whose(who(m))).toEqual({ kind: 'a', id: m.account.id });
    expect(whoSchema.safeParse(who(m)).success).toBe(true);
    expect(`block_${who(m)}`).toMatch(/^[a-z_]{2,40}$/); // what the database takes as the name of a number
  });

  it('is told to nobody but whoever blocks them', async () => {
    await world();
    const a = await guest('Ann'), b = await guest('Ben');
    await play(a, b);
    const seen = JSON.stringify([a.events, b.events]);
    expect(seen).not.toContain(who(a));
    expect(seen).not.toContain(who(b));
    expect(await a.call('block:set', { id: b.session.id, on: true })).toEqual({ ok: true, who: who(b), name: 'Ben' });
  });
});

describe('reports', () => {
  it('keep what somebody has typed, added by the server', async () => {
    const w = await world(), a = await guest('Ann'), b = await guest('Ben', 7);
    await play(a, b);
    await b.call('game:say', { text: 'you are a fucking idiot' });
    expect(await a.call('report:send', { id: b.session.id, why: 'chat' })).toEqual({ ok: true });
    const [c] = await w.open();
    expect(w.files('open')).toEqual([`open/${who(b)}.json`]);
    expect(c).toMatchObject({ about: who(b), name: 'Ben', reports: [{ why: 'chat', by: who(a), near: true, lv: 7, mode: 'coop' }] });
    expect(c.lines.map(([, t]) => t)).toEqual(['you are a ******* idiot']); // as the others have seen it
  });

  it('a second person adds to the same case; the same one is counted once a day for each reason', async () => {
    const w = await world(), [a, b, c] = [await guest('Ann'), await guest('Ben'), await guest('Cem')];
    await play(a, b, c);
    await b.call('game:say', { text: 'one' });
    for (const x of [a, a, c]) expect(await x.call('report:send', { id: b.session.id, why: 'chat' })).toEqual({ ok: true });
    await a.call('report:send', { id: b.session.id, why: 'name' });
    const all = await w.open();
    expect(all).toHaveLength(1);
    expect(all[0].reports.map((r) => r.why)).toEqual(['chat', 'chat', 'name']);
    expect(all[0].lines).toHaveLength(1);
    w.late += DAY;
    await a.call('report:send', { id: b.session.id, why: 'chat' });
    expect((await w.open())[0].reports).toHaveLength(4);
  });

  it('two at the same moment are both kept', async () => {
    const w = await world(), all = await Promise.all(['Ann', 'Ben', 'Cem', 'Dan'].map((n) => guest(n)));
    await play(...all);
    await Promise.all(all.slice(1).map((x) => x.call('report:send', { id: all[0].session.id, why: 'cheat' })));
    expect((await w.open())[0].reports).toHaveLength(3);
  });

  it('work for somebody who has left, but not for bots, strangers or oneself', async () => {
    const w = await world(), a = await guest('Ann'), b = await guest('Ben');
    await play(a, b);
    const id = b.session.id;
    await b.call('game:say', { text: 'bye' });
    await b.call('lobby:leave');
    b.close();
    await sleep(700); // (their session is gone)
    expect(server.sessions.get(id)).toBe(null);
    expect(await a.call('report:send', { id, why: 'chat' })).toEqual({ ok: true });
    expect((await w.open())[0].lines).toHaveLength(1);
    expect(await a.call('report:send', { id: 'bot-1', why: 'chat' })).toEqual({ ok: false, error: 'user_not_found' });
    expect(await a.call('report:send', { id: a.session.id, why: 'chat' })).toEqual({ ok: false, error: 'that_is_you' });
    expect(await a.call('report:send', { name: 'Nobody', why: 'chat' })).toEqual({ ok: false, error: 'user_not_found' });
    const a2 = await back(a);
    for (const bad of [{ why: 'chat' }, { id, why: 'boring' }, { id, name: 'Ben', why: 'chat' }, { id, why: 'chat', text: 'they said this' }]) expect(await a2.call('report:send', bad)).toEqual({ ok: false, error: 'invalid_request' });
  });

  it('reach an account by its name (friends, clans, leaderboards) and a clan by its tag', async () => {
    const w = await world(), a = await member(w, 'Ann'), b = await member(w, 'Ben');
    await b.call('clan:create', { name: 'Rude Name', tag: 'RUD' });
    expect(await a.call('report:send', { name: 'ben', why: 'name' })).toEqual({ ok: true });
    expect(await a.call('report:send', { clan: 'rud', why: 'name' })).toEqual({ ok: true });
    expect(await a.call('report:send', { clan: 'RUD', why: 'chat' })).toEqual({ ok: false, error: 'invalid_request' });
    expect(await a.call('report:send', { clan: 'ZZZ', why: 'name' })).toEqual({ ok: false, error: 'clan_not_found' });
    expect((await w.open()).map((c) => [c.about, c.name]).sort()).toEqual([[who(b), 'Ben'], ['clan-RUD', 'Rude Name']].sort());
  });

  it('there is an end to them: nobody can send hundreds', async () => {
    const w = await world(), a = await guest('Ann');
    for (let i = 0; i < 30; i++) w.repo.register(`Name ${i}`);
    server.sessions.get(a.session.id).xp = 1;
    const out = [];
    for (let i = 0; i < 25; i++) out.push(await server.fair.report(server.sessions.get(a.session.id), { name: `Name ${i}`, why: 'name' }));
    expect(out.filter((r) => r.ok)).toHaveLength(20);
    expect(out.at(-1)).toEqual({ ok: false, error: 'too_many_reports' });
  });

  it('who has left the match can still be reported, with what they did in it', async () => {
    const w = await world(), a = await guest('Ann'), b = await guest('Ben', 4), code = await play(a, b);
    Object.assign(server.rooms.rooms.get(code).game.players.get(b.session.id), { kills: 7, level: 6 });
    expect(await b.call('lobby:leave')).toEqual({ ok: true });
    await b.call('lobby:create', { mode: 'brawl', isPrivate: true }); // (what they do next has nothing to do with it)
    expect(await a.call('report:send', { id: b.session.id, why: 'cheat' })).toEqual({ ok: true });
    expect((await w.open())[0].reports).toEqual([expect.objectContaining({ why: 'cheat', mode: 'coop', kills: 7, lv: 6 })]);
  });

  it('one that could not be saved is told as such, and can be sent again', async () => {
    const w = await world(), a = await guest('Ann'), b = await guest('Ben'), put = w.store.put;
    await play(a, b);
    w.store.put = async () => { throw new Error('no storage'); };
    expect(await a.call('report:send', { id: b.session.id, why: 'name' })).toEqual({ ok: false, error: 'server_error' });
    w.store.put = put;
    expect(await a.call('report:send', { id: b.session.id, why: 'name' })).toEqual({ ok: true });
    expect(w.files('open')).toHaveLength(1);
  });

  it('what was typed is forgotten after an hour, reports after a while', async () => {
    const w = await world(), a = await guest('Ann'), b = await guest('Ben');
    await play(a, b);
    await b.call('game:say', { text: 'long ago' });
    w.late += 61 * 60e3;
    await a.call('report:send', { id: b.session.id, why: 'chat' });
    expect((await w.open())[0].lines).toEqual([]);
    w.fair.tidy();
    expect(w.fair.said.size).toBe(0);
    w.late += (REPORT_DAYS - 1) * DAY;
    await w.fair._sweep();
    expect(w.files('open')).toHaveLength(1);
    w.late += 2 * DAY;
    await w.fair._sweep();
    expect(w.files('open')).toHaveLength(0);
  });

  it('a server that never sleeps throws old reports away as well: it looks once a day', async () => {
    const w = await world(), a = await guest('Ann'), b = await guest('Ben');
    await play(a, b);
    await a.call('report:send', { id: b.session.id, why: 'name' });
    const looks = vi.spyOn(w.store, 'list'), later = async (days) => { w.late += days * DAY; w.fair.tidy(); await sleep(10); };
    await later(0.5);
    expect(looks).not.toHaveBeenCalled();
    await later(0.6);
    expect(looks).toHaveBeenCalledTimes(2); // (what waits, and what is done)
    await later(0.5);
    expect(looks).toHaveBeenCalledTimes(2);
    expect(w.files('open')).toHaveLength(1);
    await later(REPORT_DAYS);
    expect(w.files('open')).toHaveLength(0);
  });
});

describe('several people say the same', () => {
  const crowd = async (w, n = AUTO_QUIET.reports, level = 2) => {
    const bad = await guest('Bad'), all = [];
    for (let i = 0; i < n; i++) all.push(await guest(`P${i} x`, level));
    await play(all[0], bad, ...all.slice(1));
    await bad.call('game:say', { text: 'you all are nothing' });
    return { bad, all };
  };
  it('their typed chat is off for a day; the quick phrases still work', async () => {
    const w = await world(), { bad, all } = await crowd(w);
    for (const x of all.slice(0, -1)) await x.call('report:send', { id: bad.session.id, why: 'chat' });
    expect(w.fair.quiet(who(bad))).toBe(null);
    await all.at(-1).call('report:send', { id: bad.session.id, why: 'chat' });
    const r = await bad.call('game:say', { text: 'what?' });
    expect(r).toEqual(quietNow);
    expect(r.until - Date.now()).toBeGreaterThan((AUTO_QUIET.hours - 1) * 3600e3);
    expect(await bad.call('game:chat', { i: 0 })).toEqual({ ok: true });
    w.late += (AUTO_QUIET.hours + 1) * 3600e3;
    expect((await (await back(bad)).call('game:say', { text: 'back again' })).error).not.toBe('chat_off');
  });
  it('not for other reasons, for a name on a list, by people who have never played, or if nothing was typed', async () => {
    const w = await world(), { bad, all } = await crowd(w);
    for (const x of all) await x.call('report:send', { id: bad.session.id, why: 'cheat' });
    expect(w.fair.quiet(who(bad))).toBe(null);
    const m = await member(w, 'Mia');
    server.fair.said.set(who(m), [[Date.now(), 'hi']]);
    for (const x of all) await x.call('report:send', { name: 'Mia', why: 'chat' });
    expect(w.fair.quiet(who(m))).toBe(null);
  });
  it('...nor by three fresh windows somebody has opened for it', async () => {
    const w = await world(), { bad, all } = await crowd(w, 4, 1);
    for (const x of all) await x.call('report:send', { id: bad.session.id, why: 'chat' });
    expect((await w.open())[0].reports).toHaveLength(4); // (the owner sees them all the same)
    expect(w.fair.quiet(who(bad))).toBe(null);
  });
});

describe('blocking', () => {
  it('a guest: the others in the room are told apart, trades are refused, and both don\'t meet by chance again', async () => {
    const w = await world(), a = await guest('Ann'), b = await guest('Ben');
    await play(a, b);
    const r = await a.call('block:set', { id: b.session.id, on: true });
    expect(await a.waitFor('room:blocked')).toEqual({ ids: [b.session.id] });
    expect(got(b, 'room:blocked')).toEqual([]);
    expect(await b.call('game:trade', { t: 'ask', p: a.session.id })).toEqual({ ok: false, error: 'cannot_trade' });
    expect(await a.call('game:trade', { t: 'ask', p: b.session.id })).toEqual({ ok: false, error: 'cannot_trade' });
    await a.call('lobby:leave'); await b.call('lobby:leave');
    const mine = await b.call('lobby:quick', { mode: 'coop' });
    expect((await a.call('lobby:quick', { mode: 'coop' })).room.code).not.toBe(mine.room.code);
    await a.call('lobby:leave');
    // the list lives on their device, and comes along the next time
    const again = await guest('Ann', 2, { blocked: [r.who] });
    expect((await again.call('lobby:quick', { mode: 'coop' })).room.code).not.toBe(mine.room.code);
    await again.call('lobby:leave');
    expect(await again.call('block:set', { who: r.who, on: false })).toEqual({ ok: true, who: r.who, name: null });
    expect((await again.call('lobby:quick', { mode: 'coop' })).room.code).toBe(mine.room.code);
    expect(w.files('')).toEqual([]); // (nothing about it is kept on the server)
  });

  it('trading works for everybody else', async () => {
    await world();
    const a = await guest('Ann'), b = await guest('Ben');
    await play(a, b);
    const r = await a.call('game:trade', { t: 'ask', p: b.session.id });
    expect(r.ok ? r.s : r.error).toEqual(r.ok ? TRADE.wait : 'too_far');
  });

  it('accounts: no friends any more, no invites, and nothing is heard of a new request', async () => {
    const w = await world(), a = await member(w, 'Ann'), b = await member(w, 'Ben');
    await a.call('friends:request', { username: 'Ben' }); await b.call('friends:accept', { username: 'Ann' });
    const { room } = await b.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect((await b.call('friends:invite', { username: 'Ann' })).ok).toBe(true);
    expect(await a.call('block:set', { name: 'Ben', on: true })).toEqual({ ok: true, who: who(b), name: 'Ben' });
    expect((await a.call('friends:list')).friends).toEqual([]);
    expect((await b.call('friends:list')).friends).toEqual([]);
    expect(server.accounts.invites.size).toBe(0);
    expect(await b.call('friends:invite', { username: 'Ann' })).toEqual({ ok: false, error: 'not_friends' });
    // Ben asks again: he isn't told that he is blocked, she doesn't hear about it
    expect(await b.call('friends:request', { username: 'Ann' })).toEqual({ ok: true, status: 'outgoing' });
    await sleep(50);
    expect(got(a, 'friends:asked')).toEqual([]);
    expect((await a.call('friends:list')).friends).toEqual([]);
    expect(await a.call('friends:request', { username: 'Ben' })).toEqual({ ok: false, error: 'you_blocked_them' });
    // it is still so on another device, and until she takes it back
    const phone = await member(w, 'Ann');
    expect(phone.session.blocked).toEqual([who(b)]);
    expect(await phone.call('block:list')).toEqual({ ok: true, list: [{ who: who(b), name: 'Ben' }] });
    await phone.call('block:set', { who: who(b), on: false });
    expect((await a.call('friends:list')).friends).toEqual([expect.objectContaining({ username: 'Ben', status: 'incoming' })]);
    expect((await member(w, 'Ann')).session.blocked).toEqual([]);
    expect(room.code).toBeTruthy();
  });

  it('clan chat: what they write doesn\'t come, neither at once nor later', async () => {
    const w = await world(), a = await member(w, 'Ann'), b = await member(w, 'Ben'), c = await member(w, 'Cem');
    await a.call('clan:create', { name: 'Night Owls', tag: 'OWL' });
    for (const x of [b, c]) await x.call('clan:join', { tag: 'OWL' });
    await a.call('block:set', { name: 'Ben', on: true });
    await b.call('clan:chat', { text: 'from Ben' }); await c.call('clan:chat', { text: 'from Cem' });
    await a.waitFor('clan:msg', (m) => m.text === 'from Cem');
    expect(got(a, 'clan:msg').map((m) => m.text)).toEqual(['from Cem']);
    expect(got(c, 'clan:msg').map((m) => m.text)).toEqual(['from Ben', 'from Cem']);
    const mine = await a.call('clan:get'), theirs = await c.call('clan:get');
    expect(mine.chat.map((m) => m.text)).toEqual(['from Cem']);
    expect(theirs.chat.map((m) => m.text)).toEqual(['from Ben', 'from Cem']);
    expect(JSON.stringify(theirs)).not.toContain(who(b));
    expect(mine.clan.members.map((m) => [m.username, !!m.blocked])).toEqual([['Ann', false], ['Ben', true], ['Cem', false]]);
  });

  it('what somebody has blocked as a guest stays blocked when they sign in', async () => {
    const w = await world(), a = await guest('Ann'), b = await guest('Ben');
    await play(a, b);
    const r = await a.call('block:set', { id: b.session.id, on: true });
    const m = await member(w, 'Mia', { blocked: [r.who] });
    expect(m.session.blocked).toEqual([r.who]);
    expect((await member(w, 'Mia')).session.blocked).toEqual([r.who]);
    expect((await m.call('block:list')).list).toEqual([{ who: r.who, name: null }]); // (guests have no name in the database)
  });

  it('not oneself, not nobody, and not without an end', async () => {
    const w = await world(), a = await member(w, 'Ann');
    expect(await a.call('block:set', { name: 'Ann', on: true })).toEqual({ ok: false, error: 'that_is_you' });
    expect(await a.call('block:set', { name: 'Nobody', on: true })).toEqual({ ok: false, error: 'user_not_found' });
    const s = server.sessions.get(a.session.id);
    for (let i = 0; i < BLOCK_MAX; i++) s.blocked.add(tokens.who('g', `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`));
    w.repo.register('Ben');
    expect(await a.call('block:set', { name: 'Ben', on: true })).toEqual({ ok: false, error: 'too_many_blocked' });
  });
});

describe('the owner of the game', () => {
  const owner = async (w) => { const o = await member(w, 'Boss'); expect(await o.call('owner:code', { code: CODE.toLowerCase() })).toEqual({ ok: true }); return o; };
  const reported = async (w, why = 'chat') => {
    const a = await guest('Ann'), b = await guest('Ben');
    await play(a, b);
    await b.call('game:say', { text: 'rude words' });
    await a.call('report:send', { id: b.session.id, why });
    return { a, b, about: who(b) };
  };

  it('is whoever knows the code, once, and stays it', async () => {
    const w = await world(), g = await guest('Ann'), m = await member(w, 'Mia');
    expect(await g.call('owner:code', { code: CODE })).toEqual({ ok: false, error: 'not_signed_in' });
    expect(await m.call('owner:code', { code: 'WRONG-CODE' })).toEqual({ ok: false, error: 'wrong_code' });
    for (const x of [g, m]) for (const [ev, d] of [['owner:list', {}], ['owner:decide', { about: who(g), verdict: 'out' }], ['owner:undo', { act: `${who(g)}.out.0` }]]) expect(await x.call(ev, d)).toEqual({ ok: false, error: 'not_the_owner' });
    await owner(w);
    expect(await m.call('owner:code', { code: CODE })).toEqual({ ok: false, error: 'code_used' });
    const again = await member(w, 'Boss');
    expect(again.session.owner).toBe(true);
    expect(await again.waitFor('owner:news')).toEqual({ n: 0 });
    expect(m.session.owner).toBe(undefined);
    expect(server.sessions.get(again.session.id).owned).not.toContain('game_owner'); // (nothing for the wardrobe)
  });

  it('without a code on the server nobody can become it', async () => {
    const w = await world({ config: { ownerCode: '' } }), m = await member(w, 'Mia');
    expect(await m.call('owner:code', { code: 'ANYTHING-AT-ALL' })).toEqual({ ok: false, error: 'wrong_code' });
  });

  it('sees who was reported for what, but not by whom', async () => {
    const w = await world(), { a, about } = await reported(w), o = await owner(w);
    const r = await o.call('owner:list', {});
    expect(r).toMatchObject({ ok: true, total: 1, cases: [{ about, name: 'Ben', kind: 'guest', why: { chat: 1 }, by: 1, lines: [[expect.any(Number), 'rude words']], mode: 'coop', lv: 2 }] });
    expect(JSON.stringify(r)).not.toContain(who(a));
    expect(await (await member(w, 'Boss')).waitFor('owner:news')).toEqual({ n: 1 });
  });

  it('nothing wrong: the case is closed, and an automatic stop with it', async () => {
    const w = await world(), { b, about } = await reported(w), o = await owner(w);
    await w.fair._decide({ about, name: 'Ben' }, 'auto', Date.now() + DAY);
    expect(await b.call('game:say', { text: 'hello?' })).toEqual(quietNow);
    expect((await o.call('owner:list', {})).cases[0].quiet).toBeGreaterThan(Date.now());
    expect(await o.call('owner:decide', { about, verdict: 'fine' })).toEqual({ ok: true });
    expect((await (await back(b)).call('game:say', { text: 'hello?' })).error).not.toBe('chat_off'); // (at most: too fast)
    expect((await o.call('owner:list', {})).cases).toEqual([]);
    expect((await o.call('owner:list', { done: true })).cases[0]).toMatchObject({ name: 'Ben', verdict: 'fine' });
    expect(await o.call('owner:decide', { about, verdict: 'fine' })).toEqual({ ok: false, error: 'no_report' });
  });

  it('chat off for a week or for good, and on again', async () => {
    const w = await world(), { b, about } = await reported(w), o = await owner(w);
    await o.call('owner:decide', { about, verdict: 'quiet' });
    const r = await b.call('game:say', { text: 'hello?' });
    expect(Math.round((r.until - Date.now()) / DAY)).toBe(VERDICTS.quiet[1]);
    w.late += 8 * DAY;
    expect(w.fair.quiet(about)).toBe(null);
    await w.fair._decide({ about, name: 'Ben' }, 'quiet', 0);
    expect(await (await back(b)).call('game:say', { text: 'hello?' })).toEqual({ ok: false, error: 'chat_off', until: 0 });
    expect(w.files('acts')).toHaveLength(1); // (the newer one takes the place of the older)
    const act = w.files('acts')[0].slice(5, -5);
    expect(await o.call('owner:undo', { act })).toEqual({ ok: true });
    expect(w.fair.quiet(about)).toBe(null);
    expect(w.files('acts')).toEqual([]);
  });

  it('a decision that was taken can be taken back from the list of the past', async () => {
    const w = await world(), { about } = await reported(w), o = await owner(w);
    await o.call('owner:decide', { about, verdict: 'mute' });
    const [past] = (await o.call('owner:list', { done: true })).cases;
    expect(past).toMatchObject({ verdict: 'mute', quiet: 0, act: `${about}.quiet.0` });
    expect(await o.call('owner:undo', { act: past.act })).toEqual({ ok: true });
    const [now] = (await o.call('owner:list', { done: true })).cases;
    expect(now.act).toBe(undefined);
    expect(now.quiet).toBe(undefined);
  });

  it('out: they are gone at once and can\'t come back, not even after a restart', async () => {
    const w = await world(), { a, b, about } = await reported(w), o = await owner(w), token = b.session.progress, seat = b.session.token;
    const gone = new Promise((resolve) => b.socket.once('disconnect', resolve));
    await o.call('owner:decide', { about, verdict: 'out' });
    await gone;
    expect(got(b, 'session:out')).toHaveLength(1);
    await a.waitFor('room:state', (r) => r.members.length === 1);
    expect(await refused({ username: 'Ben', progress: token })).toBe('shut_out');
    expect(await refused({ username: 'Ben', reconnectToken: seat, progress: token })).toBe('shut_out');
    expect(await refused({ username: 'Somebody', progress: tokens.sign(5) })).toBe(null);
    await server.close();
    const next = await world({ repo: w.repo, store: w.store });
    expect(await refused({ username: 'Benny', progress: token })).toBe('shut_out');
    const [act] = next.files('acts');
    await (await member(next, 'Boss')).call('owner:undo', { act: act.slice(5, -5) });
    expect(await refused({ username: 'Benny', progress: token })).toBe(null);
  });

  it('an account that is out stays out on every device', async () => {
    const w = await world(), a = await member(w, 'Ann'), b = await member(w, 'Ben'), o = await owner(w), about = who(b);
    await a.call('report:send', { name: 'Ben', why: 'cheat' });
    await o.call('owner:decide', { about, verdict: 'out' });
    expect(await refused({ accessToken: b.account.token })).toBe('shut_out');
  });

  it('takes a bad name away: an account gets another one, and nobody can take it again', async () => {
    const w = await world(), a = await member(w, 'Ann'), b = await member(w, 'Bad Name'), o = await owner(w), about = who(b);
    await a.call('report:send', { name: 'Bad Name', why: 'name' });
    expect(await o.call('owner:decide', { about, verdict: 'name' })).toEqual({ ok: true });
    const { username } = await b.waitFor('name:gone');
    expect(username).toMatch(/^player_[0-9a-f]{6}$/);
    expect((await w.repo.getProfile(b.account.id)).username).toBe(username);
    expect(await b.call('account:name', { username: 'B4d_name' })).toEqual({ ok: false, error: 'name_not_allowed' });
    expect(await b.call('account:name', { username: 'Better Name' })).toEqual({ ok: true, username: 'Better Name' });
    expect(await refused({ username: 'BAD NAME' })).toBe('name_not_allowed');
    // put back past the game (the database lets people change their own name): nobody sees it
    w.repo.users.get(b.account.id).username = 'Bad Name';
    expect((await a.call('leaderboard:get', { sort: 'kills' })).rows.map((r) => r.username)).toEqual(expect.arrayContaining(['Ann', 'Player']));
    const back = await join({ accessToken: b.account.token });
    expect(back.session.username).toMatch(/^Player [0-9a-f]{4}$/);
    // taken back: the name is free again
    const [past] = (await o.call('owner:list', { done: true })).cases;
    expect(past.act).toBe(`${about}.name.${plainName('Bad Name')}`);
    await o.call('owner:undo', { act: past.act });
    expect(await refused({ username: 'BAD NAME' })).toBe(null);
  });

  it('...a guest has to choose another one the next time', async () => {
    const w = await world(), { b, about } = await reported(w, 'name'), o = await owner(w);
    await o.call('owner:decide', { about, verdict: 'name' });
    expect(server.sessions.get(b.session.id).username).toMatch(/^Player \d{4}$/);
    expect(await refused({ username: 'Ben', progress: b.session.progress })).toBe('name_not_allowed');
    expect(await refused({ username: 'Benjamin', progress: b.session.progress })).toBe(null);
  });

  it('...and a clan goes on under a neutral one', async () => {
    const w = await world(), a = await member(w, 'Ann'), b = await member(w, 'Ben'), o = await owner(w);
    await b.call('clan:create', { name: 'Rude Name', tag: 'RUD' });
    await b.call('clan:chat', { text: 'still here' });
    await a.call('report:send', { clan: 'RUD', why: 'name' });
    expect(await o.call('owner:decide', { about: 'clan-RUD', verdict: 'out' })).toEqual({ ok: false, error: 'invalid_request' });
    expect(await o.call('owner:decide', { about: 'clan-RUD', verdict: 'name' })).toEqual({ ok: true });
    const { tag } = await b.waitFor('clan:new'), mine = await b.call('clan:get');
    expect(tag).toMatch(/^C[A-Z0-9]{3}$/);
    expect(mine.clan).toMatchObject({ tag, name: expect.stringMatching(/^Clan \d{4}$/), owner: true });
    expect(mine.chat.map((m) => m.text)).toEqual(['still here']);
    expect(await a.call('clan:create', { name: 'rude name', tag: 'RUD' })).toEqual({ ok: false, error: 'name_not_allowed' });
  });

  it('an account that is deleted takes the reports about it along', async () => {
    const w = await world(), a = await member(w, 'Ann'), b = await member(w, 'Ben'), o = await owner(w), about = who(b);
    for (const why of ['chat', 'name']) { await a.call('report:send', { name: 'Ben', why }); if (why === 'chat') await o.call('owner:decide', { about, verdict: 'mute' }); }
    await a.call('report:send', { name: 'Boss', why: 'other' });
    expect(JSON.stringify(w.files(''))).toContain(about);
    expect(await b.call('account:delete', { sure: true })).toEqual({ ok: true });
    await sleep(50);
    expect(JSON.stringify(w.files(''))).not.toContain(about);
    expect(w.files('open')).toHaveLength(1);
  });
});

describe('when the storage doesn\'t answer', () => {
  it('people can still come in and play, and it is tried again', async () => {
    const store = new MemoryReports(), list = store.list.bind(store);
    store.list = async () => { throw new Error('away'); };
    const w = await world({ store }), a = await guest('Ann');
    expect(a.session.username).toBe('Ann');
    store.list = list;
    const about = who(a);
    await store.put(`acts/${about}.quiet.0.json`, {});
    w.late += 2 * 60e3;
    await guest('Ben');
    expect(w.fair.quiet(about)).toBe(0);
  });
  it('...even when it hangs', async () => {
    const store = new MemoryReports();
    store.list = () => new Promise(() => {});
    await world({ store });
    const t = Date.now(), a = await guest('Ann');
    expect(a.session.username).toBe('Ann');
    expect(Date.now() - t).toBeLessThan(6000);
  }, 10000);
});

const repos = {
  'in memory': async (names) => { const repo = new MemoryRepo(); return { repo, ids: names.map((n) => repo.register(n).id) }; },
  'in the real tables': async (names) => { const client = await pgClient(), ids = []; for (const n of names) ids.push(await client.user(randomUUID(), n)); return { repo: new SupabaseRepo({ client }), ids }; },
};
describe.each(Object.keys(repos))('what the accounts keep for it (%s)', (kind) => {
  it('names, friends, clans and the numbers for blocking', async () => {
    const { repo, ids: [ann, ben, cem] } = await repos[kind](['Ann', 'Ben_1', 'Cem']);
    expect(await repo.accountByName('ben_1')).toEqual({ id: ben, username: 'Ben_1' });
    expect(await repo.accountByName('benx1')).toBeFalsy(); // ("_" is a letter, not "any letter")
    expect([...(await repo.namesOf([ann, cem, randomUUID()]))].sort()).toEqual([[ann, 'Ann'], [cem, 'Cem']].sort());
    // friends, or one has asked: either way it is over, and nobody else is touched
    for (const [a, b] of [[ann, 'Ben_1'], [cem, 'Ann']]) expect((await repo.requestFriend(a, b)).ok).toBe(true);
    await repo.acceptFriend(ben, 'Ann');
    await repo.unfriend(ben, ann);
    expect((await repo.listFriends(ann)).map((f) => f.username)).toEqual(['Cem']);
    await repo.unfriend(ann, cem);
    expect(await repo.listFriends(cem)).toEqual([]);
    await repo.unfriend(ann, cem); // (nothing left: fine)
    // clans
    await repo.createClan(ann, 'Rude Name', 'RUD'); await repo.createClan(ben, 'Night Owls', 'OWL');
    expect(await repo.clanByTag('RUD')).toEqual({ name: 'Rude Name', tag: 'RUD' });
    expect(await repo.clanByTag('NIX')).toBeFalsy();
    expect(await repo.renameClan('RUD', 'Clan 1234', 'OWL')).toBe(false);
    expect(await repo.renameClan('RUD', 'night owls', 'C123')).toBe(false);
    expect(await repo.renameClan('NIX', 'Clan 1234', 'C123')).toBe(false);
    expect(await repo.renameClan('RUD', 'Clan 1234', 'C123')).toBe(true);
    expect((await repo.getClan(ann)).clan).toMatchObject({ name: 'Clan 1234', tag: 'C123', owner: true });
    // whom somebody has blocked: read together with what they own
    const item = `block_${tokens.who('a', ben)}`;
    expect(await repo.moveMark(ann, item, 0, 1)).toBe(true);
    expect(await repo.moveMark(ann, item, 0, 1)).toBe(false);
    expect(await repo.ownedItems(ann)).toEqual([item]);
    await repo.moveMark(ann, item, 1, 0);
    expect(await repo.ownedItems(ann)).toEqual([]);
    await repo.moveMark(ann, item, 0, 1);
    expect(await repo.ownedItems(ann)).toEqual([item]);
    expect(await repo.ownedItems(ben)).toEqual([]);
  }, 60000);
});

describe('the words for it', () => {
  it('every reason has a name and says what is meant; the checks know them all', () => {
    for (const id of REPORT_IDS) { expect(REPORTS[id][0].length).toBeLessThan(18); expect(reportSchema.safeParse({ id: 'x', why: id }).success).toBe(true); }
    for (const v of Object.keys(VERDICTS)) expect(ownerActSchema.safeParse({ about: `g${'a'.repeat(32)}`, verdict: v }).success).toBe(true);
    expect(blockSchema.safeParse({ who: `a${'b'.repeat(32)}`, on: true }).success).toBe(false); // (only somebody they have met, or by name)
  });
  it('a name in its plain form', () => {
    expect(['Bob', 'B0B', 'b_o_b', 'Boob'].map(plainName)).toEqual(['bob', 'bob', 'bob', 'bob']);
    expect(plainName('Bad Name')).toBe('badname');
  });
});
