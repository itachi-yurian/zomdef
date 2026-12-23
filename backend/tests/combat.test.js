import { describe, it, expect } from 'vitest';
import { WEAPONS, ZOMBIES, DASH, COMBO, comboXp, CRIT_MULT, TICK_DT, PLAYER, stepPlayer, tickDash, turretStats } from '@zd/shared';
import { makeRoom, P, step, run, idle, place, core, zombieOf, act } from './gameplay.helpers.js';
import { LocalCombat } from '../../frontend/src/systems/LocalCombat.js';

const spot = (room, dx = 220) => { const c = core(room); return { x: c.x + dx, y: c.y }; }; // open ground east of the core
const fxOf = (room, f) => room.events.filter((e) => e.k === 'fx' && e.f === f);
const WEST = Math.PI; // an attacker standing west of the zombie: hits push it east

/** The same room twice (same seed): one zombie gets shoved, its twin is the control. */
function twins(type) {
  const mk = () => { const room = makeRoom('coop', 1); const c = spot(room); return { room, z: zombieOf(room, type, c.x, c.y) }; };
  return [mk(), mk()];
}

describe('knockback and stagger', () => {
  it('a hit shoves a zombie away from the attacker; heavy zombies barely move', () => {
    const push = (type, kb) => {
      const [a, b] = twins(type);
      a.room.combat.damageZombie(a.z, 1, 'p0', WEST, { kb, hand: true });
      b.room.combat.damageZombie(b.z, 1, 'p0', WEST, { kb: 0, hand: true });
      idle(a.room, 12); idle(b.room, 12);
      return { dx: a.z.x - b.z.x, dy: Math.abs(a.z.y - b.z.y), z: a.z };
    };
    const walker = push('walker', 30), brute = push('brute', 30), boss = push('boss', 30);
    expect(walker.dx).toBeGreaterThan(24); // ~30 units east (it walks less while staggered, too)
    expect(walker.dy).toBeLessThan(3);
    expect(brute.dx).toBeGreaterThan(4);
    expect(brute.dx).toBeLessThan(walker.dx * 0.6);
    expect(boss.dx).toBeLessThan(6);
  });

  it('a big shove staggers (slower, no bite for a moment); bosses never stagger', () => {
    const room = makeRoom('coop', 1);
    const c = spot(room);
    const w = zombieOf(room, 'walker', c.x, c.y), boss = zombieOf(room, 'boss', c.x, c.y + 120);
    w.cd = 0;
    room.combat.damageZombie(w, 1, 'p0', WEST, { kb: WEAPONS.sniper_rifle.kb });
    room.combat.damageZombie(boss, 1, 'p0', WEST, { kb: 500 });
    expect(w.stagger).toBeGreaterThan(0.2);
    expect(w.cd).toBeGreaterThan(0.15);
    expect(boss.stagger ?? 0).toBe(0);
    room.combat.damageZombie(w, 1, 'p0', WEST, { kb: 3 }); // a light tap only nudges
    expect(w.stagger).toBeLessThanOrEqual(0.35);
    idle(room, 10);
    expect(w.stagger).toBeLessThanOrEqual(0);
    expect(Math.hypot(w.kx, w.ky)).toBe(0); // the shove has run out
  });

  it('explosions push everything outward', () => {
    const room = makeRoom('coop', 1);
    const c = spot(room);
    const zs = [[40, 0], [-40, 0], [0, 40]].map(([dx, dy]) => zombieOf(room, 'walker', c.x + dx, c.y + dy));
    room.combat.spawn({ kind: 'grenade', x: c.x, y: c.y, angle: 0, speed: 100, range: 1, damage: 1, ownerId: 'p0', team: 'coop', aoe: 90, kb: WEAPONS.grenade.kb, hand: true }); // goes off at once
    const before = zs.map((z) => [z.x, z.y]);
    idle(room, 6);
    expect(zs[0].x).toBeGreaterThan(before[0][0] + 10);
    expect(zs[1].x).toBeLessThan(before[1][0] - 10);
    expect(zs[2].y).toBeGreaterThan(before[2][1] + 10);
  });
});

describe('crits', () => {
  const shoot = (roll) => {
    const room = makeRoom('coop', 1);
    const c = spot(room);
    place(room, 0, c.x - 90, c.y);
    const z = zombieOf(room, 'brute', c.x, c.y); // tough: survives a crit
    room.rng = () => roll;
    run(room, 6, 'p0', { aim: 0, fire: true });
    return { room, hit: fxOf(room, 'hit').find((e) => e.z === z.id), p: P(room) };
  };

  it('a lucky roll doubles the hit and marks it; otherwise a normal hit', () => {
    const lucky = shoot(0), plain = shoot(0.999);
    expect(lucky.hit).toMatchObject({ c: 1, s: 'p0', d: Math.round(WEAPONS.pistol.damage * lucky.p.dmgMult * CRIT_MULT) });
    expect(plain.hit.c).toBeUndefined();
    expect(plain.hit.d).toBe(Math.round(WEAPONS.pistol.damage * plain.p.dmgMult));
    expect(typeof plain.hit.a).toBe('number'); // which way it was pushed: the client flinches it that way
  });

  it('a shielder\'s shield soaks a crit like any other hit', () => {
    const room = makeRoom('coop', 1);
    const c = spot(room);
    const z = zombieOf(room, 'shielder', c.x, c.y);
    z.aim = WEST; // facing the attacker
    room.combat.damageZombie(z, 20 * CRIT_MULT, 'p0', WEST, { crit: true, kb: 20, hand: true });
    idle(room, 1);
    const hit = fxOf(room, 'hit').find((e) => e.z === z.id);
    expect(hit.b).toBe(1);
    expect(hit.c).toBeUndefined();
    expect(hit.d).toBe(Math.round(20 * ZOMBIES.shielder.shield.mult));
  });
});

describe('kill combos', () => {
  const kill = (room, hand = true) => {
    const c = spot(room);
    const z = zombieOf(room, 'walker', c.x, c.y);
    room.combat.damageZombie(z, 9999, 'p0', WEST, { hand });
    return z;
  };

  it('quick kills with your own weapon chain into a combo worth bonus xp', () => {
    const mine = makeRoom('coop', 1), turret = makeRoom('coop', 1);
    for (let i = 0; i < 6; i++) { kill(mine, true); kill(turret, false); }
    idle(mine, 1); idle(turret, 1);
    const p = P(mine);
    expect(p.combo).toBe(6);
    expect(p.bestCombo).toBe(6);
    const dies = fxOf(mine, 'zdie');
    expect(dies.map((e) => e.n)).toEqual([undefined, 2, 3, 4, 5, 6]);
    expect(dies.every((e) => e.s === 'p0' && typeof e.a === 'number')).toBe(true);
    let bonus = 0;
    for (let n = 1; n <= 6; n++) bonus += comboXp(n);
    expect(bonus).toBeGreaterThan(0);
    expect(p.xpEarned - P(turret).xpEarned).toBe(bonus);
    // turret / trap kills: still yours (gold, xp, kills) but no combo and no "your kill" feedback
    expect(P(turret).combo).toBe(0);
    expect(P(turret).kills).toBe(6);
    expect(fxOf(turret, 'zdie').every((e) => e.s === undefined)).toBe(true);
  });

  it('the combo ends after a pause', () => {
    const room = makeRoom('coop', 1);
    kill(room); kill(room);
    expect(P(room).combo).toBe(2);
    idle(room, Math.ceil(COMBO.window / TICK_DT) + 2);
    kill(room);
    expect(P(room).combo).toBe(1);
    expect(P(room).bestCombo).toBe(2);
  });
});

describe('dash', () => {
  it('bursts forward with a moment of invulnerability, then needs to recharge', () => {
    const room = makeRoom('coop', 1);
    const p = P(room), c = spot(room);
    place(room, 0, c.x, c.y);
    p.invuln = 0;
    step(room, 'p0', { mx: 1, dash: true });
    expect(p.invuln).toBeGreaterThan(0);
    expect(p.toNet()[5] & 2048).toBe(2048); // others see the dash
    const hp = p.health;
    room.combat.damagePlayer(p, 30, null);
    expect(p.health).toBe(hp); // dodged
    run(room, DASH.ticks - 1, 'p0', { mx: 1 });
    expect(p.x - c.x).toBeCloseTo(DASH.speed * TICK_DT * DASH.ticks, 3);
    expect(p.toNet()[5] & 2048).toBe(0);
    expect(fxOf(room, 'dash')).toHaveLength(1);
    // still recharging: a second dash is just a step
    let x = p.x;
    step(room, 'p0', { mx: 1, dash: true });
    expect(p.x - x).toBeCloseTo(PLAYER.speed * TICK_DT, 3);
    run(room, DASH.cooldownTicks, 'p0', {}); // stand and wait it out
    x = p.x;
    step(room, 'p0', { mx: -1, dash: true });
    expect(x - p.x).toBeCloseTo(DASH.speed * TICK_DT, 3);
  });

  it('standing still dashes where you aim; nobody dashes while downed', () => {
    const room = makeRoom('coop', 1);
    const p = P(room), c = spot(room);
    place(room, 0, c.x, c.y);
    step(room, 'p0', { aim: Math.PI / 2, dash: true });
    expect(p.y - c.y).toBeCloseTo(DASH.speed * TICK_DT, 3);
    expect(Math.abs(p.x - c.x)).toBeLessThan(1e-6);
    const q = makeRoom('coop', 1), d = P(q), s = spot(q);
    place(q, 0, s.x, s.y);
    d.state = 1; // downed
    step(q, 'p0', { mx: 1, dash: true });
    expect(d.x).toBe(s.x);
    expect(fxOf(q, 'dash')).toHaveLength(0);
  });

  it('the server moves exactly like the shared step the client predicts with', () => {
    const room = makeRoom('coop', 1);
    const p = P(room), c = spot(room, 160);
    place(room, 0, c.x, c.y);
    const ghost = { x: c.x, y: c.y, dashT: 0, dashCd: 0, dashX: 1, dashY: 0 };
    for (let i = 0; i < 80; i++) {
      const cmd = { mx: Math.cos(i * 0.21), my: Math.sin(i * 0.13), aim: i * 0.1, dash: i % 9 === 0 };
      step(room, 'p0', cmd);
      tickDash(ghost);
      stepPlayer(room.move, ghost, cmd, TICK_DT);
      expect(p.x).toBeCloseTo(ghost.x, 6);
      expect(p.y).toBeCloseTo(ghost.y, 6);
    }
  });
});

describe('snapshots', () => {
  it('mark your own hand-fired bullets (your client draws its own copy); turret shots are never marked', () => {
    const room = makeRoom('coop', 2);
    const snaps = new Map();
    room.emitTo = (id, ev, s) => { if (ev === 'match:snapshot') snaps.set(id, s); };
    const c = spot(room);
    place(room, 0, c.x, c.y); place(room, 1, c.x, c.y + 40);
    room.combat.spawn({ kind: 'bullet', x: c.x, y: c.y - 60, angle: 0, speed: 100, range: 300, damage: 1, ownerId: 'p0', team: 'coop' }); // a turret's (built by p0)
    step(room, 'p0', { aim: 0, fire: true });
    const rows = (id) => snaps.get(id).pr;
    const own = rows('p0').filter((r) => r[5] === 1);
    expect(own).toHaveLength(WEAPONS.pistol.pellets);
    expect(rows('p0')).toHaveLength(own.length + 1);
    expect(rows('p1').some((r) => r.length > 5)).toBe(false);
  });
});

// The client's instant shots (frontend LocalCombat) must fire on the same ticks as the server, or
// what you see would drift from what happens. Pure logic: it runs here against a fake game.

function fakeGame(you) {
  const g = {
    time: 0, you, sounds: [], shots: 0, swings: 0, zombies: new Map(), drawPlayers: [], tracerHits: 0,
    audio: { play: (n) => g.sounds.push(n) }, cw: { shotBlocked: () => false }, _hostile: () => false,
    localShot: () => { g.shots++; }, localSwing: () => { g.swings++; }, tracerHit: () => { g.tracerHits++; },
  };
  return g;
}

describe('every weapon is exactly as fast as it says', () => {
  /** Attacks in the first `ticks` ticks with the trigger held (it never has to reload). */
  const attacks = (id, ticks, perks = {}, rage = false) => {
    const room = makeRoom('coop', 1, {}, 42, rage ? [{ cls: 'soldier' }] : []), p = P(room);
    p.giveWeapon(id);
    for (const [k, n] of Object.entries(perks)) for (let i = 0; i < n; i++) p.addPerk(k);
    act(room, 0, { t: 'weapon', w: id });
    idle(room, 6);
    const per = [];
    for (let t = 0; t < ticks; t++) {
      if (p.weapons.get(id)) p.weapons.get(id).mag = 9;
      if (rage) p.moveLeft = 9;
      const before = room.events.length;
      step(room, 'p0', { aim: 0, fire: true });
      per.push(room.events.slice(before).filter((e) => e.k === 'fx' && (e.f === 'shot' || e.f === 'swing') && e.p === 'p0').length);
    }
    return { n: per.reduce((a, x) => a + x, 0), per, pace: p.pace };
  };

  for (const [id, w] of Object.entries(WEAPONS)) {
    if (w.zombie) continue;
    it(`${id}: one every ${w.interval} s`, () => {
      const secs = 20, { n } = attacks(id, secs / TICK_DT);
      expect(Math.abs(n - secs / w.interval)).toBeLessThanOrEqual(1.001);
    });
  }

  it('Trigger Happy counts from the first pick on, and the fastest guns can fire twice in a tick', () => {
    const base = attacks('smg', 400).n;
    for (const n of [1, 2, 3]) expect(attacks('smg', 400, { rapid: n }).n / base).toBeCloseTo(1 / 0.85 ** n, 1);
    const wild = attacks('flamethrower', 400, { rapid: 3 }, true);
    expect(wild.pace).toBeLessThan(0.4);
    expect(wild.n).toBeCloseTo(20 / (WEAPONS.flamethrower.interval * wild.pace), -1);
    expect(Math.max(...wild.per)).toBeGreaterThan(1);
  });

  it('nobody gets shots for the time they waited', () => {
    const room = makeRoom('coop', 1), p = P(room);
    idle(room, 100);
    run(room, 1, 'p0', { fire: true });
    expect(p.weapons.get('pistol').mag).toBe(WEAPONS.pistol.magazine - 1);
    run(room, 6, 'p0', { fire: true });
    expect(p.weapons.get('pistol').mag).toBe(WEAPONS.pistol.magazine - 1);
    run(room, 1, 'p0', { fire: true });
    expect(p.weapons.get('pistol').mag).toBe(WEAPONS.pistol.magazine - 2);
  });

  for (const [type, level] of [['machine_gun_turret', 2], ['flame_turret', 3], ['basic_turret', 3]]) {
    it(`${type}, level ${level}: so is a turret`, () => {
      const room = makeRoom('coop', 1), c = spot(room), t = turretStats(type, level);
      const b = { id: 9, type, level, x: c.x, y: c.y, cool: 0, team: 'coop', ownerId: 'p0' };
      const z = zombieOf(room, 'walker', c.x + 60, c.y);
      z.hp = 1e9;
      let n = 0;
      room.combat.spawn = () => { n++; };
      room.zhash.clear(); room.zhash.insert(z);
      for (let i = 0; i < 400; i++) room.buildings._turret(b, {}, TICK_DT);
      expect(Math.abs(n - 20 / t.interval)).toBeLessThanOrEqual(1.001);
    });
  }
});

describe('instant local shots', () => {
  /** What the client does: a step, then the frames until the next one. Returns the attacks it made. */
  const clientStep = (g, lc, fire = true) => {
    const n = lc.shots.length + lc.swings.length;
    lc.step(fire, 0, 0, 0);
    const made = lc.shots.length + lc.swings.length - n;
    for (let i = 0; i < 5; i++) { g.time += TICK_DT / 5; lc.update(TICK_DT / 5); }
    return made;
  };

  for (const id of ['pistol', 'smg', 'assault_rifle', 'flamethrower', 'shotgun', 'bat', 'axe']) {
    it(`${id}: the client fires on exactly the server's ticks while the trigger is held`, () => {
      const room = makeRoom('coop', 1), p = P(room);
      if (!p.weapons.has(id)) p.giveWeapon(id);
      p.reserve[WEAPONS[id].ammo] = 99;
      act(room, 0, { t: 'weapon', w: id });
      idle(room, 6); // the switch delay
      const server = [], client = [];
      const mag = p.weapons.get(id).mag;
      const g = fakeGame({ st: 0, cur: id, mags: { [id]: mag }, reserve: { ...p.reserve }, perks: { have: {} }, veh: {} });
      const lc = new LocalCombat(g);
      lc.sync(g.you);
      for (let t = 0; t < 60 && !(WEAPONS[id].magazine && server.length >= mag); t++) { // (at most) one magazine
        const before = room.events.length;
        step(room, 'p0', { aim: 0, fire: true });
        for (const e of room.events.slice(before)) if (e.k === 'fx' && (e.f === 'shot' || e.f === 'swing') && e.p === 'p0') server.push(t);
        for (let n = clientStep(g, lc); n > 0; n--) client.push(t);
      }
      expect(server.length).toBeGreaterThan(2);
      expect(client).toEqual(server);
      expect(g.shots + g.swings).toBe(client.length); // all of them were to be seen
    });
  }

  it('you see and hear a fast gun in an even rhythm, the first shot at once', () => {
    const you = { st: 0, cur: 'smg', mags: { smg: 32 }, reserve: { pistol: 50 }, perks: { have: {} }, veh: {} };
    const g = fakeGame(you), lc = new LocalCombat(g), at = [];
    g.localShot = () => at.push(g.time);
    lc.sync(you);
    lc.step(true, 0, 0, 0);
    expect(at).toEqual([0]);
    for (let f = 1; f < 200; f++) { g.time = f / 200; lc.update(1 / 200); if (f % 10 === 0) lc.step(true, 0, 0, 0); }
    expect(at.length).toBe(13);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeCloseTo(WEAPONS.smg.interval, 1.9);
  });

  it('through a reload (server updates arriving 2 ticks late): never fires while reloading, then picks up again', () => {
    const room = makeRoom('coop', 1), p = P(room), id = 'smg';
    p.giveWeapon(id);
    p.reserve.pistol = 99;
    act(room, 0, { t: 'weapon', w: id });
    idle(room, 6);
    const youOf = () => ({ st: 0, cur: p.cur, mags: { [id]: p.weapons.get(id).mag }, reserve: { ...p.reserve }, rd: p.reloadLeft, perks: { have: {} }, veh: {} });
    const g = fakeGame(youOf()), lc = new LocalCombat(g);
    lc.sync(g.you);
    const inbox = [], server = [], client = [];
    for (let t = 0; t < 140; t++) {
      const before = room.events.length;
      step(room, 'p0', { aim: 0, fire: true });
      if (room.events.slice(before).some((e) => e.k === 'fx' && e.f === 'shot')) server.push(t);
      inbox.push({ at: t + 2, you: youOf() });
      while (inbox.length && inbox[0].at <= t) { g.you = inbox.shift().you; lc.sync(g.you); }
      if (clientStep(g, lc)) client.push(t);
    }
    const firstMag = server.slice(0, WEAPONS.smg.magazine);
    expect(client.slice(0, firstMag.length)).toEqual(firstMag);
    const gap = [firstMag.at(-1), server[firstMag.length]]; // the server's reload
    expect(client.filter((t) => t > gap[0] && t < gap[1])).toEqual([]);
    const after = client.filter((t) => t >= gap[1]);
    expect(after.length).toBeGreaterThan(5);
    expect(after[0] - gap[1]).toBeLessThanOrEqual(3); // back within the server-update delay
    expect(g.sounds).toContain('reload');
    expect(g.sounds).toContain('reloaded');
  });

  it('keeps its own ammo count while firing, follows the server when it reloads or disagrees', () => {
    const you = { st: 0, cur: 'pistol', mags: { pistol: 12 }, reserve: { pistol: 50 }, perks: { have: {} }, veh: {} };
    const g = fakeGame(you), lc = new LocalCombat(g);
    lc.sync(you);
    while (g.shots < 3) clientStep(g, lc); // one burst
    expect(lc.mag.get('pistol')).toBe(9);
    lc.sync({ ...you, mags: { pistol: 11 } }); // the server is a shot or two behind us
    expect(lc.mag.get('pistol')).toBe(9);
    lc.sync({ ...you, mags: { pistol: 8 } }); // it fired one we did not
    expect(lc.mag.get('pistol')).toBe(8);
    lc.sync({ ...you, mags: { pistol: 12 } }); // reloaded
    expect(lc.mag.get('pistol')).toBe(12);
    expect(g.sounds).toContain('reloaded');
    lc.sync({ ...you, mags: { pistol: 0 }, rd: 1 }); // reloading: no shots until it is done
    g.time += 1; lc.cd = 0;
    const n = g.shots;
    lc.step(true, 0, 0, 0);
    expect(g.shots).toBe(n);
    expect(g.sounds).toContain('reload');
  });

  it('matches the server\'s shots to the ones already shown; an unexpected one is shown late', () => {
    const you = { st: 0, cur: 'pistol', mags: { pistol: 12 }, reserve: { pistol: 50 }, perks: { have: {} }, veh: {} };
    const g = fakeGame(you), lc = new LocalCombat(g);
    lc.sync(you);
    lc.step(true, 0, 0, 0);
    expect(lc.serverAttack(false)).toBe(true); // already on screen
    expect(lc.serverAttack(false)).toBe(false); // not predicted: the caller shows it now
    expect(lc.tracers).toHaveLength(1);
    g.time += 2; lc.update(2); // flew its full range and faded
    lc.update(0.1);
    expect(lc.tracers).toHaveLength(0);
  });

  it('stops a bullet on the first zombie in its path, and walls stop it too', () => {
    const you = { st: 0, cur: 'pistol', mags: { pistol: 12 }, reserve: { pistol: 50 }, perks: { have: {} }, veh: {} };
    const g = fakeGame(you), lc = new LocalCombat(g);
    lc.sync(you);
    g.zombies.set(1, { id: 1, x: 120, y: 0, row: [1, 0], dead: false });
    g.zombies.set(2, { id: 2, x: 160, y: 0, row: [2, 0], dead: false });
    lc.launch('pistol', 0, 0, 0, false);
    lc.update(0.5);
    expect(g.tracerHits).toBe(1);
    expect(lc.tracers[0].dead).toBe(true);
    expect(lc.tracers[0].x).toBeLessThan(120);
    g.cw.shotBlocked = (x) => x > 60;
    g.zombies.clear();
    lc.launch('pistol', 0, 0, 0, false);
    lc.update(0.5);
    expect(g.tracerHits).toBe(2);
    expect(lc.tracers.at(-1).x).toBeLessThan(70);
  });
});
