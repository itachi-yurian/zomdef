import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import {
  AMMO, BUILDINGS, CLASSES, CLASS_IDS, CLASS_LEVEL, CRIT_MULT, LAST_POINT_LEVEL, MEND_RADIUS, MODE_RULES, PATHS, RESET_PRICE, RULES, SKILLS, SKILL_GROUPS, SKILL_IDS, TRUNK, WEAPONS, XP,
  buildingHp, classMods, costFor, fitSkills, freePoints, learnSkill, moveOf, pathOf, playerMods, readSkillNumbers, skillBlocked, skillNumbers, skillPoints, skillText, spentPoints, xpForLevel,
} from '@zd/shared';
import { PSTATE } from '../src/game/Player.js';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { MemoryRepo } from '../src/services/MemoryRepo.js';
import { botMembers, growTree } from '../src/game/bots/roster.js';
import { makeRoom, P, run, idle, place, core, act, give, tile, zombieOf } from './gameplay.helpers.js';
import { startServer, TestClient } from './helpers.js';

const T = 20; // ticks in a second
const path = (id) => Object.values(PATHS).flat().find((p) => p.id === id);
/** A path with every point in it (`but`: except these). */
const all = (id, but = []) => Object.fromEntries(path(id).skills.filter((s) => !but.includes(s)).map((s) => [s, SKILLS[s].max]));
const TRUNK_FULL = Object.fromEntries(TRUNK.flatMap((c) => c.skills).map((s) => [s, SKILLS[s].max]));

describe('the rules of the tree', () => {
  it('every level from 2 to 30 is worth a point', () => {
    expect([0, 1, 2, 5, 29, 30, 31, 999].map(skillPoints)).toEqual([0, 0, 1, 4, 28, 29, 29, 29]);
    expect(LAST_POINT_LEVEL).toBe(RULES.maxPlayerLevel);
    expect(skillPoints(undefined)).toBe(0);
  });

  it('every skill hangs somewhere, and says what it does with every point', () => {
    expect(new Set(SKILL_IDS).size).toBe(Object.keys(SKILLS).length);
    for (const [id, s] of Object.entries(SKILLS)) {
      expect(s.id).toBe(id);
      expect(id).toMatch(/^[a-z]{3,20}$/);
      expect(s.name.length).toBeLessThanOrEqual(16);
      expect(s.mods || s.move).toBeTruthy();
      expect(s.max).toBeLessThanOrEqual(3); // (two bits when it is saved)
      const texts = Array.from({ length: s.max }, (_, i) => skillText(id, i + 1));
      expect(new Set(texts).size, id).toBe(s.max);
      for (const t of texts) expect(t, id).not.toMatch(/undefined|NaN|\d\.\d\d/);
    }
  });

  it('every class has two paths of the same size, with one big skill at the end', () => {
    expect(Object.keys(PATHS)).toEqual(CLASS_IDS);
    for (const cls of CLASS_IDS) {
      expect(PATHS[cls]).toHaveLength(2);
      for (const p of PATHS[cls]) {
        expect(p.skills.map((s) => SKILLS[s].max)).toEqual([3, 3, 2, 1]);
        expect(p.skills.map((s) => SKILLS[s].big)).toEqual([false, false, false, true]);
        for (const s of p.skills) expect([SKILLS[s].cls, SKILLS[s].path]).toEqual([cls, p.id]);
      }
    }
    expect(spentPoints(TRUNK_FULL)).toBe(22);
  });

  it('a skill opens with a point in the one above it, the big one when everything above it is full', () => {
    expect(skillBlocked({}, 'sharp', 1)).toBe('no_points');
    expect(skillBlocked({}, 'sharp', 2)).toBe(null);
    expect(skillBlocked({}, 'hands', 9)).toBe('above_empty');
    expect(skillBlocked({ sharp: 1 }, 'hands', 9)).toBe(null);
    expect(skillBlocked({ sharp: 1 }, 'trigger', 9)).toBe('above_empty');
    expect(skillBlocked({ sharp: 3 }, 'sharp', 9)).toBe('skill_full');
    expect(skillBlocked({ sharp: 1 }, 'sharp', 2)).toBe('no_points');
    for (const id of ['x', 'constructor', '__proto__', undefined]) expect(skillBlocked({}, id, 30)).toBe('unknown_skill');
    const healer = all('healer', ['angel']);
    expect(skillBlocked({ ...healer, supplies: 1 }, 'angel', 30)).toBe('above_not_full');
    expect(skillBlocked({ ...healer, medicine: 2 }, 'angel', 30)).toBe('above_not_full');
    expect(skillBlocked(healer, 'angel', 30)).toBe(null);
  });

  it('the class part starts at level 5, and the first point in a path closes the other', () => {
    expect(skillBlocked({}, 'medicine', CLASS_LEVEL - 1)).toBe('level_too_low');
    for (const p of PATHS.medic) expect(skillBlocked({}, p.skills[0], CLASS_LEVEL)).toBe(null);
    expect(pathOf({}, 'medic')).toBe(null);
    const mine = learnSkill({}, 'medicine');
    expect(pathOf(mine, 'medic')).toBe('healer');
    expect(skillBlocked(mine, 'burning', 9)).toBe('other_path');
    expect(skillBlocked(mine, 'wide', 9)).toBe(null);
    expect(skillBlocked(mine, 'spikes', 9)).toBe(null); // another class: open, but paid from the same points
    expect([freePoints(mine, 5), freePoints(learnSkill(mine, 'spikes'), 5), freePoints(mine, 1)]).toEqual([3, 2, 0]);
  });

  it('whatever breaks a rule is left out', () => {
    expect(fitSkills({ sharp: 3, hands: 2 }, 3)).toEqual({ sharp: 2 }); // too many for the level
    expect(fitSkills({ hands: 2 }, 30)).toEqual({}); // nothing above it
    expect(fitSkills({ medicine: 1, burning: 1 }, 30)).toEqual({ medicine: 1 }); // both paths
    expect(fitSkills({ medicine: 1 }, 4)).toEqual({}); // too early
    expect(fitSkills({ sharp: 99, tough: -3, wind: 'x', nothing: 3, __proto__: { skin: 3 } }, 30)).toEqual({ sharp: 3 });
    expect(fitSkills(null, 30)).toEqual({});
    const everything = fitSkills(Object.fromEntries(SKILL_IDS.map((s) => [s, 3])), 30);
    expect(spentPoints(everything)).toBe(29);
    expect(fitSkills(everything, 30)).toEqual(everything);
  });

  it('fits into a few numbers and comes back the same', () => {
    expect(SKILL_GROUPS).toEqual(['trunk', ...CLASS_IDS]);
    for (const skills of [{}, { sharp: 1 }, { ...TRUNK_FULL, ...all('healer') }, { ...all('grenadier'), ...all('marksman'), scavenger: 2 }]) {
      const n = skillNumbers(skills);
      expect(Object.keys(n)).toEqual(SKILL_GROUPS);
      for (const x of Object.values(n)) { expect(Number.isInteger(x)).toBe(true); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(2 ** 18); }
      expect(readSkillNumbers(n)).toEqual(skills);
    }
    expect(readSkillNumbers(null)).toEqual({});
    expect(readSkillNumbers({ trunk: 2 ** 31 - 1 })).toEqual(TRUNK_FULL); // never more than a skill has
  });

  it('class skills count while you play that class', () => {
    const skills = { sharp: 2, ...all('marksman'), ...all('builder') };
    const soldier = playerMods(skills, 'soldier'), medic = playerMods(skills, 'medic');
    expect(soldier.dmg).toBeCloseTo(1.1 * CLASSES.soldier.mods.dmg);
    expect([soldier.pierce, soldier.solid, soldier.build]).toEqual([1, 1, 1]);
    expect(medic.dmg).toBeCloseTo(1.1);
    expect([medic.pierce, medic.crit]).toEqual([0, 0]);
    expect(moveOf('medic', all('berserker'))).toEqual(CLASSES.medic.move);
    expect(moveOf(null, skills)).toBe(null);
    expect(CLASSES.soldier.move.seconds).toBe(moveOf('soldier', {}).seconds); // (a skill never changes the class itself)
  });
});

// ---- in the match ----------------------------------------------------------------------------------------------
const room = (cls, skills = {}, { mode = 'coop', n = 1, more = [], opts } = {}) => makeRoom(mode, n, {}, 42, [{ cls, skills }, ...more], opts);
const near = (r, dx, dy = 0) => { const c = core(r); return { x: c.x + dx, y: c.y + dy }; };
const special = (r, i = 0) => act(r, i, { t: 'special' });
const dummy = (r, x, y, type = 'walker') => { const z = zombieOf(r, type, x, y); z.hp = z.maxHp = 1e5; z.dmgMult = 0; return z; };
const kill = (r, z, by = 'p0') => r.combat.damageZombie(z, 1e6, by, null, { hand: true });
/** What a player with these skills loses when something hits them for `n`. */
const hurt = (cls, skills, n = 40, before = () => {}) => { const r = room(cls, skills), p = P(r); before(r); const h = p.health; r.combat.damagePlayer(p, n, null); return h - p.health; };

describe('the trunk, for everybody', () => {
  it('Tough, Thick Skin and Second Wind', () => {
    const r = room(null, { tough: 3 });
    expect(P(r).maxHealth).toBe(Math.round(100 * (1 + 3 * SKILLS.tough.per)));
    expect(P(r).health).toBe(P(r).maxHealth);
    expect(hurt(null, { skin: 3 }) / hurt(null, {})).toBeCloseTo(1 - 3 * SKILLS.skin.per);
    const w = room(null, { wind: 2 }), p = P(w);
    w.combat.damagePlayer(p, 60, null);
    const low = p.health;
    idle(w, 2 * T);
    expect(p.health).toBe(low); // too soon
    idle(w, 5 * T);
    expect(p.health).toBeGreaterThan(low + 2 * 2 * SKILLS.wind.per);
  });
  it('Quick Hands', () => {
    const seconds = (skills) => { const r = room(null, skills), p = P(r); p.weapons.get('pistol').mag = 1; act(r, 0, { t: 'reload' }); return p.reloadLeft; };
    expect(seconds({ hands: 2 }) / seconds({})).toBeCloseTo(1 - 2 * SKILLS.hands.per);
  });
  it('Lumberjack, Pack Rat and Scavenger', () => {
    expect(playerMods({ lumber: 2 }).yield).toBeCloseTo(1 + 2 * SKILLS.lumber.per);
    const slots = (skills) => { const r = room(null, skills); return r.poolOf(P(r)).slots; };
    expect(slots({ pack: 2 }) - slots({})).toBe(2);
    expect(playerMods({}).ammoDrop).toBe(0.1);
    expect(playerMods({ scavenger: 2 }).ammoDrop).toBeCloseTo(0.1 + 2 * SKILLS.scavenger.per);
    const r = room(null, { scavenger: 2 }), p = P(r), at = near(r, 200), had = p.reserve.pistol;
    r.rng = () => 0.19; // more than the 10% everybody has
    kill(r, dummy(r, at.x, at.y));
    expect(Object.values(p.reserve).reduce((a, n) => a + n, 0)).toBeGreaterThan(had);
  });
  it('a point that is learned in the middle of the match counts at once', () => {
    const r = room(null, {}, { n: 2 }), p = P(r);
    p.health = 50;
    r.setSkills('p0', { tough: 1, lumber: 1, pack: 1 });
    expect([p.maxHealth, p.health]).toEqual([107, 57]);
    expect(r.poolOf(p).slots).toBe(r.poolOf(P(r, 1)).slots + 1);
    r.tick();
    expect(r.events.find((e) => e.k === 'fx' && e.f === 'skill')).toMatchObject({ p: 'p0' });
    expect(readSkillNumbers(p.toYou(r.poolOf(p), 0).sk)).toEqual({ tough: 1, lumber: 1, pack: 1 });
  });
  it('does nothing in Bomb Defusal and in the training', () => {
    for (const [mode, opts] of [['bomb', {}], ['bomb', { ranked: true }], ['coop', { tutorial: true }]]) {
      const r = room('tank', { sharp: 3, tough: 3, ...all('guardian') }, { mode, n: 2, opts }), p = P(r);
      expect([p.skills, p.cls, p.ownMove, p.dmgMult, p.mods.armor], mode).toEqual([null, null, null, 1, 1]);
      expect(p.toYou(r.poolOf(p), 0).sk).toBe(undefined); // (so the app shows no tree)
      r.setSkills('p0', { sharp: 1 });
      expect(p.dmgMult).toBe(1);
      r.stop();
    }
  });
  it('counts in every other mode, Ranked or not, and so does a point that is learned there', () => {
    const skills = { sharp: 2, tough: 3, ...all('guardian') };
    for (const mode of Object.keys(MODE_RULES).filter((m) => m !== 'bomb')) for (const ranked of [false, true]) {
      const r = room('tank', skills, { mode, n: 2, opts: { ranked } }), p = P(r), at = `${mode}${ranked ? ' ranked' : ''}`;
      expect([p.skills, p.mods, p.ownMove], at).toEqual([skills, playerMods(skills, 'tank'), moveOf('tank', skills)]);
      expect([p.maxHealth, p.dmgMult], at).toEqual([Math.round(100 * 1.3 * 1.21), 1.1]);
      expect(readSkillNumbers(p.toYou(r.poolOf(p), 0).sk), at).toEqual(skills);
      r.setSkills('p0', { ...skills, sharp: 3 });
      expect(p.dmgMult, at).toBeCloseTo(1.15);
      r.stop();
    }
  });
});

describe('Medic', () => {
  const circle = (r) => r.classes.netList().find((s) => s.k === 'heal');

  it('Healer: the circle heals more, is bigger and ready sooner', () => {
    const m = moveOf('medic', all('healer', ['angel'])), base = CLASSES.medic.move;
    expect([m.heal, m.radius, m.cooldown]).toEqual([expect.closeTo(base.heal * (1 + 3 * SKILLS.medicine.per)), expect.closeTo(base.radius * (1 + 3 * SKILLS.wide.per)), base.cooldown - 2 * SKILLS.supplies.per]);
    const healed = (skills) => { const r = room('medic', skills), p = P(r); special(r); p.health = 1; idle(r, 2 * T); return p.health; };
    expect(healed({ medicine: 3 })).toBeGreaterThan(healed({}) * 1.1);
    const r = room('medic', { wide: 3 });
    special(r);
    expect(circle(r).r).toBe(Math.round(m.radius));
    expect(P(r).moveCd).toBe(base.cooldown);
  });

  it('Guardian Angel: whoever is knocked down in the circle gets back up, the Medic too', () => {
    const r = room('medic', all('healer'), { n: 3 }), at = near(r, 150);
    [[0, 0], [60, 0], [400, 0]].forEach(([dx, dy], i) => place(r, i, at.x + dx, at.y + dy));
    special(r);
    for (let i = 0; i < 3; i++) r.combat.damagePlayer(P(r, i), 1e4, null);
    idle(r, 5);
    expect([0, 1, 2].map((i) => P(r, i).state)).toEqual([PSTATE.DOWNED, PSTATE.DOWNED, PSTATE.DOWNED]);
    expect(r.rv.get('p1')).toBeGreaterThan(0); // (the ring that fills up)
    const had = P(r).xpEarned;
    idle(r, Math.ceil(RULES.reviveSeconds * T) + 2);
    expect([0, 1, 2].map((i) => P(r, i).state)).toEqual([PSTATE.ALIVE, PSTATE.ALIVE, PSTATE.DOWNED]);
    expect(P(r).revives).toBe(1); // for the friend, not for getting up themselves
    expect(P(r).xpEarned - had).toBeGreaterThanOrEqual(XP.revive);
    const plain = room('medic', all('healer', ['angel']), { n: 2 });
    place(plain, 0, at.x, at.y); place(plain, 1, at.x + 60, at.y);
    special(plain);
    plain.combat.damagePlayer(P(plain, 1), 1e4, null);
    idle(plain, CLASSES.medic.move.seconds * T);
    expect(P(plain, 1).state).toBe(PSTATE.DOWNED);
  });

  it('Fighter: the circle burns more, and beaten zombies give health back', () => {
    const burned = (skills) => {
      const r = room('medic', skills), at = near(r, 200);
      place(r, 0, at.x, at.y);
      const z = dummy(r, at.x + 80, at.y);
      special(r);
      for (let i = 0; i < 3 * T; i++) { Object.assign(z, { x: at.x + 80, y: at.y }); idle(r, 1); }
      return 1e5 - z.hp;
    };
    expect(burned({ burning: 3 }) / burned({})).toBeCloseTo(1 + 3 * SKILLS.burning.per, 1);
    const r = room('medic', { burning: 1, blood: 3 }), p = P(r), at = near(r, 300);
    p.health = 40;
    kill(r, dummy(r, at.x, at.y));
    expect(p.health).toBeCloseTo(40 + 3 * SKILLS.blood.per);
  });

  it('Adrenaline: your weapons hit harder while the circle is there, and no longer', () => {
    const r = room('medic', all('fighter', ['walk'])), p = P(r), plain = p.punch;
    special(r);
    expect(p.punch / plain).toBeCloseTo(1 + 2 * SKILLS.adrenaline.per);
    idle(r, CLASSES.medic.move.seconds * T + 2);
    expect(p.punch).toBe(plain);
    special(r);
    p.moveCd = 0; special(r);
    r.combat.damagePlayer(p, 1e4, null);
    idle(r, 1);
    expect(p.boost).toBe(1);
  });

  it('Walking Circle: it goes where the Medic goes, and stays where they fall', () => {
    const r = room('medic', all('fighter')), at = near(r, 200);
    place(r, 0, at.x, at.y);
    special(r);
    expect(circle(r)).toMatchObject({ x: Math.round(at.x), f: 1 });
    place(r, 0, at.x + 90, at.y);
    idle(r, 1);
    expect(circle(r).x).toBe(Math.round(at.x + 90));
    P(r).state = PSTATE.DOWNED;
    P(r).x += 50;
    idle(r, 1);
    expect(circle(r).x).toBe(Math.round(at.x + 90));
    const plain = room('medic', all('fighter', ['walk']));
    special(plain);
    expect(circle(plain).f).toBe(undefined);
  });
});

describe('Engineer', () => {
  const RES = { wood: 900, stone: 900, iron: 900, gold: 900 };
  const wall = (r, dx = 160, type = 'wood_wall') => {
    const s = near(r, dx);
    place(r, 0, s.x - 60, s.y);
    const out = act(r, 0, { t: 'build', type, tx: tile(s.x), ty: tile(s.y) });
    expect(out.ok, out.error).toBe(true);
    return r.buildings.list.get(out.id);
  };

  it('Solid Work: more health, also after an upgrade and for what is there already', () => {
    const k = 1 + 3 * SKILLS.solid.per, r = room('engineer', { solid: 3 });
    give(r, 0, RES);
    const b = wall(r);
    expect([b.maxHp, b.hp]).toEqual([Math.round(buildingHp('wood_wall', 1) * k), Math.round(buildingHp('wood_wall', 1) * k)]);
    act(r, 0, { t: 'upgrade', id: b.id });
    expect(b.level).toBe(2);
    expect(b.maxHp).toBe(Math.round(buildingHp('wood_wall', 2) * k));
    expect(P(r).maxHealth).toBe(Math.round(P(room('engineer')).maxHealth * (1 + SKILLS.solid.per)));
    const late = room('engineer', {}, { n: 2 });
    give(late, 0, RES);
    const c = wall(late);
    c.hp -= 30;
    late.setSkills('p0', { solid: 1 });
    expect(c.maxHp).toBe(Math.round(buildingHp('wood_wall', 1) * (1 + SKILLS.solid.per)));
    expect(c.maxHp - c.hp).toBeCloseTo(30);
    P(late, 1).mods.solid = 1.5;
    late.setSkills('p1', {});
    expect(c.maxHp).toBe(Math.round(buildingHp('wood_wall', 1) * (1 + SKILLS.solid.per))); // (only what is your own)
  });

  it('Thrifty and Master Repairs', () => {
    expect(playerMods({ thrifty: 3 }, 'engineer').build).toBeCloseTo(CLASSES.engineer.mods.build * (1 - 3 * SKILLS.thrifty.per));
    const cost = (skills) => { const r = room('engineer', skills); give(r, 0, RES); const pool = r.poolOf(P(r)), had = pool.res.wood; wall(r); return had - pool.res.wood; };
    expect(cost({ solid: 1, thrifty: 3 })).toBe(costFor(BUILDINGS.wood_wall.build, playerMods({ thrifty: 3 }, 'engineer').build).wood);
    const m = playerMods({ repairs: 2 }, 'engineer');
    expect(m.mend).toBeCloseTo(classMods('engineer').mend + 2 * SKILLS.repairs.per);
    const far = (skills) => {
      const r = room('engineer', skills);
      give(r, 0, RES);
      const a = wall(r), b = wall(r, 160 + 32 * 5);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(MEND_RADIUS);
      a.hp = b.hp = 10;
      place(r, 0, a.x - 40, a.y);
      const out = act(r, 0, { t: 'repair', id: a.id });
      expect(out.ok, out.error).toBe(true);
      return b.hp;
    };
    expect(far({})).toBe(10);
    expect(far({ repairs: 2 })).toBeGreaterThan(10);
  });

  it('Self-Repair: everything they have built mends itself, but not the crystal or what others built', () => {
    const r = room('engineer', all('builder'), { n: 2 });
    give(r, 0, RES);
    const b = wall(r), other = wall(r, 224);
    other.ownerId = 'p1';
    b.hp = other.hp = 10;
    core(r).hp -= 100;
    const crystal = core(r).hp;
    idle(r, 10 * T);
    expect(b.hp).toBeCloseTo(10 + 10 * SKILLS.selffix.per * b.maxHp, 0);
    expect(other.hp).toBe(10);
    expect(core(r).hp).toBe(crystal);
    idle(r, 200 * T);
    expect(b.hp).toBe(b.maxHp);
  });

  it('Gunner: the mini turret is stronger, stays longer, and there are two of them', () => {
    const base = CLASSES.engineer.move, r = room('engineer', all('gunner')), p = P(r);
    special(r);
    const minis = [...r.classes.stays.values()];
    expect(minis).toHaveLength(2);
    for (const m of minis) {
      expect(m.damage).toBeCloseTo(base.damage * (1 + 3 * SKILLS.barrels.per) * p.dmgMult);
      expect(m.left).toBe(base.seconds + 3 * SKILLS.battery.per);
    }
    expect(Math.hypot(minis[0].x - minis[1].x, minis[0].y - minis[1].y)).toBeGreaterThan(20); // side by side
    expect(r.classes.netList()[0].l).toBe(minis[0].left);
    const one = room('engineer', all('gunner', ['twins']));
    special(one);
    expect(one.classes.stays.size).toBe(1);
    expect(base.count).toBe(1);
  });

  it('Tuned Towers: turrets, traps and mines hit harder, and go on doing so when their owner leaves', () => {
    for (const type of ['basic_turret', 'spike_trap', 'landmine']) {
      const r = room('engineer', { barrels: 1, battery: 1, towers: 2 }, { n: 2 });
      give(r, 0, RES);
      const b = wall(r, 160, type), k = (1 + 2 * SKILLS.towers.per) * P(r).dmgMult;
      expect(r.buildings._power(b)).toBeCloseTo(k);
      r.removePlayer('p0');
      expect(r.buildings._power(b)).toBeCloseTo(k);
    }
  });
});

describe('Tank', () => {
  it('Guardian: a longer shield, sooner ready, and less damage all the time', () => {
    const m = moveOf('tank', all('guardian')), base = CLASSES.tank.move;
    expect([m.seconds, m.cooldown]).toEqual([base.seconds + 3 * SKILLS.longshield.per, base.cooldown - 2 * SKILLS.again.per]);
    expect(hurt('tank', { longshield: 1, iron: 3 }) / hurt('tank', {})).toBeCloseTo(1 - 3 * SKILLS.iron.per);
  });

  it('Stand Behind Me: friends close to the shield take half the damage', () => {
    const r = room('tank', all('guardian'), { n: 3 }), at = near(r, 150);
    [0, 60, 500].forEach((dx, i) => place(r, i, at.x + dx, at.y));
    const loss = (i) => { const p = P(r, i), h = (p.health = p.maxHealth); r.combat.damagePlayer(p, 40, null); return h - p.health; };
    expect([loss(1), loss(2)]).toEqual([40, 40]);
    special(r);
    expect([loss(1), loss(2)]).toEqual([20, 40]);
    expect(loss(0)).toBeCloseTo(40 * CLASSES.tank.move.armor * P(r).mods.armor); // the Tank: only their own shield
    P(r).moveLeft = 0;
    expect(loss(1)).toBe(40);
    const plain = room('tank', all('guardian', ['cover']), { n: 2 });
    special(plain);
    place(plain, 1, P(plain).x + 40, P(plain).y);
    plain.combat.damagePlayer(P(plain, 1), 40, null);
    expect(P(plain, 1).health).toBe(P(plain, 1).maxHealth - 40);
  });

  it('Brawler: spikes, heavy hands and light feet', () => {
    expect(moveOf('tank', { spikes: 3 }).thorns).toBeCloseTo(CLASSES.tank.move.thorns * (1 + 3 * SKILLS.spikes.per));
    const slam = (skills) => {
      const r = room('tank', skills), p = P(r), at = near(r, 200);
      place(r, 0, at.x, at.y);
      r.rng = () => 0.999; // (no critical hit)
      p.giveWeapon('bat');
      act(r, 0, { t: 'weapon', w: 'bat' });
      idle(r, 10);
      const z = dummy(r, at.x + 30, at.y);
      run(r, 2, 'p0', { aim: 0, fire: true });
      return 1e5 - z.hp;
    };
    expect(slam({})).toBeGreaterThan(0);
    expect(slam({ spikes: 1, heavy: 3 }) / slam({})).toBeCloseTo(1 + 3 * SKILLS.heavy.per);
    expect(playerMods({ feet: 2 }, 'tank').speed).toBeCloseTo(CLASSES.tank.mods.speed * (1 + 2 * SKILLS.feet.per));
  });

  it('Shockwave: the shield throws back whatever is close, and hurts it', () => {
    const r = room('tank', all('brawler')), at = near(r, 220), { shock } = moveOf('tank', all('brawler'));
    place(r, 0, at.x, at.y);
    const close = dummy(r, at.x + 60, at.y), far = dummy(r, at.x + shock.radius + 90, at.y);
    r.tick();
    const x = close.x;
    special(r);
    idle(r, 6);
    expect(1e5 - close.hp).toBeGreaterThanOrEqual(shock.damage * P(r).dmgMult - 1);
    expect(close.x).toBeGreaterThan(x + 15);
    expect(far.hp).toBe(1e5);
  });
});

describe('Soldier', () => {
  it('Berserker: a longer rage, sooner ready, and less damage in it', () => {
    const m = moveOf('soldier', all('berserker')), base = CLASSES.soldier.move;
    expect([m.seconds, m.cooldown]).toEqual([base.seconds + 3 * SKILLS.longrage.per, base.cooldown - 2 * SKILLS.temper.per]);
    const skills = { longrage: 1, nopain: 3 };
    expect(hurt('soldier', skills)).toBeCloseTo(40);
    expect(hurt('soldier', skills, 40, (r) => special(r))).toBeCloseTo(40 * (1 - 3 * SKILLS.nopain.per));
  });

  it('Blood Rush: every beaten zombie makes the rage longer, but only so much', () => {
    const r = room('soldier', all('berserker')), p = P(r), at = near(r, 300), { more, moreMost } = p.ownMove;
    kill(r, dummy(r, at.x, at.y));
    expect(p.moveLeft).toBe(0); // (not in a rage)
    special(r);
    const before = p.moveLeft;
    kill(r, dummy(r, at.x, at.y));
    expect(p.moveLeft).toBeCloseTo(before + more);
    for (let i = 0; i < 40; i++) kill(r, dummy(r, at.x, at.y));
    expect(p.moveLeft).toBeCloseTo(before + moreMost);
    p.moveLeft = 0; p.moveCd = 0;
    special(r);
    kill(r, dummy(r, at.x, at.y));
    expect(p.moveLeft).toBeCloseTo(before + more); // a new one starts over
  });

  it('Marksman: critical hits more often and harder', () => {
    const skills = { eye: 3, weak: 3 }, chance = (WEAPONS.pistol.crit ?? 0) + 3 * SKILLS.eye.per;
    const shot = (roll, s) => {
      const r = room('soldier', s), at = near(r, 200);
      place(r, 0, at.x, at.y);
      const z = dummy(r, at.x + 60, at.y);
      r.rng = () => roll;
      run(r, 6, 'p0', { aim: 0, fire: true });
      return { dmg: 1e5 - z.hp, base: WEAPONS.pistol.damage * P(r).dmgMult };
    };
    const lucky = shot(chance - 0.01, skills), not = shot(chance + 0.01, skills), plain = shot(chance - 0.01, {});
    expect(lucky.dmg / lucky.base).toBeCloseTo(CRIT_MULT * (1 + 3 * SKILLS.weak.per));
    expect(not.dmg / not.base).toBeCloseTo(1);
    expect(plain.dmg / plain.base).toBeCloseTo(1);
  });

  it('Full Pockets, and Straight Through', () => {
    const r = room('soldier', { eye: 1, weak: 1, pockets: 2 }), p = P(r);
    expect(p.ammoMax('pistol')).toBe(Math.round(AMMO.pistol.max * CLASSES.soldier.mods.ammo * (1 + 2 * SKILLS.pockets.per)));
    const hits = (skills) => {
      const x = room('soldier', skills), at = near(x, 200);
      place(x, 0, at.x, at.y);
      const zs = [60, 100, 140].map((dx) => dummy(x, at.x + dx, at.y));
      x.rng = () => 0.5;
      run(x, 1, 'p0', { aim: 0, fire: true });
      for (let i = 0; i < 8; i++) { zs.forEach((z, k) => Object.assign(z, { x: at.x + 60 + k * 40, y: at.y })); run(x, 1, 'p0', { aim: 0 }); }
      return zs.map((z) => z.hp < 1e5);
    };
    expect(hits({})).toEqual([true, false, false]);
    expect(hits(all('marksman'))).toEqual([true, true, false]);
  });
});

describe('Demolisher', () => {
  const booms = (r) => r.events.filter((e) => e.k === 'fx' && e.f === 'boom');
  /** Throws the sticky bomb at a zombie and lets everything blow up. */
  const bomb = (skills, prepare = () => {}) => {
    const r = room('demolisher', skills), at = near(r, 220);
    place(r, 0, at.x, at.y);
    const z = dummy(r, at.x + 90, at.y);
    prepare(r, at);
    run(r, 1, 'p0', { aim: 0 });
    expect(special(r).ok).toBe(true);
    for (let i = 0; i < 4 * T; i++) { Object.assign(z, { x: at.x + 90, y: at.y }); run(r, 1, 'p0', { aim: 0 }); }
    return { r, z, p: P(r) };
  };

  it('Bomber: the sticky bomb is stronger, bigger and ready sooner', () => {
    const m = moveOf('demolisher', all('bomber')), base = CLASSES.demolisher.move;
    expect([m.damage, m.radius, m.cooldown]).toEqual([expect.closeTo(base.damage * (1 + 3 * SKILLS.powder.per)), expect.closeTo(base.radius * (1 + 3 * SKILLS.bigbang.per)), base.cooldown - 2 * SKILLS.fuse.per]);
    const { r } = bomb({ powder: 1, bigbang: 3 });
    expect(booms(r)).toHaveLength(1);
    expect(booms(r)[0].r).toBeCloseTo(m.radius * CLASSES.demolisher.mods.blast, 0);
    expect(1e5 - bomb({ powder: 3 }).z.hp).toBeGreaterThan((1e5 - bomb({}).z.hp) * 1.25);
  });

  it('Cluster Bomb: it bursts into three small ones', () => {
    const { r } = bomb(all('bomber')), [big, ...small] = booms(r);
    expect(small).toHaveLength(3);
    for (const s of small) { expect(s.r).toBeLessThan(big.r); expect(Math.hypot(s.x - big.x, s.y - big.y)).toBeGreaterThan(20); }
  });

  it('Hot Stuff: grenades, rockets and mines, not bullets and not the sticky bomb', () => {
    const mods = playerMods({ hot: 3 }, 'demolisher');
    expect(mods.boom).toBeCloseTo(1 + 3 * SKILLS.hot.per);
    const thrown = (w, skills) => {
      const r = room('demolisher', skills), p = P(r);
      p.giveWeapon(w);
      act(r, 0, { t: 'weapon', w });
      idle(r, 10);
      run(r, 1, 'p0', { aim: 0, fire: true });
      return r.combat.projectiles.at(-1).damage;
    };
    for (const [w, k] of [['grenade', mods.boom], ['rocket_launcher', mods.boom], ['pistol', 1]]) expect(thrown(w, { hot: 3 }) / thrown(w, {}), w).toBeCloseTo(k);
    expect(bomb({ hot: 3 }).z.hp).toBeCloseTo(bomb({}).z.hp, 3);
    const r = room('demolisher', { hot: 3 });
    expect(r.buildings._powerOf(P(r), { type: 'landmine' }) / r.buildings._powerOf(P(r), { type: 'spike_trap' })).toBeCloseTo(mods.boom);
  });

  it('Dazed: explosions slow zombies down for a while, bosses only half as much', () => {
    const slowed = (skills, type) => {
      const r = room('demolisher', skills), at = near(r, 300), z = dummy(r, at.x, at.y, type);
      r.tick();
      r.combat.explode({ x: z.x, y: z.y, aoe: 80, damage: 10, ownerId: 'p0', team: 'coop' });
      return z.slowUntil > r.time ? [z.slowMult, z.slowUntil - r.time] : null;
    };
    expect(slowed({ hot: 1, daze: 2 }, 'walker')).toEqual([0.6, expect.closeTo(2)]);
    expect(slowed({ hot: 1, daze: 3 }, 'boss')).toEqual([0.8, expect.closeTo(3)]);
    expect(slowed({}, 'walker')).toBe(null);
  });

  it('Lucky Finds: a grenade now and then, or a rocket for the launcher', () => {
    const r = room('demolisher', { hot: 1, daze: 1, finds: 2 }), p = P(r), at = near(r, 300);
    r.rng = () => 2 * SKILLS.finds.per - 0.001;
    const one = () => kill(r, dummy(r, at.x, at.y));
    one();
    expect(p.weapons.has('grenade')).toBe(true);
    const had = p.reserve.grenade;
    one();
    expect(p.reserve.grenade).toBe(had + 1);
    p.giveWeapon('rocket_launcher');
    const rockets = p.reserve.rocket;
    one();
    expect(p.reserve.rocket).toBe(rockets + 1);
    r.rng = () => 2 * SKILLS.finds.per + 0.001;
    one();
    expect([p.reserve.rocket, p.reserve.grenade]).toEqual([rockets + 1, had + 1]);
  });

  it('Chain Reaction: what an explosion kills blows up too, and that ends', () => {
    const crowd = (skills, n) => {
      const r = room('demolisher', skills), at = near(r, 300), zs = Array.from({ length: n }, (_, i) => { const z = dummy(r, at.x + (i % 6) * 30, at.y + Math.floor(i / 6) * 30); z.hp = 5; return z; });
      r.tick();
      r.combat.explode({ x: zs[0].x, y: zs[0].y, aoe: 40, damage: 100, ownerId: 'p0', team: 'coop', hand: true });
      idle(r, 2 * T);
      return { booms: booms(r).length, dead: zs.filter((z) => z.dead).length, kills: P(r).kills };
    };
    const plain = crowd({}, 18), chain = crowd(all('grenadier'), 18);
    expect(plain.booms).toBe(1);
    expect(chain.booms).toBeGreaterThan(2);
    expect(chain.booms).toBeLessThanOrEqual(9);
    expect(chain.dead).toBeGreaterThan(plain.dead);
    expect(chain.kills).toBe(chain.dead);
    expect(crowd(all('grenadier'), 60).booms).toBeLessThanOrEqual(9);
  });
});

describe('bots have a tree, too', () => {
  const rngOf = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  it('with all the points of their level in it, by the rules', () => {
    for (const cls of [...CLASS_IDS, null]) {
      for (const level of [1, 3, 5, 12, 30]) {
        const tree = growTree({}, level, cls, rngOf(level + 7));
        expect(fitSkills(tree, level)).toEqual(tree);
        expect(freePoints(tree, level)).toBe(cls || level < 24 ? 0 : 29 - 22); // (without a class only the trunk)
        for (const id of Object.keys(tree)) expect([null, cls]).toContain(SKILLS[id].cls);
      }
    }
    const paths = new Set(Array.from({ length: 12 }, (_, i) => pathOf(growTree({}, 20, 'tank', rngOf(i + 1)), 'tank')));
    expect(paths.size).toBe(2);
  });

  it('they come with it, and use the points they get during the match', () => {
    const bots = botMembers('ABCDEF', 4, 7, [{ xp: xpForLevel(12) }]);
    for (const b of bots) expect(spentPoints(b.skills)).toBeGreaterThan(0);
    const r = makeRoom('coop', 1, {}, 42, [], { members: [{ id: 'p0', name: 'P0', xp: xpForLevel(4) }, { id: 'b1', name: 'B1', bot: true, xp: xpForLevel(4), cls: null, skills: { sharp: 3 } }] });
    const b = r.players.get('b1');
    r.addXp(b, xpForLevel(6) - b.totalXp);
    idle(r, 5 * T);
    expect(b.level).toBeGreaterThanOrEqual(6);
    expect(freePoints(b.skills, b.level)).toBe(0);
    expect(freePoints(P(r).skills, P(r).level)).toBe(3); // nobody spends them for a person
  });
});

// ---- over the wire --------------------------------------------------------------------------------------------
describe('learning and starting over', () => {
  const secret = 'skill secret', tokens = new ProgressTokens(secret), clients = [], repo = new MemoryRepo();
  let server;
  beforeAll(async () => { server = await startServer({ progressSecret: secret, accountRepo: repo, gameRules: { firstPrepSeconds: 9999 } }); });
  afterAll(async () => { await server.close(); });
  afterEach(async () => { for (const c of clients.splice(0)) { if (c.socket.connected) await Promise.race([c.call('lobby:leave'), new Promise((r) => { c.socket.once('disconnect', r); })]); c.close(); } });
  const join = async (auth, name) => { const c = await TestClient.connect(server.url, name, auth); clients.push(c); return c; };
  const guest = (level, coins = 0, skills = {}, name = 'Guest') => join({ progress: tokens.sign(xpForLevel(level), 0, coins, [], null, level, skills) }, name);
  const account = (level, coins = 0) => {
    const u = repo.register(`Acc${repo.users.size}`), row = repo.users.get(u.id);
    Object.assign(row.prog, { xp: xpForLevel(level), level, coins });
    row.marks.set('level_coins', level);
    return { ...u, row, in: () => join({ accessToken: u.token }) };
  };
  const learn = (c, id) => c.call('skills:learn', { id });

  it('a guest: point by point, saved in the token the server signs', async () => {
    const g = await guest(4);
    expect(g.session.skills).toEqual(skillNumbers({}));
    const r = await learn(g, 'tough');
    expect(r).toMatchObject({ ok: true, skills: skillNumbers({ tough: 1 }) });
    expect(tokens.read(r.progress)).toMatchObject({ xp: xpForLevel(4), skills: { tough: 1 } });
    expect((await learn(g, 'medicine')).error).toBe('level_too_low');
    expect((await learn(g, 'skin')).error).toBe('above_empty');
    expect(await learn(g, 'flying')).toMatchObject({ ok: false, error: 'invalid_request' });
    await learn(g, 'tough');
    const last = await learn(g, 'wind');
    expect((await learn(g, 'wind')).error).toBe('no_points');
    const back = await join({ progress: last.progress }, 'Guest');
    expect(back.session.skills).toEqual(skillNumbers({ tough: 2, wind: 1 }));
  });

  it('nobody can sign themselves a tree their level does not allow', async () => {
    const g = await guest(3, 0, { sharp: 3, tough: 3, medicine: 3 });
    expect(readSkillNumbers(g.session.skills)).toEqual({ sharp: 2 });
    expect(tokens.read(tokens.sign(0, 0, 0, [], null, 0, TRUNK_FULL)).skills).toEqual({});
  });

  it('starting over costs coins and brings every point back', async () => {
    const poor = await guest(9, RESET_PRICE - 1, { sharp: 2 });
    expect((await poor.call('skills:reset')).error).toBe('not_enough_coins');
    const g = await guest(9, RESET_PRICE + 20, { sharp: 2, medicine: 1 });
    const r = await g.call('skills:reset');
    expect(r).toMatchObject({ ok: true, coins: 20, skills: skillNumbers({}) });
    expect(tokens.read(r.progress)).toMatchObject({ coins: 20, skills: {} });
    expect((await g.call('skills:reset')).error).toBe('nothing_to_reset');
    expect((await learn(g, 'burning')).ok).toBe(true); // now the other path
  });

  it('two quick taps are one point', async () => {
    const g = await guest(9);
    const both = await Promise.all([learn(g, 'sharp'), learn(g, 'sharp')]);
    const n = both.filter((r) => r.ok).length;
    expect(readSkillNumbers((await learn(g, 'tough')).skills)).toEqual({ sharp: n, tough: 1 });
  });

  it('an account: kept in the database, on every device', async () => {
    const ann = account(8, 150), a = await ann.in();
    expect(a.session.skills).toEqual(skillNumbers({}));
    expect(await learn(a, 'sharp')).toMatchObject({ ok: true, coins: 150, progress: null });
    await learn(a, 'medicine');
    expect(ann.row.marks.get('skills_trunk')).toBe(skillNumbers({ sharp: 1 }).trunk);
    expect(ann.row.marks.get('skills_medic')).toBe(skillNumbers({ medicine: 1 }).medic);
    const b = await ann.in();
    expect(readSkillNumbers(b.session.skills)).toEqual({ sharp: 1, medicine: 1 });
    await learn(b, 'sharp');
    expect(readSkillNumbers((await a.waitFor('skills')).skills)).toEqual({ sharp: 2, medicine: 1 }); // the other device is told
    const r = await a.call('skills:reset');
    expect(r).toMatchObject({ ok: true, coins: 50, skills: skillNumbers({}) });
    expect([ann.row.prog.coins, ann.row.marks.get('skills_trunk'), ann.row.marks.get('skills_medic')]).toEqual([50, 0, 0]);
    expect((await b.waitFor('skills', (s) => s.coins === 50)).skills).toEqual(skillNumbers({}));
    expect((await learn(b, 'spikes')).ok).toBe(true);
    expect((await a.call('skills:reset')).error).toBe('not_enough_coins');
    expect(ann.row.prog.coins).toBe(50);
  });

  it('two devices at the same moment never undo each other', async () => {
    const ann = account(9), a = await ann.in(), b = await ann.in(), log = console.error;
    // as if another server had changed the tree meanwhile
    ann.row.marks.set('skills_trunk', skillNumbers({ tough: 2 }).trunk);
    expect(readSkillNumbers((await learn(a, 'sharp')).skills)).toEqual({ tough: 2, sharp: 1 });
    const out = await Promise.all([learn(a, 'sharp'), learn(b, 'lumber'), learn(b, 'lumber')]);
    const got = readSkillNumbers({ trunk: ann.row.marks.get('skills_trunk') });
    expect(spentPoints(got)).toBe(3 + out.filter((r) => r.ok).length);
    // the database fails in the middle of starting over: the coins come back
    ann.row.prog.coins = 300;
    const { moveMark } = repo;
    console.error = () => {};
    try {
      repo.moveMark = async () => { throw new Error('down'); };
      expect((await a.call('skills:reset')).error).toBe('server_busy');
      expect(ann.row.prog.coins).toBe(300);
      expect((await learn(a, 'sharp')).ok).toBe(false);
    } finally { repo.moveMark = moveMark; console.error = log; }
    expect(readSkillNumbers({ trunk: ann.row.marks.get('skills_trunk') })).toEqual(got);
  });

  it('a tree that could not be read is not shown, and never overwritten', async () => {
    const ann = account(9), { getMarks } = repo, log = console.error, mine = skillNumbers({ sharp: 3, hands: 1 }).trunk;
    ann.row.marks.set('skills_trunk', mine);
    console.error = () => {};
    try {
      repo.getMarks = async () => { throw new Error('down'); };
      const a = await ann.in();
      expect(a.session.skills).toBe(null);
      expect((await learn(a, 'sharp')).ok).toBe(false);
      expect(ann.row.marks.get('skills_trunk')).toBe(mine);
      repo.getMarks = getMarks;
      expect(readSkillNumbers((await learn(a, 'tough')).skills)).toEqual({ sharp: 3, hands: 1, tough: 1 });
    } finally { repo.getMarks = getMarks; console.error = log; }
  });

  it('a guest who signs in gets the tree of the account, not their own', async () => {
    const ann = account(6);
    ann.row.marks.set('skills_trunk', skillNumbers({ lumber: 1 }).trunk);
    const g = await guest(9, 0, { sharp: 2 });
    await g.call('lobby:create', { mode: 'coop', isPrivate: true });
    const a = await join({ accessToken: ann.token, reconnectToken: g.session.token });
    expect(a.session.room).toBeTruthy(); // the same place in the lobby
    expect(readSkillNumbers(a.session.skills)).toEqual({ lumber: 1 });
  });

  it('in a match: a point counts at once, also the one for a level that was just reached; no starting over', async () => {
    const g = await guest(4, 500, { sharp: 3 });
    await g.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect((await g.call('lobby:start')).ok).toBe(true);
    await g.waitFor('match:init');
    const game = [...server.rooms.rooms.values()].find((r) => r.members.has(g.session.id)).game, p = game.players.get(g.session.id);
    expect(p.skills).toEqual({ sharp: 3 });
    expect((await learn(g, 'tough')).error).toBe('no_points');
    expect((await g.call('skills:reset')).error).toBe('not_in_a_match');
    game.addXp(p, xpForLevel(5) - p.totalXp);
    expect(p.level).toBe(5);
    expect((await learn(g, 'tough')).ok).toBe(true);
    expect(p.mods.hp).toBeCloseTo(1 + SKILLS.tough.per);
    expect(readSkillNumbers((await g.waitFor('match:you', (y) => readSkillNumbers(y.sk).tough)).sk)).toEqual({ sharp: 3, tough: 1 });
    expect((await learn(g, 'tough')).error).toBe('no_points');
    await g.call('lobby:leave');
    const { token } = await g.waitFor('progress');
    expect(tokens.read(token)).toMatchObject({ skills: { sharp: 3, tough: 1 } });
  });
});
