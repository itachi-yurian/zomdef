import { describe, it, expect } from 'vitest';
import { RULES, NO_EASE, EVEN_RELIEF, waveSpec, ZOMBIES, STAGE_MODES } from '@zd/shared';
import { makeRoom, P, core, idle, zombieOf } from './gameplay.helpers.js';

/** A room with the real numbers of its mode (the other tests play without the easing). */
const real = (mode, n = 2, config = {}) => makeRoom(mode, n, { ease: RULES.ease, ...config });
const clearWave = (room, w) => { w.queue.length = 0; for (const z of [...room.zombies.values()]) room.removeZombie(z, false); idle(room, 1); };

describe('a free minute between the waves', () => {
  it.each([...STAGE_MODES])('%s: a minute before the first wave and after every wave', (mode) => {
    const room = real(mode, 2, { firstPrepSeconds: RULES.firstPrepSeconds, prepSeconds: RULES.prepSeconds });
    const w = [...room.waves.values()][0];
    expect(w.info()).toMatchObject({ n: 1, ph: 0, t: 60 });
    idle(room, 20 * 59);
    expect(w.phase).toBe('prep');
    expect(room.zombies.size).toBe(0);
    idle(room, 21);
    expect(w).toMatchObject({ phase: 'active', wave: 1 });
    for (let n = 1; n < 4; n++) {
      clearWave(room, w);
      expect(w.info()).toMatchObject({ n: n + 1, ph: 0, t: 60 });
      w.start();
    }
  });
});

describe('playing together against the zombies is a little easier', () => {
  it('fewer and weaker zombies than in the modes where players fight each other', () => {
    const E = RULES.ease.coop;
    for (const n of [1, 4, 7, 10, 15, 23, 40]) for (const players of [1, 2, 4]) {
      const hard = waveSpec(n, players), easy = waveSpec(n, players, undefined, null, E);
      expect(easy.total).toBeLessThan(hard.total);
      expect(easy.total).toBeGreaterThan(hard.total * 0.75); // a little, not a walk in the park
      expect(easy.hpMult).toBeCloseTo(hard.hpMult * E.hp, 6);
      expect(easy.dmgMult).toBeCloseTo(hard.dmgMult * E.dmg, 6);
      expect(!!easy.boss).toBe(!!hard.boss);
      if (hard.boss) { expect(easy.boss.count).toBe(hard.boss.count); expect(easy.boss.hp).toBeCloseTo(hard.boss.hp * E.bossHp, 6); }
      expect(!!easy.horde).toBe(!!hard.horde);
    }
    expect(waveSpec(9, 3)).toEqual(waveSpec(9, 3, undefined, null, NO_EASE));
  });

  it('counts for co-op and Homes, not for Versus, ranked or not', () => {
    expect(real('coop').ease).toBe(RULES.ease.coop);
    expect(real('homes').ease).toBe(RULES.ease.homes);
    for (const mode of ['competitive', 'brawl', 'bomb']) expect(real(mode).ease).toBe(NO_EASE);
    expect(core(real('coop')).maxHp).toBe(RULES.coreHp * RULES.ease.coop.core);
    expect(core(real('competitive'), 'p0').maxHp).toBe(RULES.coreHp);
  });

  it('where skills do nothing, zombies get tougher a little slower', () => {
    const hp = (mode, opts, n) => makeRoom(mode, 2, { ease: RULES.ease }, 42, [], opts).waves.values().next().value.specOf(n).hpMult;
    for (const [mode, opts] of [['coop', { ranked: true }], ['homes', { ranked: true }], ['competitive', {}]]) {
      const ease = RULES.ease[mode] ?? NO_EASE, full = (n) => waveSpec(n, 2, undefined, null, ease).hpMult;
      expect(hp(mode, opts, 1)).toBeCloseTo(full(1), 6);
      for (const n of [2, 6, 11, 26]) expect(hp(mode, opts, n)).toBeCloseTo(full(n) / (1 + EVEN_RELIEF * (n - 1)), 6);
      for (let n = 2; n < 60; n++) expect(hp(mode, opts, n)).toBeGreaterThan(hp(mode, opts, n - 1)); // ... but every wave is tougher than the last one
    }
    expect(hp('coop', {}, 26)).toBeCloseTo(waveSpec(26, 2, undefined, null, RULES.ease.coop).hpMult, 6);
  });

  it('bosses are softer too', () => {
    const boss = (ease) => {
      const room = makeRoom('coop', 2, { ease, raidChance: 0, survivorChance: 0 }), w = room.waves.get('coop');
      w.wave = 4; w.start();
      w.queue = w.queue.filter((q) => q.t === 'boss');
      idle(room, 2);
      return [...room.zombies.values()].find((z) => z.type === 'boss');
    };
    const hard = boss({}), easy = boss(RULES.ease), E = RULES.ease.coop;
    expect(easy.maxHp).toBeCloseTo(hard.maxHp * E.hp * E.bossHp, 3);
    expect(easy.dmgMult).toBeCloseTo(hard.dmgMult * E.dmg * E.bossDmg, 6);
  });

  it('everybody and the crystal recover in the break, not during a wave', () => {
    const room = real('coop', 2, { raidChance: 0, survivorChance: 0 }), p = P(room), c = core(room), w = room.waves.get('coop');
    p.health = 40; c.hp = c.maxHp * 0.5;
    idle(room, 20 * 10);
    expect(p.health).toBeCloseTo(40 + p.maxHealth * RULES.ease.coop.heal * 10, 0);
    expect(c.hp / c.maxHp).toBeCloseTo(0.5 + RULES.ease.coop.mend * 10, 2);
    idle(room, 20 * 60);
    expect(p.health).toBe(p.maxHealth);
    expect(c.hp).toBeLessThan(c.maxHp); // the crystal takes longer: repairing it still pays off
    p.health = 40;
    w.start(); w.queue.length = 0;
    const z = zombieOf(room, 'walker', c.x + 1500, c.y);
    z.hp = 1e6;
    const before = c.hp;
    idle(room, 20 * 5);
    expect(p.health).toBe(40);
    expect(c.hp).toBe(before);
  });

  it('nobody recovers by themselves in Versus', () => {
    const room = real('competitive'), p = P(room), c = core(room, 'p0');
    p.health = 40; c.hp = 900;
    idle(room, 20 * 10);
    expect(p.health).toBe(40);
    expect(c.hp).toBe(900);
  });

  it('the shield of being unhurt for a moment comes first', () => {
    const room = real('coop'), p = P(room);
    room.combat.damagePlayer(p, 30, null);
    const hp = p.health;
    idle(room, 20 * 2);
    expect(p.health).toBe(hp);
    idle(room, 20 * 3);
    expect(p.health).toBeGreaterThan(hp);
  });
});

describe('zombies', () => {
  it('still pay the same xp and gold base', () => { expect(ZOMBIES.walker.xp).toBe(4); });
});
