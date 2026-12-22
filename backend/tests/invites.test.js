import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { startServer, TestClient, sleep } from './helpers.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';

let server, repo, ann, ben, cat;
const clients = [];
beforeAll(async () => {
  repo = new MemoryRepo();
  [ann, ben, cat] = ['Ann', 'Ben', 'Cat'].map((n) => repo.register(n));
  server = await startServer({ accountRepo: repo, reconnectGraceMs: 60, lobbyGraceMs: 500, standInMs: 150, gameRules: { firstPrepSeconds: 9999 } });
  const befriend = async (a, name, b, back) => { await repo.requestFriend(a.id, name); await repo.acceptFriend(b.id, back); };
  await befriend(ann, 'Ben', ben, 'Ann');
  await befriend(ann, 'Cat', cat, 'Ann');
});
afterAll(async () => { await server.close(); });
afterEach(async () => {
  for (const c of clients.splice(0)) { if (c.socket.connected) await c.call('lobby:leave'); c.close(); }
  server.accounts.invites.clear();
  await sleep(90);
  for (const r of [...server.rooms.rooms.values()]) server.rooms._destroy(r);
});

/** Signs in and collects what arrives about friends from the first moment on. */
const signIn = async (who, auth = {}) => {
  const c = new TestClient(server.url, { accessToken: who.token, ...auth });
  c.got = [];
  c.socket.onAny((ev, p) => { if (ev.startsWith('friends:')) c.got.push([ev, p]); });
  await c.ready(); clients.push(c);
  return c;
};
const lobby = async (c, o = {}) => (await c.call('lobby:create', { mode: 'coop', isPrivate: true, ...o })).room;
const invites = (c) => c.got.filter(([ev]) => ev === 'friends:invited').map(([, p]) => p);

describe('friend invites into the lobby', () => {
  it('a friend who only has the menu open is online, gets the invite and comes in', async () => {
    const a = await signIn(ann), b = await signIn(ben);
    const room = await lobby(a);
    expect((await a.call('friends:list')).friends.find((f) => f.username === 'Ben')).toEqual({ username: 'Ben', status: 'friend', online: true, at: 'menu' });
    expect(await a.call('friends:invite', { username: 'ben' })).toEqual({ ok: true, online: true });
    await sleep(60);
    expect(invites(b)).toEqual([{ from: 'Ann', code: room.code, mode: 'coop' }]);
    const r = await b.call('lobby:join', { code: room.code });
    expect(r.room.members.map((m) => [m.name, m.acc])).toEqual([['Ann', true], ['Ben', true]]);
    expect((await a.call('friends:invite', { username: 'Ben' })).error).toBe('already_here');
    expect(server.accounts.invites.size).toBe(0); // answered
  });

  it('from another lobby you move straight over, but only if there is a place', async () => {
    const a = await signIn(ann), b = await signIn(ben);
    const theirs = await lobby(a), own = await lobby(b);
    expect((await b.call('lobby:join', { code: theirs.code })).error).toBe('already_in_room'); // never by accident
    const r = await b.call('lobby:join', { code: theirs.code, move: true });
    expect(r.room.code).toBe(theirs.code);
    expect(server.rooms.rooms.has(own.code)).toBe(false); // nobody left in it
    const c = await signIn(cat), mine = await lobby(c);
    vi.spyOn(server.rooms.rooms.get(theirs.code).members, 'size', 'get').mockReturnValue(6);
    expect((await c.call('lobby:join', { code: theirs.code, move: true })).error).toBe('room_full');
    expect(server.rooms.rooms.get(mine.code).members.has(c.session.id)).toBe(true); // still in their own
    expect((await c.call('lobby:join', { code: 'ZZZZZZ', move: true })).error).toBe('room_not_found');
  });

  it('an invite waits for a friend who is away, and is not shown again once answered', async () => {
    const a = await signIn(ann), room = await lobby(a);
    expect(await a.call('friends:invite', { username: 'Ben' })).toEqual({ ok: true, online: false });
    const b = await signIn(ben); await sleep(60);
    expect(invites(b)).toEqual([{ from: 'Ann', code: room.code, mode: 'coop' }]);
    await b.call('friends:decline', { code: room.code }); await sleep(60);
    expect(a.got).toContainEqual(['friends:declined', { from: 'Ben' }]);
    b.close(); await sleep(120);
    const again = await signIn(ben); await sleep(60);
    expect(invites(again)).toEqual([]);
  });

  it('nothing waits for a lobby that is gone, full or playing, or for longer than a quarter of an hour', async () => {
    const a = await signIn(ann), room = await lobby(a);
    await a.call('friends:invite', { username: 'Ben' });
    const list = server.accounts.invites.get(ben.id);
    list[0].at -= 16 * 60e3;
    let b = await signIn(ben); await sleep(60);
    expect(invites(b)).toEqual([]);
    b.close(); await sleep(120);
    list[0].at = Date.now();
    await a.call('lobby:start');
    expect((await a.call('friends:invite', { username: 'Cat' })).error).toBe('match_in_progress');
    b = await signIn(ben); await sleep(60);
    expect(invites(b)).toEqual([]);
    expect((await b.call('lobby:join', { code: room.code })).error).toBe('match_in_progress');
  });

  it('the friends list says where they are; the code only of lobbies that are open to all', async () => {
    const a = await signIn(ann), b = await signIn(ben), c = await signIn(cat);
    const at = async (n) => (await a.call('friends:list')).friends.find((f) => f.username === n);
    const open = await lobby(b, { isPrivate: false });
    await lobby(c);
    expect(await at('Ben')).toMatchObject({ at: 'lobby', code: open.code });
    expect(await at('Cat')).toEqual({ username: 'Cat', status: 'friend', online: true, at: 'lobby' });
    await c.call('lobby:start');
    expect(await at('Cat')).toMatchObject({ at: 'match' });
    b.close(); await sleep(60);
    expect(await at('Ben')).toEqual({ username: 'Ben', status: 'friend', online: false });
  });

  it('strangers and guests can neither invite nor be invited', async () => {
    const b = await signIn(ben), g = await TestClient.connect(server.url, 'Guesty'); clients.push(g);
    await lobby(b); await lobby(g);
    expect((await b.call('friends:invite', { username: 'Cat' })).error).toBe('not_friends');
    expect((await b.call('friends:invite', { username: 'Guesty' })).error).toBe('not_friends');
    expect((await g.call('friends:invite', { username: 'Ben' })).error).toBe('not_signed_in');
    expect((await g.call('friends:decline', { code: 'ZZZZZZ' })).ok).toBe(true);
  });
});

describe('sending the link takes a while: the lobby waits', () => {
  it('the host is gone for longer than a match would wait, a friend comes in, the host is back and leads', async () => {
    const h = await TestClient.connect(server.url, 'Host'), room = await lobby(h);
    h.close(); await sleep(150); // (a lost connection is kept for 60 ms here)
    const f = await TestClient.connect(server.url, 'Friend'); clients.push(f);
    const r = await f.call('lobby:join', { code: room.code });
    expect(r.room.members.map((m) => [m.name, m.connected])).toEqual([['Host', false], ['Friend', true]]);
    expect(r.room.leaderId).toBe(h.session.id);
    const back = await new TestClient(server.url, { username: 'Host', reconnectToken: h.session.token }).ready(); clients.push(back);
    await sleep(60);
    expect(back.session.id).toBe(h.session.id);
    expect(back.room).toMatchObject({ code: room.code, leaderId: h.session.id });
    expect(back.room.members.every((m) => m.connected)).toBe(true);
  });

  it('after a while somebody else may start, and the host gets the lead back when they return', async () => {
    const h = await TestClient.connect(server.url, 'Host'), room = await lobby(h);
    h.close(); await sleep(40);
    const f = await TestClient.connect(server.url, 'Friend'); clients.push(f);
    await f.call('lobby:join', { code: room.code });
    await sleep(220);
    expect(f.room.leaderId).toBe(f.session.id);
    const back = await new TestClient(server.url, { username: 'Host', reconnectToken: h.session.token }).ready(); clients.push(back);
    await sleep(60);
    expect(f.room.leaderId).toBe(h.session.id);
  });

  it('a public lobby whose host is away is not offered to strangers, and ends when nobody comes back', async () => {
    const h = await TestClient.connect(server.url, 'Host'), room = await lobby(h, { isPrivate: false });
    const s = await TestClient.connect(server.url, 'Stranger'); clients.push(s);
    expect((await s.call('lobby:list')).rooms.map((r) => r.code)).toEqual([room.code]);
    h.close(); await sleep(60);
    expect((await s.call('lobby:list')).rooms).toEqual([]);
    expect((await s.call('lobby:quick', { mode: 'coop' })).room.code).not.toBe(room.code);
    expect(server.rooms.rooms.has(room.code)).toBe(true);
    await sleep(550);
    expect(server.rooms.rooms.has(room.code)).toBe(false);
  });

  it('with an account you are back in your lobby or match even if the phone closed the app', async () => {
    const a = await signIn(ann), room = await lobby(a);
    a.close(); await sleep(150);
    let back = await signIn(ann); await sleep(60); // (no reconnect token: the app started anew)
    expect(back.session.id).toBe(a.session.id);
    expect(back.room.code).toBe(room.code);
    await back.call('lobby:start');
    back.close(); await sleep(20);
    back = await signIn(ann); await sleep(60);
    expect(back.init?.code).toBe(room.code);
    const second = await signIn(ann); // a second device while the first one plays: its own session
    expect(second.session.id).not.toBe(back.session.id);
  });
});

describe('friend requests', () => {
  it('reach the other player at once, and both lists are up to date right away', async () => {
    const dan = repo.register('Dan'), eve = repo.register('Eve');
    const d = await signIn(dan), e = await signIn(eve);
    const names = async (c) => (await c.call('friends:list')).friends.map((f) => [f.username, f.status]);
    expect(await names(d)).toEqual([]); expect(await names(e)).toEqual([]); // (both lists have been read once)
    await d.call('friends:request', { username: 'Eve' }); await sleep(60);
    expect(e.got).toEqual([['friends:asked', { from: 'Dan' }]]);
    expect(await names(e)).toEqual([['Dan', 'incoming']]);
    await e.call('friends:accept', { username: 'Dan' }); await sleep(60);
    expect(d.got).toEqual([['friends:new', { from: 'Eve' }]]);
    expect(await names(d)).toEqual([['Eve', 'friend']]);
    await e.call('friends:remove', { username: 'Dan' });
    expect(await names(d)).toEqual([]);
  });
});

describe('staying signed in', () => {
  it('a guest who signs in while waiting in a lobby keeps the place, with the name and progress of the account', async () => {
    const fay = repo.register('Fay');
    await repo.applyMatchResult(fay.id, 'fay1', { mode: 'coop', wave: 4, duration: 60, won: false, kills: 0, deaths: 0, built: 0, gathered: 0, revives: 0, bossKills: 0, xp: 900 });
    const g = await TestClient.connect(server.url, 'Newbie'), other = await TestClient.connect(server.url, 'Other'); clients.push(g, other);
    const room = await lobby(g);
    await other.call('lobby:join', { code: room.code });
    g.close();
    const f = await signIn(fay, { reconnectToken: g.session.token });
    expect(f.session).toMatchObject({ id: g.session.id, username: 'Fay', signedIn: true, stage: 4 });
    expect(f.session.xp).toBeGreaterThanOrEqual(900);
    await sleep(120); // (longer than a lost connection is kept)
    expect(other.room.members.map((m) => [m.name, m.acc, m.connected])).toEqual([['Fay', true, true], ['Other', undefined, true]]);
    expect(other.room.leaderId).toBe(g.session.id);
  });

  it('in a running match a guest stays the guest of this match', async () => {
    const gil = repo.register('Gil');
    const g = await TestClient.connect(server.url, 'Newbie'); clients.push(g);
    const room = await lobby(g);
    await g.call('lobby:start');
    const f = await signIn(gil, { reconnectToken: g.session.token });
    expect(f.session.id).not.toBe(g.session.id);
    expect(server.rooms.rooms.get(room.code).members.has(g.session.id)).toBe(true);
  });

  it('a leftover guest session never replaces the account; the account\'s own session goes on', async () => {
    const g = await TestClient.connect(server.url, 'Ann'); clients.push(g);
    const a = await signIn(ann, { reconnectToken: g.session.token });
    expect(a.session).toMatchObject({ username: 'Ann', signedIn: true });
    expect(a.session.id).not.toBe(g.session.id);
    a.close();
    const back = await signIn(ann, { reconnectToken: a.session.token });
    expect(back.session.id).toBe(a.session.id);
  });
});
