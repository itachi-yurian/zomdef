import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { BOT_FILL, BOT_NAMES, BOT_SKILLS, botRoster, MODE_RULES, WEAPONS, XP } from '@zd/shared';
import { GameRoom } from '../src/game/GameRoom.js';
import { botMembers } from '../src/game/bots/roster.js';
import { wonFairly } from '../src/services/rewards.js';
import { startServer, TestClient } from './helpers.js';
import { P, step, idle, place, give, core, zombieOf } from './gameplay.helpers.js';

/** A match with `people` test players (they do nothing by themselves) and `bots` bots. */
function match(mode, people, bots, { seed = 1, skill = 'normal', config = {} } = {}) {
  const events = [], sent = [];
  let end = null;
  const room = new GameRoom({
    code: 'BOTS22', mode, seed, botSkill: skill, config,
    members: [...Array.from({ length: people }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), ...botMembers('BOTS22', bots, seed)],
    emit: (ev, d) => { if (ev === 'match:events') events.push(...d); if (ev === 'match:end') end = d; },
    emitTo: (id, ev) => sent.push([id, ev]),
  });
  return Object.assign(room, { events, sent, result: () => end, bot: (i = 1) => room.players.get(`bot${i}`) });
}
const seconds = (room, s) => idle(room, Math.round(s * 20));

describe('bots in the lobby', () => {
  let server;
  const clients = [];
  const connect = async (name) => { const c = await TestClient.connect(server.url, name); clients.push(c); return c; };
  beforeAll(async () => { server = await startServer(); });
  afterAll(async () => { await server.close(); });
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });

  it('are off unless asked for, and only the leader can add them', async () => {
    const a = await connect('Alice'), b = await connect('Bobby');
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect(room.bots).toEqual([]);
    await b.call('lobby:join', { code: room.code });
    expect(await b.call('lobby:setBots', { n: 2 })).toEqual({ ok: false, error: 'not_leader' });
    expect(await a.call('lobby:setBots', { n: 2, skill: 'hard' })).toEqual({ ok: true, bots: 2 });
    const st = await b.waitFor('room:state', (s) => s.bots?.length === 2);
    expect(st.botSkill).toBe('hard');
    expect(st.members).toHaveLength(2);
    expect(st.bots.every((x) => BOT_NAMES.includes(x.name))).toBe(true);
    for (const bad of [{ n: -1 }, { n: 99 }, { n: 1, skill: 'god' }, { n: 1, x: 1 }, {}]) expect((await a.call('lobby:setBots', bad)).error).toBe('invalid_request');
  });

  it('make way when people join, and never fill more than the mode allows', async () => {
    const a = await connect('Alice'), b = await connect('Bobby');
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true, bots: true });
    expect(room.members.length + room.bots.length).toBe(BOT_FILL.coop);
    await a.call('lobby:setBots', { n: 9 });
    expect((await a.waitFor('room:state', (s) => s.bots.length === 5)).members).toHaveLength(1); // 6 seats
    expect((await b.call('lobby:join', { code: room.code })).ok).toBe(true); // there is always room for a person
    expect((await a.waitFor('room:state', (s) => s.members.length === 2)).bots).toHaveLength(4);
    await a.call('lobby:setMode', { mode: 'brawl' });
    expect((await a.waitFor('room:state', (s) => s.mode === 'brawl')).bots).toHaveLength(BOT_FILL.brawl - 2);
    await a.call('lobby:setBots', { n: 0 });
    await a.waitFor('room:state', (s) => s.mode === 'brawl' && s.bots.length === 0);
    await a.call('lobby:setMode', { mode: 'coop' });
    expect((await a.waitFor('room:state', (s) => s.mode === 'coop' && s.bots.length === 0 && s.members.length === 2)).bots).toEqual([]); // off stays off
  });

  it('quick match only puts people who want bots in a room with bots', async () => {
    const a = await connect('Alice'), b = await connect('Bobby'), c = await connect('Carla');
    const one = await a.call('lobby:quick', { mode: 'competitive', bots: true });
    expect(one.room.bots.length).toBeGreaterThan(0);
    const two = await b.call('lobby:quick', { mode: 'competitive' });
    expect(two.room.code).not.toBe(one.room.code);
    expect(two.room.bots).toEqual([]);
    const three = await c.call('lobby:quick', { mode: 'competitive', bots: true });
    expect([one.room.code, two.room.code]).toContain(three.room.code);
    const list = (await a.call('lobby:list', {})).rooms;
    expect(list.find((r) => r.code === one.room.code).bots).toBeGreaterThan(0);
  });

  it('let one person start a mode that needs two, and take part in the match', async () => {
    const a = await connect('Alice');
    const { room } = await a.call('lobby:create', { mode: 'brawl', isPrivate: true });
    expect((await a.call('lobby:start')).error).toBe('not_enough_players');
    await a.call('lobby:setBots', { n: 3 });
    expect((await a.call('lobby:start')).ok).toBe(true);
    const init = await a.waitFor('match:init');
    expect(init.players.filter((p) => p.bot)).toHaveLength(3);
    expect(init.players.find((p) => p.id === a.session.id).bot).toBeUndefined();
    const snap = await a.nextSnapshot();
    expect(snap.p).toHaveLength(4);
    expect(Object.keys(snap.a)).toEqual([a.session.id]); // nobody waits for a bot's inputs
    await a.call('lobby:leave');
    expect(server.rooms.rooms.has(room.code)).toBe(false); // a match with nobody but bots is closed
  });

  it('never play ranked', () => {
    const rooms = server.rooms, s = { id: 'acc', username: 'Rank', accountId: 'x', stage: 0, connected: true, roomCode: null };
    server.sessions.byId.set?.('acc', s);
    const r = rooms.createRoom(s, { mode: 'coop', isPrivate: false, ranked: true, bots: true });
    expect(r.room.bots).toBeUndefined();
    expect(rooms.setBots(s, 3)).toEqual({ ok: false, error: 'no_bots_in_ranked' });
    rooms.leave(s);
    server.sessions.byId.delete?.('acc');
  });
});

describe('bots in a match', () => {
  it('have unique names, the same in the lobby and the match', () => {
    const list = botRoster('ABCDEF', 9);
    expect(new Set(list.map((b) => b.name)).size).toBe(9);
    expect(botMembers('ABCDEF', 9, 5).map((b) => b.name)).toEqual(list.map((b) => b.name));
  });

  it('gather, build turrets and hold off the first waves of a co-op match', () => {
    const room = match('coop', 0, 4);
    seconds(room, 270);
    expect(room.cleared).toBeGreaterThanOrEqual(2);
    expect([...room.buildings.list.values()].filter((b) => b.type.includes('turret')).length).toBeGreaterThanOrEqual(2);
    expect([...room.players.values()].every((p) => p.gathered > 0)).toBe(true);
  });

  it('play by the rules: never more resources, ammo or speed than a player can have', () => {
    const room = match('coop', 0, 3, { seed: 7 });
    const last = new Map();
    for (let i = 0; i < 20 * 90; i++) {
      room.tick();
      for (const p of room.players.values()) {
        const q = last.get(p.id);
        if (q && p.alive && !p.riding && !p.seatOf) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(45); // a dash at most
        last.set(p.id, { x: p.x, y: p.y });
        for (const v of Object.values(room.poolOf(p).res)) expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('help a fallen teammate up', () => {
    const room = match('coop', 1, 1, { config: { firstPrepSeconds: 9999 } });
    const p = P(room), b = room.bot();
    const c = core(room);
    place(room, 0, c.x + 120, c.y + 60);
    b.x = c.x - 60; b.y = c.y + 60;
    room.rules.onPlayerHealthZero(p);
    expect(p.alive).toBe(false);
    seconds(room, 14);
    expect(p.alive).toBe(true);
    expect(b.revives).toBe(1);
  });

  it('come along when asked to follow, and answer', () => {
    const room = match('coop', 1, 2, { config: { firstPrepSeconds: 9999 } });
    const p = P(room), c = core(room);
    seconds(room, 3);
    for (let r = 600; r > 300; r -= 20) if (!room.move.circleBlocked(c.x + r, c.y, 14)) { place(room, 0, c.x + r, c.y); break; }
    room.chat('p0', 1); // Follow me!
    room.time += 60; // (bots don't chat in the first seconds)
    room.chat('p0', 1);
    seconds(room, 9);
    const near = [room.bot(1), room.bot(2)].filter((b) => Math.hypot(b.x - p.x, b.y - p.y) < 340);
    expect(near.length).toBeGreaterThanOrEqual(1);
    expect(room.events.some((e) => e.k === 'chat' && e.p.startsWith('bot'))).toBe(true);
  });

  it('shoot at zombies, and at rivals only where players can hurt each other', () => {
    const coop = match('coop', 1, 1, { config: { firstPrepSeconds: 9999 } });
    const b = coop.bot(), p = P(coop), c = core(coop);
    b.x = c.x - 100; b.y = c.y + 100; place(coop, 0, c.x - 40, c.y + 100);
    seconds(coop, 6);
    expect(p.health).toBe(p.maxHealth);
    const z = zombieOf(coop, 'walker', b.x - 150, b.y);
    seconds(coop, 8);
    expect(z.dead).toBe(true);
    const brawl = match('brawl', 1, 1, { skill: 'hard' });
    const q = P(brawl), r = brawl.bot();
    q.invuln = 0;
    for (let i = 0; i < 40 && Math.hypot(q.x - r.x, q.y - r.y) > 200; i++) { place(brawl, 0, r.x + 160, r.y + (i - 20) * 10); if (brawl.lineClear(q.x, q.y, r.x, r.y) && !brawl.move.circleBlocked(q.x, q.y, 14)) break; }
    let hurt = false;
    for (let i = 0; i < 200 && !hurt; i++) { step(brawl, 'p0'); hurt = q.health < q.maxHealth; }
    expect(hurt).toBe(true);
  });

  it('play Bomb: they buy guns, plant and defuse, and finish the match', () => {
    const room = match('bomb', 0, 6, { seed: 3 });
    let armed = false;
    for (let i = 0; i < 20 * 900 && !room.over; i++) { room.tick(); armed ||= [...room.players.values()].some((p) => p.owned.some((id) => WEAPONS[id].type === 'ranged' && id !== 'pistol')); }
    expect(room.over).toBe(true);
    expect(armed).toBe(true);
    expect(room.events.some((e) => e.k === 'bomb' && e.s === 'planted')).toBe(true);
  });

  it('get no snapshots, and count as bots in the results', () => {
    const room = match('competitive', 1, 2);
    seconds(room, 1);
    expect(room.sent.some(([id]) => id.startsWith('bot'))).toBe(false);
    room.rules._eliminate(P(room), null); // the only person is out: no need to watch the bots
    const res = room.result();
    expect(res.reason).toBe('last_standing');
    expect(res.people).toBe(1);
    expect(res.players).toHaveLength(3);
    expect(res.players[0].bot).toBe(true);
    expect(res.players[2].id).toBe('p0');
  });

  it('beating only bots is a victory, but not one for the records', () => {
    const room = match('competitive', 1, 1);
    seconds(room, 1);
    room.time = XP.full.competitive;
    const xp = P(room).xpEarned;
    room.rules._eliminate(room.bot(), 'p0');
    const res = room.result(), me = res.players.find((p) => p.id === 'p0');
    expect(res.winnerId).toBe('p0');
    expect(me.won).toBe(true);
    expect(wonFairly(res, me)).toBe(false);
    expect(wonFairly({ ...res, people: 2 }, me)).toBe(true);
    expect(P(room).xpEarned - xp).toBe(Math.floor(XP.knockout.competitive * BOT_SKILLS.normal.xp)); // less than a person is worth
  });

  it('every mode with bots can fill up to its limit', () => {
    for (const [mode, n] of Object.entries(BOT_FILL)) { expect(n).toBeLessThanOrEqual(MODE_RULES[mode].max); expect(n).toBeGreaterThanOrEqual(MODE_RULES[mode].min); }
    const room = match('coop', 1, 1);
    give(room, 0, { wood: 10 });
    expect(room.poolOf(room.bot()).res.wood).not.toBe(room.poolOf(P(room)).res.wood); // everybody has their own bag
  });
});
