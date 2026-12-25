import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { CLASSES, CLASS_IDS, CLASS_LEVEL, MEND_RADIUS, MODE_RULES, AMMO, BUILDINGS, RULES, STARTING_RESERVE, TILE_SIZE, WEAPONS, classFor, classMods, costFor, hasClasses, playerMods, repairCost, xpForLevel } from '@zd/shared';
import { PSTATE } from '../src/game/Player.js';
import { ProgressTokens } from '../src/auth/ProgressTokens.js';
import { botMembers } from '../src/game/bots/roster.js';
import { makeRoom, P, run, idle, place, core, act, give, tile, zombieOf } from './gameplay.helpers.js';
import { startServer, TestClient } from './helpers.js';

const { medic, engineer, tank, soldier, demolisher } = CLASSES;
const T = 20; // ticks in a second
const room = (cls, mode = 'coop', n = 1, more = [], opts) => makeRoom(mode, n, {}, 42, [{ cls }, ...more], opts);
const near = (r, dx, dy = 0) => { const c = core(r); return { x: c.x + dx, y: c.y + dy }; };
const special = (r, i = 0) => act(r, i, { t: 'special' });
const dummy = (r, x, y, type = 'walker') => { const z = zombieOf(r, type, x, y); z.hp = z.maxHp = 1e5; z.dmgMult = 0; return z; };

describe('the rules', () => {
  it('a class needs level 5, and must be one that exists', () => {
    expect(CLASS_LEVEL).toBe(5);
    expect(CLASS_IDS).toEqual(['medic', 'engineer', 'tank', 'soldier', 'demolisher']);
    expect(classFor('medic', xpForLevel(5))).toBe('medic');
    for (const [id, xp] of [['medic', xpForLevel(5) - 1], ['constructor', 1e6], [null, 1e6], [undefined, 1e6]]) expect(classFor(id, xp)).toBe(null);
  });
  it('goes together with your skills', () => {
    expect(playerMods({ hands: 1 }, 'soldier').reload).toBeCloseTo(playerMods({ hands: 1 }).reload * 0.75);
    expect(playerMods({ tough: 2 }, 'tank').hp).toBeCloseTo(playerMods({ tough: 2 }).hp * 1.3);
    expect(playerMods({}, null)).toMatchObject(classMods(null));
  });
  it('cheaper is never free', () => {
    expect(costFor({ wood: 10, gold: 1, iron: 0 }, 0.75)).toEqual({ wood: 8, gold: 1, iron: 0 });
    expect(costFor(null, 0.75)).toBe(null);
  });
  it('every class has all it needs to be shown', () => {
    for (const c of Object.values(CLASSES)) {
      for (const s of [c.name, c.icon, c.text, c.move.name, c.move.short, c.move.icon, c.move.text]) expect(s).toMatch(/\w/);
      expect(c.tint).toMatch(/^#[0-9a-f]{6}$/);
      expect(c.move.cooldown).toBeGreaterThan(c.move.seconds ?? 0);
    }
  });
});

describe('the special move', () => {
  it('needs a class, takes its time to get ready again, and says so', () => {
    const plain = room(undefined);
    expect(special(plain).error).toBe('no_class');
    const r = room('tank'), p = P(r);
    expect(special(r)).toEqual({ ok: true });
    expect(p.toYou(r.poolOf(p), 0).cls).toEqual({ id: 'tank', cd: tank.move.cooldown, on: tank.move.seconds });
    expect(special(r).error).toBe('not_ready');
    idle(r, tank.move.cooldown * T + 1);
    expect(p.moveCd).toBe(0);
    expect(p.dirty).toBe(false);
    expect(special(r).ok).toBe(true);
  });
  it('is not for zombies, the dead, or the one behind the wheel', () => {
    const r = room('tank', 'coop', 2), p = P(r);
    p.vehicles.car = 100;
    r.setRide(p, 'car');
    expect(special(r).error).toBe('riding');
    r.setRide(p, null);
    r.turn(p);
    expect(special(r).error).toBe('you_are_a_zombie');
    r._unturn(p);
    p.state = PSTATE.DOWNED;
    expect(special(r).error).toBe('not_alive');
  });
  it('exists in every mode but Bomb Defusal, Ranked or not', () => {
    for (const mode of Object.keys(MODE_RULES)) for (const ranked of [false, true]) {
      const r = room('tank', mode, 2, [], { ranked }), p = P(r), at = `${mode}${ranked ? ' ranked' : ''}`;
      expect(hasClasses(mode), at).toBe(mode !== 'bomb');
      expect([p.cls, p.maxHealth, p.speedMult], at).toEqual(mode === 'bomb' ? [null, 100, 1] : ['tank', 130, tank.mods.speed]);
      expect(special(r), at).toEqual(mode === 'bomb' ? { ok: false, error: 'no_class' } : { ok: true });
      r.stop();
    }
  });
  it('does not exist in the training', () => {
    const r = room('tank', 'coop', 1, [], { tutorial: true }), p = P(r);
    expect([p.cls, p.maxHealth, p.speedMult]).toEqual([null, 100, 1]);
    expect(special(r).error).toBe('no_class');
  });
  it('everybody learns who plays what', () => {
    const r = room('medic', 'coop', 2);
    expect(r.initPayload('p1').players.map((q) => q.cls)).toEqual(['medic', undefined]);
  });
});

describe('Medic', () => {
  it('gets a friend back up in half the time', () => {
    const seconds = (cls) => {
      const r = room(cls, 'coop', 2), at = near(r, 150);
      place(r, 0, at.x, at.y); place(r, 1, at.x + 20, at.y);
      r.combat.damagePlayer(P(r, 1), 1e4, null);
      expect(P(r, 1).state).toBe(PSTATE.DOWNED);
      let n = 0;
      while (P(r, 1).state === PSTATE.DOWNED && n < 200) { run(r, 1, 'p0', { use: true }); n++; }
      return n / T;
    };
    expect(seconds('medic')).toBeCloseTo(RULES.reviveSeconds / 2, 0);
    expect(seconds(null)).toBeCloseTo(RULES.reviveSeconds, 0);
  });
  it('heals everybody in the circle, and nobody outside of it', () => {
    const r = room('medic', 'coop', 3), at = near(r, 150);
    [[0, 0], [100, 0], [260, 0]].forEach(([dx, dy], i) => { place(r, i, at.x + dx, at.y + dy); P(r, i).health = 20; });
    expect(special(r).ok).toBe(true);
    const stay = r.classes.netList();
    expect(stay).toMatchObject([{ k: 'heal', r: medic.move.radius, by: 'p0' }]);
    expect(r.initPayload('p1').stays).toEqual(stay); // for somebody who comes back in the middle of it
    P(r, 0).health = 20; P(r, 1).health = 20;
    idle(r, medic.move.seconds * T + 2);
    for (const [i, own] of [[0, medic.mods.regen], [1, 0]]) expect(P(r, i).health).toBeCloseTo(20 + (100 * medic.move.heal + own) * medic.move.seconds, -1);
    expect(P(r, 2).health).toBe(20);
    expect(r.classes.netList()).toEqual([]);
    expect(r.events.filter((e) => e.k === 'stay' || e.k === 'stayx')).toHaveLength(2);
  });
  it('heals slowly all the time, but never beyond full health', () => {
    const r = room('medic', 'coop', 2), [p, q] = [P(r), P(r, 1)], at = near(r, 150);
    [0, 1].forEach((i) => { place(r, i, at.x + i * 40, at.y); P(r, i).health = 50; });
    idle(r, 5 * T);
    expect(p.health).toBeCloseTo(50 + 5 * medic.mods.regen, 0);
    expect(q.health).toBe(50);
    p.health = p.maxHealth - 1;
    idle(r, 5 * T);
    expect(p.health).toBe(p.maxHealth);
  });
  it('the circle burns the zombies in it, and nobody else', () => {
    const r = room('medic', 'coop', 2), at = near(r, 200);
    place(r, 0, at.x, at.y); place(r, 1, at.x + 40, at.y);
    const [inside, outside] = [dummy(r, at.x + 80, at.y), dummy(r, at.x + 80, at.y + 400)];
    special(r);
    for (let i = 0; i < medic.move.seconds * T + 2; i++) { Object.assign(inside, { x: at.x + 80, y: at.y }); Object.assign(outside, { x: at.x + 80, y: at.y + 400 }); idle(r, 1); }
    expect(1e5 - inside.hp).toBeCloseTo(medic.move.burn * medic.move.seconds, -1.5);
    expect(outside.hp).toBe(1e5);
    expect(P(r).damageDealt).toBeCloseTo(1e5 - inside.hp); // what it kills is the Medic's
    expect(P(r, 1).health).toBe(P(r, 1).maxHealth);
    const versus = room('medic', 'competitive', 2), foe = P(versus, 1);
    place(versus, 1, P(versus).x + 60, P(versus).y);
    foe.invuln = 0;
    special(versus);
    idle(versus, 4 * T);
    expect(foe.health).toBe(foe.maxHealth);
  });
  it('does not heal the other side, nor somebody who turned', () => {
    const versus = room('medic', 'competitive', 2);
    place(versus, 1, P(versus).x + 60, P(versus).y);
    P(versus).health = P(versus, 1).health = 30;
    special(versus);
    idle(versus, 3 * T);
    expect(P(versus).health).toBeGreaterThan(40);
    expect(P(versus, 1).health).toBe(30);
    const coop = room('medic', 'coop', 2), at = near(coop, 150);
    place(coop, 0, at.x, at.y); place(coop, 1, at.x + 60, at.y);
    coop.turn(P(coop, 1));
    P(coop, 1).health = 30;
    special(coop);
    idle(coop, 2 * T);
    expect(P(coop, 1).health).toBe(30);
  });
});

describe('Engineer', () => {
  /** The first free tile east of the core. */
  const spot = (r, type) => { const c = core(r); for (let i = 4; i < 12; i++) if (r.buildings.check(P(r), { type, tx: tile(c.x) + i, ty: tile(c.y), rot: 0 }).ok) return { tx: tile(c.x) + i, ty: tile(c.y) }; };
  const wall = (r, dy = 0) => { const s = spot(r, 'stone_wall'); place(r, 0, (s.tx - 2) * TILE_SIZE, (s.ty + dy) * TILE_SIZE); return act(r, 0, { t: 'build', type: 'stone_wall', ...s }); };
  const rich = (r) => give(r, 0, { wood: 200, stone: 200, iron: 200, gold: 200 });
  const paid = (r, fn) => { const pool = r.poolOf(P(r)).res, was = { ...pool }; expect(fn()).toMatchObject({ ok: true }); return Object.fromEntries(Object.entries(was).map(([k, v]) => [k, v - pool[k]]).filter(([, n]) => n)); };
  const all = (cost) => Object.fromEntries(Object.entries(cost).filter(([, n]) => n));

  it('pays a quarter less for building, upgrading and repairing, but gets nothing extra back', () => {
    for (const [cls, k] of [['engineer', 0.75], [null, 1]]) {
      const r = room(cls);
      rich(r);
      expect(paid(r, () => wall(r))).toEqual(all(costFor(BUILDINGS.stone_wall.build, k)));
      const b = [...r.buildings.list.values()].find((q) => q.type === 'stone_wall');
      b.hp = b.maxHp / 2;
      expect(paid(r, () => act(r, 0, { t: 'repair', id: b.id }))).toEqual(all(costFor(repairCost('stone_wall', 1, 2), k)));
      const back = paid(r, () => act(r, 0, { t: 'demolish', id: b.id }));
      for (const [res, n] of Object.entries(back)) expect(-n).toBeLessThan(costFor(BUILDINGS.stone_wall.build, k)[res]);
    }
  });
  it('mends what stands around a repaired building, but never the crystal', () => {
    for (const cls of ['engineer', null]) {
      const r = room(cls), c = core(r), mk = (dx, dy) => { const tx = tile(c.x) + dx, ty = tile(c.y) + dy; return r.buildings._create('wood_wall', 'coop', 'p0', tx, ty, 0, 1, 1, (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE); };
      rich(r);
      const [a, b, far] = [mk(3, 0), mk(3, 2), mk(3, 9)];
      expect(Math.hypot(a.x - far.x, a.y - far.y)).toBeGreaterThan(MEND_RADIUS);
      for (const q of [a, b, far, c]) q.hp = q.maxHp * 0.2;
      place(r, 0, a.x + 60, a.y);
      expect(act(r, 0, { t: 'repair', id: a.id }).ok).toBe(true);
      expect(a.hp).toBe(a.maxHp);
      expect(b.hp / b.maxHp).toBeCloseTo(cls ? 0.6 : 0.2);
      expect([far.hp / far.maxHp, c.hp / c.maxHp]).toEqual([0.2, 0.2]);
    }
  });
  it('the crystal still costs wood and stone to repair', () => {
    expect(repairCost('core', 750, 1000)).toEqual({ wood: 15, stone: 10 });
    const r = room(null), c = core(r);
    rich(r);
    c.hp = c.maxHp / 2;
    place(r, 0, c.x + 60, c.y);
    expect(paid(r, () => act(r, 0, { t: 'repair', id: c.id }))).toEqual({ wood: 30, stone: 20 });
  });
  it('drops a turret that shoots zombies until its time is up', () => {
    const r = room('engineer'), at = near(r, 220);
    place(r, 0, at.x, at.y);
    const z = dummy(r, at.x + 210, at.y); // (further away than a pet goes)
    const stay = () => { z.x = at.x + 210; z.y = at.y; idle(r, 1); };
    expect(special(r).ok).toBe(true);
    expect(r.classes.netList()).toMatchObject([{ k: 'mini', by: 'p0' }]);
    for (let i = 0; i < 4 * T; i++) stay();
    const dealt = 1e5 - z.hp;
    expect(dealt).toBeGreaterThan(5 * engineer.move.damage);
    expect(P(r).damageDealt).toBeGreaterThan(0); // the kills are yours
    for (let i = 0; i < (engineer.move.seconds - 4) * T + 2; i++) stay();
    expect(r.classes.netList()).toEqual([]);
    for (let i = 0; i < 12; i++) stay(); // (its last shots land)
    const left = z.hp;
    for (let i = 0; i < 3 * T; i++) stay();
    expect(z.hp).toBe(left);
  });
  it('the turret shoots exactly as often as it says', () => {
    const r = room('engineer'), at = near(r, 220), shots = [], { spawn } = r.combat;
    place(r, 0, at.x, at.y);
    const z = dummy(r, at.x + 210, at.y);
    r.combat.spawn = function (q) { if (q.damage === engineer.move.damage) shots.push(q); return spawn.call(this, q); };
    special(r);
    for (let i = 0; i < 12 * T; i++) { z.x = at.x + 210; z.y = at.y; idle(r, 1); }
    expect(Math.abs(shots.length - 12 / engineer.move.interval)).toBeLessThanOrEqual(1);
  });
  it('the turret takes the other side for a target too, but goes easy on people', () => {
    const r = room('engineer', 'competitive', 2), p = P(r), q = P(r, 1);
    place(r, 1, p.x + 120, p.y);
    q.invuln = 0;
    if (!r.lineClear(p.x + 34, p.y, q.x, q.y)) place(r, 1, p.x, p.y + 120);
    special(r);
    let n = 0;
    while (q.health === q.maxHealth && n++ < 60) idle(r, 1);
    expect(q.maxHealth - q.health).toBeCloseTo(engineer.move.damage * engineer.move.vsPlayers);
    expect(p.health).toBe(p.maxHealth);
  });
});

describe('Tank', () => {
  it('has more health and is a little slower', () => {
    const r = room('tank', 'coop', 2), [p, q] = [P(r), P(r, 1)];
    expect([p.maxHealth, p.health, q.maxHealth]).toEqual([130, 130, 100]);
    expect([p.speedMult, q.speedMult]).toEqual([tank.mods.speed, 1]);
    r.turn(p); // a zombie is a zombie...
    expect(p.speedMult).toBe(RULES.zombieSpeed);
    r._unturn(p); // ...and a Tank is a Tank again
    expect(p.speedMult).toBe(tank.mods.speed);
  });
  it('the shield takes most of a hit, for a few seconds', () => {
    const r = room('tank'), p = P(r);
    special(r);
    expect(p.toNet()[5] & 8192).toBe(8192);
    r.combat.damagePlayer(p, 40, null);
    expect(p.maxHealth - p.health).toBeCloseTo(40 * tank.move.armor);
    idle(r, tank.move.seconds * T + 1);
    expect(p.toNet()[5] & 8192).toBe(0);
    const h = p.health;
    r.combat.damagePlayer(p, 40, null);
    expect(h - p.health).toBeCloseTo(40);
  });
  it('a zombie that bites into the shield gets hurt, one that bites without it does not', () => {
    const bitten = (shield) => {
      const r = room('tank'), p = P(r), at = near(r, 260), z = dummy(r, at.x + 24, at.y);
      place(r, 0, at.x, at.y);
      let bites = 0;
      const { damagePlayer } = r.combat;
      r.combat.damagePlayer = function (...a) { bites++; return damagePlayer.apply(this, a); };
      if (shield) special(r);
      for (let i = 0; i < 4 * T; i++) { place(r, 0, at.x, at.y); idle(r, 1); }
      expect(bites).toBeGreaterThan(1);
      return (1e5 - z.hp) / bites / p.dmgMult;
    };
    expect(bitten(true)).toBeCloseTo(tank.move.thorns);
    expect(bitten(false)).toBe(0);
  });
  it('a player who hits the shield is not hurt by it', () => {
    const r = room('tank', 'competitive', 2), p = P(r), q = P(r, 1);
    place(r, 1, p.x + 30, p.y);
    p.invuln = q.invuln = 0;
    special(r);
    r.combat.damagePlayer(p, 20, 'p1');
    idle(r, T);
    expect(p.health).toBeLessThan(p.maxHealth);
    expect(q.health).toBe(q.maxHealth);
  });
  it('pulls the zombies away from a friend', () => {
    const r = room('tank', 'coop', 2), at = near(r, 260);
    place(r, 0, at.x, at.y); place(r, 1, at.x + 170, at.y);
    const z = dummy(r, at.x + 220, at.y);
    idle(r, 15);
    expect(z.tp?.id).toBe('p1');
    special(r);
    idle(r, 2);
    expect(z.tp?.id).toBe('p0');
    idle(r, tank.move.seconds * T + 15);
    place(r, 1, z.x + 30, z.y);
    idle(r, 15);
    expect(z.tp?.id).toBe('p1');
  });
});

describe('Soldier', () => {
  it('hits 10% harder', () => {
    const r = makeRoom('coop', 2, {}, 42, [{ cls: 'soldier', xp: xpForLevel(8) }, { xp: xpForLevel(8) }]);
    expect(P(r).dmgMult / P(r, 1).dmgMult).toBeCloseTo(1.1);
    expect(P(r).maxHealth).toBe(P(r, 1).maxHealth);
  });
  it('carries more ammo and reloads faster', () => {
    const r = room('soldier', 'coop', 2), [p, q] = [P(r), P(r, 1)];
    expect(p.reserve.pistol).toBe(Math.round(STARTING_RESERVE.pistol * 1.5));
    p.addAmmo('pistol', 1e4); q.addAmmo('pistol', 1e4);
    expect([p.reserve.pistol, q.reserve.pistol]).toEqual([AMMO.pistol.max * 1.5, AMMO.pistol.max]);
    for (const x of [p, q]) { x.weapons.get('pistol').mag = 1; r.combat.startReload(x); }
    expect(p.reloadLeft / q.reloadLeft).toBeCloseTo(0.75);
  });
  it('in a rage the magazine is full and the shots come twice as fast', () => {
    const shots = (rage) => {
      const r = room('soldier'), p = P(r);
      p.giveWeapon('smg'); p.addAmmo(WEAPONS.smg.ammo, 200); p.cur = 'smg';
      p.weapons.get('smg').mag = WEAPONS.smg.magazine;
      if (rage) { p.weapons.get('smg').mag = 0; r.combat.startReload(p); expect(special(r).ok).toBe(true); expect(p.weapons.get('smg').mag).toBe(WEAPONS.smg.magazine); expect(p.reloadLeft).toBe(0); }
      const n = r.events.length;
      run(r, T, 'p0', { fire: true });
      return r.events.slice(n).filter((e) => e.f === 'shot').length;
    };
    const calm = shots(false), rage = shots(true);
    expect(rage).toBeGreaterThanOrEqual(Math.min(WEAPONS.smg.magazine, calm * 1.8));
  });
  it('ends when you go down', () => {
    const r = room('soldier', 'coop', 2), p = P(r);
    special(r);
    expect(p.pace).toBe(soldier.move.interval);
    r.combat.damagePlayer(p, 1e4, null);
    idle(r, 1);
    expect([p.move, p.pace]).toEqual([null, 1]);
  });
});

describe('Demolisher', () => {
  it('the bomb sticks to a zombie, goes along with it, and then blows up', () => {
    const r = room('demolisher'), at = near(r, 220), p = P(r);
    place(r, 0, at.x, at.y);
    p.aim = 0;
    const z = dummy(r, at.x + 120, at.y), by = dummy(r, at.x + 170, at.y);
    expect(special(r).ok).toBe(true);
    const pr = r.combat.projectiles.find((q) => q.kind === 'sticky');
    for (let i = 0; i < 20 && !pr.stuck; i++) idle(r, 1);
    expect(pr.on).toBe(z);
    expect(z.hp).toBe(1e5); // not yet
    const was = pr.x;
    z.x += 30;
    idle(r, 1);
    expect(pr.x - was).toBeGreaterThan(20);
    idle(r, Math.ceil(demolisher.move.fuse * T) + 1);
    expect(r.combat.projectiles).toHaveLength(0);
    for (const q of [z, by]) expect(1e5 - q.hp).toBeGreaterThan(demolisher.move.damage * 0.5);
    expect(r.events.find((e) => e.f === 'boom').r).toBeCloseTo(demolisher.move.radius * 1.3);
  });
  it('without a target it lies on the ground until the fuse is done', () => {
    const r = room('demolisher'), at = near(r, 220);
    place(r, 0, at.x, at.y);
    special(r);
    const pr = r.combat.projectiles[0];
    idle(r, 18);
    expect([pr.stuck, pr.on]).toEqual([true, null]);
    idle(r, 30);
    expect(r.combat.projectiles).toHaveLength(0);
  });
  const throwAt = (r, a, d) => { expect(act(r, 0, { t: 'special', a, d })).toEqual({ ok: true }); return r.combat.projectiles.find((q) => q.kind === 'sticky'); };
  const land = (r, pr) => { for (let i = 0; i < 30 && !pr.stuck; i++) idle(r, 1); return pr; };
  it('can be aimed: it lands where you want it, whatever you look at', () => {
    for (const [a, d, far] of [[0, 180, 180], [Math.PI / 2, 120, 120], [-2.5, 250, 250], [1, 5000, demolisher.move.range], [1, 0, demolisher.move.nearest]]) {
      const r = room('demolisher'), at = near(r, 220), p = P(r);
      r.solid.circleBlocked = () => false; // (no trees in the way)
      place(r, 0, at.x, at.y);
      p.aim = 3;
      const pr = land(r, throwAt(r, a, d));
      expect(Math.hypot(pr.x - p.x, pr.y - p.y)).toBeCloseTo(far, 0);
      expect(Math.cos(Math.atan2(pr.y - p.y, pr.x - p.x) - a)).toBeCloseTo(1, 3);
      expect(pr.on).toBe(null);
    }
  });
  it('an aimed bomb flies over the first zombie and gets hold of the one it comes down on', () => {
    const r = room('demolisher'), at = near(r, 220);
    place(r, 0, at.x, at.y);
    dummy(r, at.x + 60, at.y); dummy(r, at.x + 110, at.y + 4);
    const boss = dummy(r, at.x + 215, at.y + 20);
    expect(land(r, throwAt(r, 0, 200)).on).toBe(boss);
    const q = room('demolisher'); // straight ahead it sticks to the first
    place(q, 0, at.x, at.y);
    const first = dummy(q, at.x + 60, at.y); dummy(q, at.x + 200, at.y);
    special(q);
    expect(land(q, q.combat.projectiles[0]).on).toBe(first);
  });
  it('trees and houses stop it, and so do the walls of others where players fight each other', () => {
    const r = room('demolisher'), at = near(r, 220), p = P(r);
    place(r, 0, at.x, at.y);
    const solid = r.solid.circleBlocked;
    r.solid.circleBlocked = (x) => x > at.x + 100;
    expect(land(r, throwAt(r, 0, 250)).x - p.x).toBeLessThan(101);
    r.solid.circleBlocked = solid;
    const v = makeRoom('competitive', 2, {}, 42, [{ cls: 'demolisher' }, {}]), a = P(v), b = P(v, 1), home = core(v, v.teamOf(b));
    v.solid.circleBlocked = () => false;
    give(v, 1, { stone: 99, wood: 99 });
    const [tx, ty] = [-6, -5, 5, 6, 7].flatMap((dy) => [-4, -2, 0, 2, 4].map((dx) => [home.tx + dx, home.ty + dy])).find(([x, y]) => v.buildings.check(b, { type: 'stone_wall', tx: x, ty: y }).ok);
    const wall = { x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE }, { id } = act(v, 1, { t: 'build', type: 'stone_wall', tx, ty });
    place(v, 0, wall.x - 120, wall.y); place(v, 1, home.x, home.y + 60);
    expect(land(v, throwAt(v, 0, 200)).x).toBeLessThan(wall.x);
    v.buildings.remove(v.buildings.list.get(id), 'collapse');
    a.moveCd = 0; v.combat.projectiles.length = 0;
    expect(land(v, throwAt(v, 0, 200)).x - a.x).toBeCloseTo(200, 0);
  });
  it('the page is told how long an aimed bomb is in the air', () => {
    const r = room('demolisher'), at = near(r, 220);
    place(r, 0, at.x, at.y);
    let snap;
    r.emitTo = (id, ev, s) => { if (ev === 'match:snapshot') snap = s; };
    throwAt(r, 0, 246);
    idle(r, 4);
    expect(snap.pr[0].slice(5)).toEqual([0, 50]);
  });
  it('only a bomb is aimed: the other moves do not care', () => {
    for (const cls of ['medic', 'engineer', 'tank', 'soldier']) expect(act(room(cls), 0, { t: 'special', a: 1, d: 100 })).toEqual({ ok: true });
  });
  it('mines and grenades reach further', () => {
    const radius = (cls) => {
      const r = room(cls), c = core(r), tx = tile(c.x) + 5, ty = tile(c.y);
      r.buildings._create('landmine', 'coop', 'p0', tx, ty, 0, 1, 1, (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE);
      idle(r, BUILDINGS.landmine.mine.arm * T + 2);
      dummy(r, (tx + 0.5) * TILE_SIZE, (ty + 0.5) * TILE_SIZE);
      idle(r, 2);
      return r.events.find((e) => e.f === 'boom').r;
    };
    expect(radius('demolisher') / radius(null)).toBeCloseTo(1.3);
  });
});

describe('bots', () => {
  it('play a class from level 5 on', () => {
    const cls = (xp) => botMembers('ABCDEF', 8, 7, [{ xp }]).map((b) => b.cls);
    expect(cls(0).filter(Boolean)).toEqual([]);
    const high = cls(xpForLevel(20));
    expect(high.every((c) => CLASS_IDS.includes(c))).toBe(true);
    expect(new Set(high).size).toBeGreaterThan(1);
  });
  it('and use its move when it helps', () => {
    const r = makeRoom('coop', 2, {}, 42, [{}, { bot: true, cls: 'medic', xp: xpForLevel(6) }]);
    const bot = P(r, 1), beside = () => { for (let i = 0; i < 20; i++) { place(r, 0, bot.x + 40, bot.y); idle(r, 1); } };
    beside();
    expect(bot.moveCd).toBe(0); // nobody needs it
    P(r).health = 20;
    beside();
    expect(bot.moveCd).toBeGreaterThan(0);
    P(r).health = P(r).maxHealth;
    bot.moveCd = 0;
    beside();
    expect(bot.moveCd).toBe(0);
    for (let i = 0; i < 4; i++) dummy(r, bot.x + 60, bot.y + (i - 1.5) * 24); // a crowd: the circle burns it
    beside();
    expect(bot.moveCd).toBeGreaterThan(0);
  });
});

describe('over the wire', () => {
  let server;
  const secret = 'test secret', clients = [];
  beforeAll(async () => { server = await startServer({ progressSecret: secret, gameRules: { firstPrepSeconds: 9999 } }); });
  afterAll(async () => { await server.close(); });
  afterEach(async () => { for (const c of clients.splice(0)) { if (c.socket.connected) await c.call('lobby:leave'); c.close(); } });
  const player = async (name, level) => { const c = await TestClient.connect(server.url, name, { progress: new ProgressTokens(secret).sign(xpForLevel(level)) }); clients.push(c); return c; };

  it('you pick one from level 5, the lobby shows it and the match uses it', async () => {
    const a = await player('Ann', 5), b = await player('Ben', 4);
    expect(a.session.cls).toBe(null); // the server knows classes
    expect(await b.call('class:set', { id: 'tank' })).toEqual({ ok: false, error: 'level_too_low' });
    expect(await a.call('class:set', { id: 'ninja' })).toMatchObject({ ok: false, error: 'invalid_request' });
    const { room: lobby } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    await b.call('lobby:join', { code: lobby.code });
    expect(await a.call('class:set', { id: 'tank' })).toEqual({ ok: true, cls: 'tank' });
    await b.waitFor('room:state', (s) => s.members.some((m) => m.cls === 'tank'));
    await b.call('lobby:ready', { ready: true });
    expect((await a.call('lobby:start')).ok).toBe(true);
    const init = await b.waitFor('match:init');
    expect(init.players.map((p) => p.cls)).toEqual(['tank', undefined]);
    expect(await a.call('game:action', { t: 'special' })).toEqual({ ok: true });
    await a.waitFor('match:you', (y) => y.cls?.on > 0);
  });
  it('and can go back to none', async () => {
    const a = await player('Cat', 9);
    await a.call('class:set', { id: 'medic' });
    expect(await a.call('class:set', { id: 'none' })).toEqual({ ok: true, cls: null });
    const { room: lobby } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect(lobby.members[0].cls).toBe(undefined);
  });
  it('the lobby shows it in every mode but Bomb Defusal, and in Ranked', async () => {
    const a = await player('Dan', 9);
    await a.call('class:set', { id: 'soldier' });
    const { room: lobby } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    for (const mode of ['bomb', 'competitive', 'brawl', 'homes', 'coop']) {
      expect((await a.call('lobby:setMode', { mode })).ok).toBe(true);
      const s = await a.waitFor('room:state', (x) => x.mode === mode);
      expect(s.members[0].cls, mode).toBe(mode === 'bomb' ? undefined : 'soldier');
    }
    const room = server.rooms.rooms.get(lobby.code);
    room.ranked = true;
    expect(server.rooms.lobbyState(room).members[0].cls).toBe('soldier');
  });
});
