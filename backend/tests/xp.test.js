import { describe, it, expect } from 'vitest';
import { BOMB, BOT_SKILLS, BUILDINGS, CLASSES, XP, ZOMBIES, buildXp, comboXp, waveXp, xpForLevel, zombieXp } from '@zd/shared';
import { PSTATE } from '../src/game/Player.js';
import { makeRoom, P, run, step, idle, place, core, act, give, tile, zombieOf } from './gameplay.helpers.js';

const near = (r, dx, dy = 0, team = 'coop') => { const c = core(r, team); return { x: c.x + dx, y: c.y + dy }; };
const xp = (r, i = 0) => P(r, i).xpEarned + P(r, i).xpPart;
/** A walker falls to player `i` (not by their own hand, so there is no combo). */
const kill = (r, i = 0, type = 'walker', team) => { const z = zombieOf(r, type, 300, 300, team); r.killZombie(z, P(r, i)); return z; };
const tick = (r, n = 1) => idle(r, n);
const WALKER = zombieXp(ZOMBIES.walker.xp);

describe('XP for a kill', () => {
  it('goes to the one who made it, and a share to every teammate', () => {
    const r = makeRoom('coop', 3);
    kill(r);
    expect(WALKER).toBeCloseTo(5.32);
    expect(xp(r)).toBeCloseTo(WALKER);
    for (const i of [1, 2]) expect(xp(r, i)).toBeCloseTo(WALKER * XP.share);
  });

  it('parts of a point add up to whole ones', () => {
    const r = makeRoom('coop', 2);
    for (let i = 0; i < 100; i++) kill(r);
    expect(P(r).xpEarned).toBe(Math.floor(WALKER * 100 + 1e-6));
    expect(P(r, 1).xpEarned).toBe(Math.floor(WALKER * 100 * XP.share + 1e-6));
    expect(Number.isInteger(P(r, 1).xpEarned)).toBe(true);
  });

  it('somebody who is gone, asleep, out or turned gets no share', () => {
    const r = makeRoom('coop', 6);
    P(r, 1).connected = false;
    P(r, 2).zombie = true;
    P(r, 3).state = PSTATE.ELIMINATED;
    P(r, 5).state = PSTATE.DOWNED; // knocked down is still playing
    r.time = XP.idle + 1;
    step(r, 'p5', { aim: 1 });
    act(r, 0, { t: 'perk', id: 'x' });
    kill(r);
    expect([1, 2, 3, 4].map((i) => xp(r, i))).toEqual([0, 0, 0, 0]);
    expect(xp(r, 5)).toBeCloseTo(WALKER * XP.share);
    // one touch and they are back
    step(r, 'p4', { mx: 1 });
    kill(r);
    expect(xp(r, 4)).toBeCloseTo(WALKER * XP.share);
  });

  it('who plays for themselves shares nothing', () => {
    for (const mode of ['homes', 'competitive', 'brawl']) {
      const r = makeRoom(mode, 2);
      kill(r, 0, 'walker', mode === 'brawl' ? '*' : 'p0');
      expect(xp(r), mode).toBeCloseTo(zombieXp(ZOMBIES.walker.xp, 1, mode));
      expect(xp(r, 1), mode).toBe(0);
    }
  });

  it('pays more in later waves, and where players fight each other', () => {
    expect(zombieXp(10, 2)).toBeCloseTo(10 * XP.kill * 1.5);
    expect(zombieXp(10, 1, 'competitive')).toBeCloseTo(10 * XP.kill * XP.versus.competitive);
    expect(waveXp(10)).toBe(28);
    expect(waveXp(10, 'competitive')).toBe(28 * XP.waveVersus);
  });

  it('a combo is only for the one with the weapon', () => {
    const r = makeRoom('coop', 2);
    for (let i = 0; i < 6; i++) { const z = zombieOf(r, 'walker', 300, 300); z.lastHand = 'p0'; r.killZombie(z, P(r)); }
    const extra = [1, 2, 3, 4, 5, 6].reduce((a, n) => a + comboXp(n), 0);
    expect(xp(r)).toBeCloseTo(WALKER * 6 + extra);
    expect(xp(r, 1)).toBeCloseTo(WALKER * 6 * XP.share);
  });
});

describe('XP for a boss', () => {
  const BOSS = zombieXp(ZOMBIES.boss.xp);
  const tally = (r, i) => [P(r, i).kills, P(r, i).bossKills, P(r, i).bossAssists];

  it('everybody in the team gets all of it, and whoever brought it down some more', () => {
    const r = makeRoom('coop', 4);
    kill(r, 1, 'boss');
    expect(XP.boss).toBeGreaterThan(1);
    expect(xp(r, 1)).toBeCloseTo(BOSS * XP.boss);
    for (const i of [0, 2, 3]) expect(xp(r, i)).toBeCloseTo(BOSS);
    expect(tally(r, 1)).toEqual([1, 1, 0]); // the boss kill...
    for (const i of [0, 2, 3]) expect(tally(r, i)).toEqual([0, 0, 1]); // ...and the boss assists
    kill(r, 0, 'boss');
    expect(tally(r, 0)).toEqual([1, 1, 1]);
    expect(r._rows([P(r)], null)[0]).toMatchObject({ kills: 1, bossKills: 1, bossAssists: 1 });
  });

  it('it goes to the one whose shot was the last, however much the others did', () => {
    const r = makeRoom('coop', 2), z = zombieOf(r, 'boss', 300, 300);
    r.combat.damageZombie(z, z.hp - 1, 'p0');
    expect([xp(r), xp(r, 1)]).toEqual([0, 0]);
    r.combat.damageZombie(z, 5, 'p1');
    expect(z.dead).toBe(true);
    expect([xp(r), xp(r, 1)]).toEqual([expect.closeTo(BOSS), expect.closeTo(BOSS * XP.boss)]);
  });

  it('everybody is told what they got', () => {
    const r = makeRoom('coop', 2), told = [];
    r.emitTo = (id, ev, m) => { if (ev === 'match:notice') told.push([id, m]); };
    kill(r, 0, 'boss');
    expect(told.splice(0)).toEqual([['p0', { k: 'boss', kill: true, xp: Math.floor(BOSS * XP.boss) }], ['p1', { k: 'boss', kill: false, xp: Math.floor(BOSS) }]]);
    P(r).xpEarned = XP.match; // nothing more to earn in this match: it still counts
    kill(r, 0, 'boss');
    expect(told[0]).toEqual(['p0', { k: 'boss', kill: true, xp: 0 }]);
    expect(P(r).bossKills).toBe(2);
  });

  it('nobody gets a boss assist who is gone, asleep, out or turned; on the ground or waiting to come back they do', () => {
    const r = makeRoom('coop', 7);
    P(r, 1).connected = false;
    P(r, 2).zombie = true;
    P(r, 3).state = PSTATE.ELIMINATED;
    P(r, 5).state = PSTATE.DOWNED;
    P(r, 6).state = PSTATE.DEAD;
    r.time = XP.idle + 1;
    for (const i of [0, 5, 6]) P(r, i).activeAt = r.time;
    kill(r, 0, 'boss');
    for (const i of [1, 2, 3, 4]) expect([xp(r, i), P(r, i).bossAssists], `p${i}`).toEqual([0, 0]);
    for (const i of [5, 6]) expect([xp(r, i), P(r, i).bossAssists], `p${i}`).toEqual([expect.closeTo(BOSS), 1]);
  });

  it('a bot is a teammate like any other', () => {
    const r = makeRoom('coop', 2, {}, 42, [{}, { bot: true }]);
    kill(r, 1, 'boss');
    expect([xp(r), xp(r, 1)]).toEqual([expect.closeTo(BOSS), expect.closeTo(BOSS * XP.boss)]);
    expect(P(r).bossAssists).toBe(1);
    kill(r, 0, 'boss');
    expect(P(r, 1).bossAssists).toBe(1);
  });

  it('a boss that no player brought down is an assist for everybody', () => {
    const r = makeRoom('coop', 3), z = zombieOf(r, 'boss', 300, 300);
    r.removePlayer('p2'); // their turret fires on
    r.combat.damageZombie(z, z.hp + 1, 'p2');
    expect(z.dead).toBe(true);
    for (const i of [0, 1]) expect([xp(r, i), ...tally(r, i)]).toEqual([expect.closeTo(BOSS), 0, 0, 1]);
    // the shot of somebody who is out counts for the team, too, but no longer for them
    P(r, 1).state = PSTATE.ELIMINATED;
    kill(r, 1, 'boss');
    expect(tally(r, 1)).toEqual([0, 0, 1]);
    expect(tally(r, 0)).toEqual([0, 0, 2]);
    // any other zombie pays nobody then
    const was = xp(r);
    r.killZombie(zombieOf(r, 'walker', 300, 300), null);
    expect(xp(r)).toBe(was);
  });

  it('who plays for themselves gets it for themselves', () => {
    for (const mode of ['homes', 'competitive']) {
      const r = makeRoom(mode, 2);
      kill(r, 0, 'boss', 'p0');
      expect(xp(r), mode).toBeCloseTo(zombieXp(ZOMBIES.boss.xp, 1, mode) * XP.boss);
      expect([xp(r, 1), ...tally(r, 1)], mode).toEqual([0, 0, 0, 0]);
    }
  });
});

describe('XP for work', () => {
  it('gathering pays by the piece, whatever the tool', () => {
    for (const [kind, res, tools] of [['tree', 'wood', ['axe', 'bat']], ['rock', 'stone', ['pickaxe', 'crowbar']], ['iron', 'iron', ['pickaxe', 'crowbar']], ['gold', 'gold', ['pickaxe', 'crowbar']]]) {
      for (const tool of tools) {
        const r = makeRoom('coop', 1), p = P(r);
        r.poolOf(p).slots = 999;
        const node = [...r.resources.nodes.values()].find((n) => n.kind === kind);
        for (let i = 0; i < 500 && node.alive; i++) r.resources.hit(p, node, tool);
        expect(node.alive).toBe(false);
        expect(p.gathered).toBeGreaterThan(10);
        expect(xp(r), `${tool} on ${kind}`).toBeCloseTo(p.gathered * XP.piece[res]);
      }
    }
  });

  it('a full bag earns nothing', () => {
    const r = makeRoom('coop', 1), p = P(r), node = [...r.resources.nodes.values()].find((n) => n.kind === 'rock');
    r.poolOf(p).slots = 0;
    for (let i = 0; i < 5; i++) r.resources.hit(p, node, 'pickaxe');
    expect(xp(r)).toBe(0);
  });

  const base = (who = []) => {
    const r = makeRoom('coop', 1, {}, 42, who), s = near(r, 160);
    place(r, 0, s.x - 70, s.y);
    give(r, 0, { wood: 9999, stone: 9999, iron: 9999, gold: 9999 });
    const put = (type, dx = 0) => act(r, 0, { t: 'build', type, tx: tile(s.x) + dx, ty: tile(s.y) });
    return { r, put, sell: (b) => act(r, 0, { t: 'demolish', id: b.id }), up: (b) => act(r, 0, { t: 'upgrade', id: b.id }) };
  };

  it('building pays by what it costs, but only once for every spot', () => {
    const { r, put, sell } = base();
    const wall = put('wood_wall');
    expect(xp(r)).toBeCloseTo(buildXp(BUILDINGS.wood_wall.build));
    expect(buildXp(BUILDINGS.wood_wall.build)).toBe(1);
    sell(wall);
    for (let i = 0; i < 20; i++) sell(put('wood_wall')); // the old trick
    expect(xp(r)).toBeCloseTo(1);
    sell(put('metal_wall')); // nor with something else
    expect(xp(r)).toBeCloseTo(1);
    // a bigger building next to it: only its three new tiles count
    const t = put('basic_turret', 0);
    expect(t.ok, t.error).toBe(true);
    expect(xp(r)).toBeCloseTo(1 + buildXp(BUILDINGS.basic_turret.build) * 0.75);
  });

  it('so do upgrades, once for every level', () => {
    const { r, put, sell, up } = base();
    let b = put('basic_turret');
    const first = xp(r), steps = BUILDINGS.basic_turret.upgrade.map(buildXp);
    up(b); up(b);
    expect(xp(r)).toBeCloseTo(first + steps[0] + steps[1]);
    sell(b);
    b = put('basic_turret'); up(b); up(b);
    expect(xp(r)).toBeCloseTo(first + steps[0] + steps[1]);
  });

  it('an Engineer pays less for it and earns the same', () => {
    const a = base(), b = base([{ cls: 'engineer' }]);
    a.put('basic_turret'); b.put('basic_turret');
    expect(xp(b.r)).toBeCloseTo(xp(a.r));
  });
});

describe('XP for helping', () => {
  it('repairing pays a little for every point of health', () => {
    const r = makeRoom('coop', 1), s = near(r, 120);
    place(r, 0, s.x, s.y);
    give(r, 0, { wood: 999, stone: 999 });
    const c = core(r);
    c.hp -= 500;
    act(r, 0, { t: 'repair', id: c.id });
    expect(c.hp).toBe(c.maxHp);
    expect(xp(r)).toBeCloseTo(500 * XP.repair);
    act(r, 0, { t: 'repair', id: c.id });
    expect(xp(r)).toBeCloseTo(500 * XP.repair);
  });

  it("an Engineer's repair pays for all it mends", () => {
    const r = makeRoom('coop', 1, {}, 42, [{ cls: 'engineer' }]), s = near(r, 160);
    place(r, 0, s.x - 70, s.y);
    give(r, 0, { wood: 999, stone: 999, iron: 999 });
    const at = [0, 1].map((i) => r.buildings.list.get(act(r, 0, { t: 'build', type: 'stone_wall', tx: tile(s.x) + i, ty: tile(s.y) }).id));
    const was = xp(r);
    for (const b of at) b.hp = 100;
    act(r, 0, { t: 'repair', id: at[0].id });
    expect(at[1].hp).toBeGreaterThan(100);
    expect(xp(r) - was).toBeCloseTo((at[0].hp - 100 + at[1].hp - 100) * XP.repair);
  });

  it('a Medic earns something for healing others, not for healing themselves', () => {
    const r = makeRoom('coop', 2, {}, 42, [{ cls: 'medic' }]), s = near(r, 200);
    place(r, 0, s.x, s.y); place(r, 1, s.x + 40, s.y);
    const [p, q] = [P(r), P(r, 1)];
    p.health = 50;
    act(r, 0, { t: 'special' });
    tick(r, 30);
    expect(p.health).toBeGreaterThan(50);
    expect(xp(r)).toBe(0);
    q.health = 50;
    tick(r, 30);
    expect(xp(r)).toBeCloseTo((q.health - 50) * XP.heal);
    expect(xp(r, 1)).toBe(0);
    expect(CLASSES.medic.move.heal * CLASSES.medic.move.seconds * 100 * XP.heal).toBeLessThan(10); // a little
  });
});

describe('XP for beating players', () => {
  const beat = (r, i = 0, j = 1) => r.rules.onPlayerHealthZero(P(r, j), `p${i}`);

  it('a person pays more than a bot, and a good bot more than a bad one', () => {
    const got = (bot, botSkill) => { const r = makeRoom('brawl', 2, {}, 42, [{}, { bot }], { botSkill }); beat(r); return xp(r); };
    expect(got(false)).toBeCloseTo(XP.knockout.brawl);
    const [easy, normal, hard] = ['easy', 'normal', 'hard'].map((s) => got(true, s));
    expect([easy, normal, hard]).toEqual(['easy', 'normal', 'hard'].map((s) => expect.closeTo(XP.knockout.brawl * BOT_SKILLS[s].xp)));
    expect(easy).toBeLessThan(normal); expect(normal).toBeLessThan(hard); expect(hard).toBeLessThan(XP.knockout.brawl);
    expect(easy).toBeGreaterThan(24); // (what a bot used to pay)
  });

  it('beating the same one again and again pays less and less', () => {
    const r = makeRoom('brawl', 3);
    const pays = [];
    for (let i = 0; i < 12; i++) { const was = xp(r); P(r, 1).state = PSTATE.ALIVE; beat(r); pays.push(xp(r) - was); }
    expect(pays[0]).toBeCloseTo(XP.knockout.brawl);
    expect(pays[1]).toBeCloseTo(XP.knockout.brawl * XP.again);
    expect(pays[11]).toBeCloseTo(XP.knockout.brawl * XP.againLeast);
    const was = xp(r);
    beat(r, 0, 2); // somebody else
    expect(xp(r) - was).toBeCloseTo(XP.knockout.brawl);
  });

  it('Versus: more the longer they have lasted', () => {
    const got = (time) => { const r = makeRoom('competitive', 3); r.time = time; beat(r); return xp(r); };
    expect(got(XP.full.competitive / 3)).toBeCloseTo(XP.knockout.competitive / 3);
    expect(got(XP.full.competitive * 2)).toBeCloseTo(XP.knockout.competitive);
  });

  it('Bomb: both teams earn something for a round, the winners more, and little for one that is over at once', () => {
    const round = (since, who = [], opts) => { const r = makeRoom('bomb', 4, {}, 42, who, opts); r.rules.since = since; r.rules._roundOver('t', 'eliminated'); return [xp(r, 0), xp(r, 1)]; };
    expect(round(60)).toEqual([XP.round.won, XP.round.lost]);
    expect(round(XP.full.round / 2)).toEqual([XP.round.won / 2, XP.round.lost / 2]);
    // p1 and p3 defend: with a bot among them the round is worth less
    const [won] = round(60, [{}, {}, {}, { bot: true }], { botSkill: 'easy' });
    expect(won).toBeCloseTo(XP.round.won * (1 + BOT_SKILLS.easy.xp) / 2);
  });

  it('Bomb: nothing for somebody who never touched the game in that round', () => {
    const r = makeRoom('bomb', 4);
    r.time = 100;
    r.rules.since = 60;
    step(r, 'p0', { mx: 1 });
    act(r, 3, { t: 'ping' });
    r.rules._roundOver('t', 'eliminated');
    expect([0, 1, 2, 3].map((i) => xp(r, i))).toEqual([XP.round.won, 0, 0, XP.round.lost]);
  });

  it('Bomb: planting and defusing pay, too', () => {
    const r = makeRoom('bomb', 2), b = r.rules, site = r.map.sites[0];
    const p = P(r), q = P(r, 1);
    place(r, 1, site.x + 800, site.y);
    place(r, 0, site.x, site.y);
    p.invuln = q.invuln = 999;
    run(r, BOMB.plantSeconds * 20 + 5, 'p0', { use: true });
    expect(b.bomb.state).toBe('planted');
    expect(xp(r)).toBeCloseTo(XP.plant);
    place(r, 0, site.x + 900, site.y + 200); place(r, 1, b.bomb.x + 10, b.bomb.y);
    b.since = 60;
    run(r, BOMB.defuseSeconds * 20 + 5, 'p1', { use: true });
    expect(xp(r, 1)).toBeCloseTo(XP.defuse + XP.round.won);
  });
});

describe('the limit of a match', () => {
  it('stops at XP.match', () => {
    const r = makeRoom('coop', 1), p = P(r);
    r.addXp(p, XP.match - 5);
    r.addXp(p, 50);
    expect(p.xpEarned).toBe(XP.match);
    r.addXp(p, 50);
    expect(p.xpEarned).toBe(XP.match);
    expect(XP.match).toBeLessThan(xpForLevel(30));
  });
});
