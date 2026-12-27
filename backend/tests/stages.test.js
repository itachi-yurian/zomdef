import { describe, it, expect } from 'vitest';
import { RoomManager } from '../src/networking/RoomManager.js';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { clampStage } from '@zd/shared';

const net = { toRoom() {}, toSession() {}, join() {}, leave() {} };
const mk = () => {
  const map = new Map();
  const sessions = { get: (id) => map.get(id) };
  const add = (id, stage, accountId = null) => { const s = { id, username: id, connected: true, stage, accountId }; map.set(id, s); return s; };
  return { rooms: new RoomManager({ net, config: { maxRooms: 10, tickRate: 20 }, sessions }), add };
};

describe('stage picking in the lobby', () => {
  it('you can only start from waves you have cleared', () => {
    expect(clampStage(9, 4)).toBe(4);
    expect(clampStage(3, 0)).toBe(1);
    const { rooms, add } = mk();
    const a = add('a', 4);
    const r = rooms.createRoom(a, { mode: 'coop', isPrivate: true, stage: 9 });
    expect(r.room.stage).toBe(4); // asked for 9, cleared 4
    expect(r.room.stageMax).toBe(4);
    expect(rooms.setStage(a, 5).error).toBe('stage_locked');
    expect(rooms.setStage(a, 2).ok).toBe(true);
    const b = add('b', 0);
    rooms.joinRoom(b, r.room.code);
    expect(rooms.setStage(b, 1).error).toBe('not_leader');
  });

  it('ranked rooms only allow waves everyone has cleared', () => {
    const { rooms, add } = mk();
    const a = add('a', 10, 'acc-a'), b = add('b', 3, 'acc-b');
    const r = rooms.quickMatch(a, 'coop', true, 8);
    expect(r.room.stage).toBe(8);
    // b joins through quick match only into rooms with the same start wave
    const rb = rooms.quickMatch(b, 'coop', true, 3);
    expect(rb.room.code).not.toBe(r.room.code);
  });

  it('guest progress tokens carry the best cleared wave and cannot be edited', () => {
    const t = new ProgressTokens('secret');
    const tok = t.sign(500, 7);
    expect(t.read(tok)).toEqual({ xp: 500, stage: 7, coins: 0, owned: [], paid: 0, season: null, skills: {}, guest: null });
    const [body, sig] = tok.split('.');
    const forged = Buffer.from(JSON.stringify({ v: 1, xp: 500, st: 99, iat: 1 })).toString('base64url');
    expect(t.read(`${forged}.${sig}`)).toBe(null);
    expect(t.verify(tok)).toBe(500);
    expect(t.read(t.sign(10))).toEqual({ xp: 10, stage: 0, coins: 0, owned: [], paid: 0, season: null, skills: {}, guest: null });
    expect(body.length).toBeGreaterThan(0);
  });
});
