import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { startServer, TestClient } from './helpers.js';
import { ROOM_CODE_ALPHABET } from '@zd/shared';

let server;
const clients = [];
const connect = async (name, extra) => {
  const c = await TestClient.connect(server.url, name, extra);
  clients.push(c);
  return c;
};
beforeAll(async () => { server = await startServer(); });
afterAll(async () => { await server.close(); });
afterEach(() => { clients.splice(0).forEach((c) => c.close()); });

describe('authentication', () => {
  it('issues a session with id + private token', async () => {
    const c = await connect('Alice');
    expect(c.session.username).toBe('Alice');
    expect(c.session.token).toMatch(/^[0-9a-f]{48}$/);
  });
  it('rejects invalid usernames and missing usernames', async () => {
    await expect(TestClient.connect(server.url, '<script>')).rejects.toThrow();
    await expect(TestClient.connect(server.url, 'x')).rejects.toThrow();
    await expect(TestClient.connect(server.url, undefined)).rejects.toThrow();
  });
  it('does not trust a client-presented access token when verification is unavailable', async () => {
    await expect(TestClient.connect(server.url, undefined, { accessToken: 'fake.jwt.token' })).rejects.toThrow();
  });
  it('unknown reconnect token falls back to a fresh guest session', async () => {
    const c = await connect('Alice', { reconnectToken: 'a'.repeat(48) });
    expect(c.session.token).not.toBe('a'.repeat(48));
  });
});

describe('rooms', () => {
  it('creates a private room with an unambiguous, hard-to-guess code', async () => {
    const a = await connect('Alice');
    const res = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect(res.ok).toBe(true);
    expect(res.room.code).toHaveLength(6);
    expect([...res.room.code].every((ch) => ROOM_CODE_ALPHABET.includes(ch))).toBe(true);
    expect(res.room.leaderId).toBe(a.session.id);
    expect(res.room.members).toHaveLength(1);
  });
  it('generates unique codes', async () => {
    const codes = new Set();
    for (let i = 0; i < 300; i++) codes.add(server.rooms._newCode());
    expect(codes.size).toBe(300);
  });
  it('joins a private room by code (case-insensitive) and notifies both members', async () => {
    const a = await connect('Alice'), b = await connect('Bobby');
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    const res = await b.call('lobby:join', { code: room.code.toLowerCase() });
    expect(res.ok).toBe(true);
    const st = await a.waitFor('room:state', (s) => s.members.length === 2);
    expect(st.members.map((m) => m.name).sort()).toEqual(['Alice', 'Bobby']);
    expect(st.members.every((m) => m.connected)).toBe(true);
  });
  it('rejects bad / unknown codes and malformed payloads', async () => {
    const a = await connect('Alice');
    expect((await a.call('lobby:join', { code: 'ZZZZZZ' })).error).toBe('room_not_found');
    expect((await a.call('lobby:join', { code: 'nope' })).error).toBe('invalid_request');
    expect((await a.call('lobby:create', { mode: 'battle-royale', isPrivate: true })).error).toBe('invalid_request');
    expect((await a.call('lobby:create', { mode: 'coop', isPrivate: true, admin: true })).error).toBe('invalid_request');
  });
  it('enforces capacity of 6', async () => {
    const cs = [];
    for (let i = 0; i < 7; i++) cs.push(await connect('Player' + i));
    const { room } = await cs[0].call('lobby:create', { mode: 'coop', isPrivate: true });
    for (let i = 1; i < 6; i++) expect((await cs[i].call('lobby:join', { code: room.code })).ok).toBe(true);
    expect((await cs[6].call('lobby:join', { code: room.code })).error).toBe('room_full');
  });
  it('private rooms are not listed; public listing leaks no tokens or ids', async () => {
    const a = await connect('Alice'), b = await connect('Bobby'), c = await connect('Carol');
    const priv = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    const pub = await b.call('lobby:create', { mode: 'competitive', isPrivate: false });
    const { rooms } = await c.call('lobby:list');
    expect(rooms.find((r) => r.code === priv.room.code)).toBeUndefined();
    const listed = rooms.find((r) => r.code === pub.room.code);
    expect(listed).toMatchObject({ mode: 'competitive', players: 1, capacity: 6, leader: 'Bobby' });
    const json = JSON.stringify(rooms);
    expect(json).not.toContain(b.session.token);
    expect(json).not.toContain(b.session.id);
    expect(Object.keys(listed).sort()).toEqual(['bots', 'capacity', 'code', 'leader', 'mode', 'players', 'ranked', 'stage', 'theme']);
    const { rooms: onlyCoop } = await c.call('lobby:list', { mode: 'coop' });
    expect(onlyCoop.find((r) => r.code === pub.room.code)).toBeUndefined();
  });
  it('quick match pairs compatible modes and separates incompatible ones', async () => {
    const a = await connect('Alice'), b = await connect('Bobby'), c = await connect('Carol');
    const ra = await a.call('lobby:quick', { mode: 'coop' });
    const rb = await b.call('lobby:quick', { mode: 'coop' });
    const rc = await c.call('lobby:quick', { mode: 'competitive' });
    expect(rb.room.code).toBe(ra.room.code);
    expect(rb.room.members).toHaveLength(2);
    expect(rc.room.code).not.toBe(ra.room.code);
  });
  it('a player can only be in one room', async () => {
    const a = await connect('Alice');
    await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect((await a.call('lobby:quick', { mode: 'coop' })).error).toBe('already_in_room');
  });
  it('leader leaving hands leadership over; last player leaving deletes the room', async () => {
    const a = await connect('Alice'), b = await connect('Bobby');
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    await b.call('lobby:join', { code: room.code });
    await a.call('lobby:leave');
    const st = await b.waitFor('room:state', (s) => s.members.length === 1);
    expect(st.leaderId).toBe(b.session.id);
    await b.call('lobby:leave');
    expect(server.rooms.rooms.has(room.code)).toBe(false);
  });
  it('only the leader changes mode / starts; readiness and min players are enforced', async () => {
    const a = await connect('Alice'), b = await connect('Bobby');
    const { room } = await a.call('lobby:create', { mode: 'competitive', isPrivate: true });
    expect((await a.call('lobby:start')).error).toBe('not_enough_players');
    await b.call('lobby:join', { code: room.code });
    expect((await b.call('lobby:setMode', { mode: 'coop' })).error).toBe('not_leader');
    expect((await b.call('lobby:start')).error).toBe('not_leader');
    expect((await a.call('lobby:start')).error).toBe('players_not_ready');
    await b.call('lobby:ready', { ready: true });
    expect((await a.call('lobby:start')).ok).toBe(true);
    expect((await a.call('lobby:start')).error).toBe('not_in_lobby');
  });
  it('cannot join a match already in progress', async () => {
    const a = await connect('Alice'), c = await connect('Carol');
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: false });
    await a.call('lobby:start');
    expect((await c.call('lobby:join', { code: room.code })).error).toBe('match_in_progress');
    expect((await c.call('lobby:list')).rooms.find((r) => r.code === room.code)).toBeUndefined();
  });
  it('rate limits lobby spam', async () => {
    const a = await connect('Alice');
    const results = [];
    for (let i = 0; i < 40; i++) results.push((await a.call('lobby:list')).error);
    expect(results).toContain('rate_limited');
  });
});
