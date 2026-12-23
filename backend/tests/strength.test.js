import { describe, it, expect } from 'vitest';
import { BUILDINGS, CLASSES, MODE_RULES, PERKS, WEAPONS, isEven, levelBonuses, playerMods, xpForLevel } from '@zd/shared';
import { makeRoom, P, run, idle, place, core, act, give, tile, zombieOf } from './gameplay.helpers.js';

const at = (...levels) => levels.map((l) => ({ xp: xpForLevel(l) }));
const near = (r, dx, dy = 0, team = 'coop') => { const c = core(r, team); return { x: c.x + dx, y: c.y + dy }; };
const dummy = (r, x, y, team) => { const z = zombieOf(r, 'walker', x, y, team); z.hp = z.maxHp = 1e5; z.dmgMult = 0; return z; };
const L30 = levelBonuses(30);

describe('what your level is good for', () => {
  it('counts from the first second, in health and in damage', () => {
    const r = makeRoom('coop', 2, {}, 42, at(10)), [p, q] = [P(r), P(r, 1)];
    expect([p.level, p.maxHealth, p.health]).toEqual([10, 136, 136]);
    expect(p.dmgMult).toBeCloseTo(1.135);
    expect([q.level, q.maxHealth, q.dmgMult]).toEqual([1, 100, 1]);
    r.recomputeCaps();
    p.recalc(); // nothing was missing: working it out again changes nothing
    expect([p.maxHealth, p.health]).toEqual([136, 136]);
    expect(p.dmgMult).toBeCloseTo(1.135);
  });

  it('the very first hit already has it', () => {
    const hit = (level) => {
      const r = makeRoom('coop', 1, {}, 42, at(level)), s = near(r, 200);
      place(r, 0, s.x, s.y);
      const z = dummy(r, s.x + 40, s.y);
      r.rng = () => 0.99; // no critical hits
      act(r, 0, { t: 'weapon', w: 'bat' });
      idle(r, 5);
      run(r, 1, 'p0', { fire: true });
      return 1e5 - z.hp;
    };
    expect(hit(1)).toBeCloseTo(WEAPONS.bat.damage);
    expect(hit(30)).toBeCloseTo(WEAPONS.bat.damage * L30.damageMult);
  });

  it('a level gained in a match adds to it, and heals a little', () => {
    const r = makeRoom('coop', 1), p = P(r);
    p.health = 50;
    r.addXp(p, xpForLevel(2));
    expect([p.level, p.maxHealth]).toEqual([2, 104]);
    expect(p.dmgMult).toBeCloseTo(1.015);
    expect(p.health).toBeCloseTo(50 + 4 + 104 * 0.2);
  });
});

describe('where everybody is to be equally strong', () => {
  it('is wherever players fight each other, and in Ranked', () => {
    for (const mode of Object.keys(MODE_RULES)) {
      expect(isEven(mode)).toBe(['competitive', 'brawl', 'bomb'].includes(mode));
      expect(isEven(mode, true)).toBe(true);
    }
  });

  for (const [mode, ranked] of [['competitive', false], ['brawl', false], ['bomb', false], ['coop', true], ['homes', true]]) {
    it(`${ranked ? 'ranked ' : ''}${mode}: level 1 and level 30 have the same health, damage and pace`, () => {
      const r = makeRoom(mode, 2, {}, 42, [{}, { xp: xpForLevel(30), cls: 'tank' }], { ranked });
      for (const p of r.players.values()) expect([p.maxHealth, p.health, p.dmgMult, p.speedMult]).toEqual([100, 100, 1, 1]);
      expect(P(r, 1).level).toBe(30); // it still shows
      expect(r.initPayload('p0').even).toBe(true);
    });
  }

  it('a level gained there changes nothing in the fight', () => {
    const r = makeRoom('brawl', 2), p = P(r);
    p.health = 50;
    r.addXp(p, xpForLevel(4));
    expect([p.level, p.maxHealth, p.health, p.dmgMult]).toEqual([4, 100, 50, 1]);
  });

  it('what you pick up in the match counts for everybody alike', () => {
    const r = makeRoom('competitive', 2, {}, 42, at(1, 30));
    for (const p of r.players.values()) { p.addPerk('sharp'); p.addPerk('tough'); }
    for (const p of r.players.values()) expect([p.maxHealth, p.dmgMult]).toEqual([120, 1.15]);
  });

  it('a class keeps its talents there, only not more health', () => {
    expect(playerMods({}, 'tank', true)).toMatchObject({ hp: 1, speed: 1, dmg: 1 });
    expect(playerMods({}, 'tank')).toMatchObject({ hp: CLASSES.tank.mods.hp, speed: CLASSES.tank.mods.speed });
    expect(playerMods({}, 'soldier', true)).toMatchObject({ dmg: 1, reload: 0.75, ammo: 1.5 });
    expect(playerMods({}, 'medic', true)).toMatchObject({ revive: CLASSES.medic.mods.revive, regen: 0 });
    expect(playerMods({ regen: 1 }, 'medic', true).regen).toBe(playerMods({ regen: 1 }).regen); // (what you pick in the match counts)
  });
});

describe('what you build is as strong as you are', () => {
  /** The damage one building does to a zombie that stands on (or next to) it. */
  const by = (type, who, opts = {}) => {
    const r = makeRoom(opts.mode ?? 'coop', 2, {}, 42, who), team = opts.mode ? 'p0' : 'coop', s = near(r, 160, 0, team);
    place(r, 0, s.x - 60, s.y);
    give(r, 0, { wood: 500, stone: 500, iron: 500, gold: 500 });
    const [tx, ty] = [tile(s.x), tile(s.y)];
    const b = act(r, 0, { t: 'build', type, tx, ty });
    expect(b.ok, b.error).toBe(true);
    const B = r.buildings.list.get(b.id);
    if (opts.leave) { r.tick(); r.removePlayer('p0'); }
    if (opts.perk) P(r).addPerk('sharp');
    const hits = [];
    const f = r.combat.damageZombie.bind(r.combat);
    r.combat.damageZombie = (z, n, ...a) => { hits.push(n); return f(z, n, ...a); };
    const z = dummy(r, B.x + (type === 'basic_turret' ? 70 : 4), B.y, team);
    for (let i = 0; i < 60 && !hits.length; i++) { z.x = B.x + (type === 'basic_turret' ? 70 : 4); z.y = B.y; r.tick(); }
    return hits[0];
  };
  for (const [type, n] of [['basic_turret', BUILDINGS.basic_turret.turret.damage[0]], ['spike_trap', BUILDINGS.spike_trap.trap.damage[0]], ['landmine', BUILDINGS.landmine.mine.damage[0]]]) {
    it(`${type}`, () => {
      expect(by(type, [])).toBeCloseTo(n);
      expect(by(type, at(30))).toBeCloseTo(n * L30.damageMult);
      expect(by(type, [], { perk: true })).toBeCloseTo(n * 1.15);
      expect(by(type, at(30), { mode: 'competitive' })).toBeCloseTo(n); // equally strong there
    });
  }
  it('it stays that way when its owner leaves', () => {
    expect(by('basic_turret', at(30), { leave: true })).toBeCloseTo(BUILDINGS.basic_turret.turret.damage[0] * L30.damageMult);
  });
  it('the ability says so', () => { expect(PERKS.sharp.desc).toMatch(/turret/); });
});
