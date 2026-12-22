import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { TUTORIAL, WEAPONS, TILE_SIZE } from '@zd/shared';
import { GameRoom } from '../src/game/GameRoom.js';
import { startServer, TestClient, sleep } from './helpers.js';
import { P, act, idle, place, core } from './gameplay.helpers.js';

function training() {
  const events = [], notices = [];
  let end = null;
  const room = new GameRoom({
    code: 'TRAIN2', mode: 'coop', seed: TUTORIAL.seed, tutorial: true, members: [{ id: 'p0', name: 'Newbie' }],
    emit: (ev, d) => { if (ev === 'match:events') events.push(...d); if (ev === 'match:end') end = d; },
    emitTo: (_id, ev, d) => { if (ev === 'match:notice') notices.push(d); },
  });
  return Object.assign(room, { events, notices, result: () => end });
}
const at = (room) => TUTORIAL.steps[room.rules.step]?.id;
/** Walk up to the marked tree or rock and hit it until the step is done. */
function work(room, tool) {
  const p = P(room), before = room.rules.step;
  act(room, 0, { t: 'weapon', w: tool });
  for (let i = 0; i < 400 && room.rules.step === before; i++) {
    const m = room.rules.mark;
    if (m) {
      if (Math.hypot(p.x - m.x, p.y - m.y) > m.r + 34) { const s = room.rules._beside(m, 0); place(room, 0, s.x, s.y); }
      room.handleInput('p0', { seq: p.lastReceivedSeq + 1, mx: 0, my: 0, aim: Math.atan2(m.y - p.y, m.x - p.x), fire: true });
    }
    room.tick();
  }
}
const toBuild = (room) => {
  const { mark } = room.rules;
  place(room, 0, mark.x, mark.y);
  idle(room, 40);
  work(room, 'axe');
  work(room, 'pickaxe');
};

describe('the training match', () => {
  it('has a tree and a rock close to home', () => {
    const room = training(), c = core(room), tree = room.rules.node, rock = room.rules._nearest('rock', tree);
    expect(Math.hypot(tree.x - c.x, tree.y - c.y)).toBeLessThan(330);
    expect(Math.hypot(rock.x - tree.x, rock.y - tree.y)).toBeLessThan(200);
  });

  it('goes from walking to chopping, mining, building and a wave, and then ends', () => {
    const room = training(), p = P(room);
    expect(at(room)).toBe('move');
    idle(room, 100);
    expect(at(room)).toBe('move'); // nothing happens by itself
    toBuild(room);
    expect(at(room)).toBe('build');
    expect(room.waves.size).toBe(0); // no hurry
    idle(room, 12);
    const m = room.rules.mark;
    place(room, 0, m.x + 70, m.y);
    expect(act(room, 0, { t: 'build', type: 'basic_turret', tx: m.x / TILE_SIZE - 1, ty: m.y / TILE_SIZE - 1, rot: 0 }).ok).toBe(true);
    idle(room, 60);
    expect(at(room)).toBe('fight');
    expect(room.waves.get('coop').info().t).toBeGreaterThan(5);
    let shown = false;
    for (let i = 0; i < 20 * 90 && !room.over; i++) { // let the turret do the work
      room.tick();
      shown ||= room.rules.hud().v > 0 && room.waves.get('coop').phase === 'active';
    }
    expect(shown).toBe(true);
    expect(room.over).toBe(true);
    expect(room.result()).toMatchObject({ outcome: 'trained', tutorial: true, reason: 'trained' });
    expect(room.events.filter((e) => e.k === 'tut').map((e) => e.s)).toEqual([0, 1, 2, 3, 4]);
    expect(p.xpEarned).toBe(0);
  });

  it('cannot be lost', () => {
    const room = training(), p = P(room), c = core(room);
    room.combat.damagePlayer(p, 9999, null);
    expect(p.alive).toBe(true);
    expect(p.health).toBeGreaterThan(0);
    expect(room.notices.some((n) => n.k === 'tut_up')).toBe(true);
    room.combat.damageBuilding(c, 5000, null);
    expect(room.buildings.coreOf('coop').hp).toBeGreaterThan(0);
    expect(room.over).toBe(false);
  });

  it('gives material back that was spent on something else', () => {
    const room = training();
    toBuild(room);
    room.poolOf(P(room)).res.wood = 0;
    idle(room, 3);
    expect(room.poolOf(P(room)).res.wood).toBeGreaterThanOrEqual(30);
    expect(WEAPONS.axe.tool).toBe(true);
  });
});

describe('starting the training and its reward', () => {
  let server;
  const clients = [];
  const connect = async (name, extra) => { const c = await TestClient.connect(server.url, name, extra); clients.push(c); return c; };
  beforeAll(async () => { server = await startServer(); });
  afterAll(async () => { await server.close(); });
  afterEach(() => { clients.splice(0).forEach((c) => c.close()); });

  it('starts at once, for one player, and nobody can join', async () => {
    const a = await connect('Alice'), b = await connect('Bobby');
    expect((await a.call('lobby:tutorial')).ok).toBe(true);
    const init = await a.waitFor('match:init');
    expect(init.tutorial).toBe(true);
    expect(init.players).toHaveLength(1);
    expect((await a.nextSnapshot()).m).toMatchObject({ k: 'tut', s: 0 });
    expect((await b.call('lobby:join', { code: init.code })).ok).toBe(false);
    expect((await a.call('lobby:tutorial')).error).toBe('already_in_room');
    expect((await b.call('lobby:list', {})).rooms).toEqual([]);
  });

  it('gives the cap and the coins once, and no xp', async () => {
    const a = await connect('Alice');
    const finish = async () => {
      await a.call('lobby:tutorial');
      const { code } = await a.waitFor('match:init');
      a.events.length = 0;
      server.rooms.rooms.get(code).game.finish({ reason: 'trained', winnerId: a.session.id });
      await a.waitFor('match:end');
    };
    await finish();
    const p = await a.waitFor('progress');
    expect(p).toMatchObject({ xp: 0, coins: TUTORIAL.reward.coins, owned: [TUTORIAL.reward.item] });
    expect(await a.waitFor('match:rewards')).toEqual({ gift: TUTORIAL.reward });
    expect((await a.call('look:set', { hat: 'cadet', color: 'auto', skin: 'none' })).look.hat).toBe('cadet');
    await a.call('lobby:leave');
    await finish();
    expect((await a.call('shop:get')).coins).toBe(TUTORIAL.reward.coins);
    expect((await a.call('shop:buy', { id: 'cadet' })).error).toBe('unknown_item'); // not for sale
    // the token carries it to the next session
    const again = await connect('Alice', { progress: p.token });
    expect(again.session.owned).toEqual(['cadet']);
    expect(again.session.coins).toBe(100);
  });

  it('waits for the player on the finish screen', async () => {
    const s = await startServer({ resultsLingerMs: 60 });
    const a = await TestClient.connect(s.url, 'Alice');
    await a.call('lobby:tutorial');
    const { code } = await a.waitFor('match:init');
    s.rooms.rooms.get(code).game.finish({ reason: 'trained', winnerId: a.session.id });
    await sleep(200);
    expect(a.events.some(([e]) => e === 'match:playerLeft')).toBe(false);
    expect((await a.call('lobby:leave')).ok).toBe(true);
    expect((await a.call('lobby:quick', { mode: 'coop', bots: true })).ok).toBe(true); // straight on to a real match
    a.close();
    await s.close();
  });

  it('leaving early gives nothing', async () => {
    const a = await connect('Alice');
    await a.call('lobby:tutorial');
    const { code } = await a.waitFor('match:init');
    await a.call('lobby:leave');
    expect((await a.call('shop:get'))).toMatchObject({ coins: 0, owned: [] });
    expect(server.rooms.rooms.has(code)).toBe(false);
  });
});
