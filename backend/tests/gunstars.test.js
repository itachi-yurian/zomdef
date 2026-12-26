import { describe, it, expect } from 'vitest';
import { GUN_STARS, MAX_STARS, RULES, TICK_DT, WEAPONS, WEAPON_ORDER, damageText, goodsWorth, gunAt, slotsUsed, starPrice, starSays, starsPaid } from '@zd/shared';
import { actionSchema } from '@zd/shared/schemas';
import { makeRoom, P, act, core, give, idle, place, run, step, zombieOf } from './gameplay.helpers.js';
import { SurvivalBrain } from '../src/game/bots/SurvivalBrain.js';
import { LocalCombat } from '../../frontend/src/systems/LocalCombat.js';

const GUNS = Object.keys(GUN_STARS);
const fxOf = (room, f) => room.events.filter((e) => e.k === 'fx' && e.f === f);
/** What a gun does in the long run, magazines and all. */
const dps = (w) => (w.magazine * w.damage * w.pellets * (1 + (w.crit ?? 0))) / ((w.magazine - 1) * w.interval + Math.max(w.reload, w.interval));

/** A match with a Crafting Station of level `level` next to player 0, who has everything in plenty. */
function shop(level = 1, mode = 'coop', n = 1, opts = {}) {
  const room = makeRoom(mode, n, {}, 42, [], opts), c = core(room, P(room).team);
  give(room, 0, { wood: 900, stone: 900, iron: 900, gold: 300 });
  place(room, 0, c.x + 64, c.y + 40);
  const r = act(room, 0, { t: 'build', type: 'crafting_station', tx: c.tx + 4, ty: c.ty + 1 });
  expect(r.ok, r.error).toBe(true);
  const station = [...room.buildings.list.values()].find((b) => b.type === 'crafting_station');
  station.level = level;
  return Object.assign(room, { station });
}
/** Give a player a gun with so many stars, in their hands and loaded. */
function arm(room, i, id, stars) {
  const p = P(room, i);
  if (!p.weapons.has(id)) p.giveWeapon(id);
  p.weapons.get(id).stars = stars;
  p.weapons.get(id).mag = p.gunOf(id).magazine;
  p.reserve[WEAPONS[id].ammo] = 200;
  p.cur = id;
  idle(room, 6);
  return p;
}

describe('stars make a gun better', () => {
  it('every gun can have three; grenades and melee weapons can have none', () => {
    expect(GUNS.sort()).toEqual(WEAPON_ORDER.filter((id) => WEAPONS[id].type === 'ranged' && id !== 'grenade').sort());
    for (const id of GUNS) expect(GUN_STARS[id].price, id).toHaveLength(MAX_STARS);
    for (const id of ['bat', 'machete', 'grenade', 'claws']) { expect(starPrice(id, 0)).toBeNull(); expect(gunAt(id, 3)).toBe(WEAPONS[id]); }
    for (const id of GUNS) { expect(gunAt(id)).toBe(WEAPONS[id]); expect(gunAt(id, undefined)).toBe(WEAPONS[id]); expect(starPrice(id, MAX_STARS)).toBeNull(); }
  });

  for (const id of GUNS) {
    it(`${id}: every star is worth it, costs more than the one before, and does what it says`, () => {
      let was = WEAPONS[id];
      for (let n = 1; n <= MAX_STARS; n++) {
        const w = gunAt(id, n);
        expect(dps(w) / dps(was), `star ${n}`).toBeGreaterThan(1.05);
        for (const k of ['damage', 'magazine', 'pellets', 'range', 'speed']) expect(w[k], k).toBeGreaterThanOrEqual(was[k]);
        for (const k of ['interval', 'reload']) expect(w[k], k).toBeLessThanOrEqual(was[k]);
        if (n > 1) expect(goodsWorth(starPrice(id, n - 1)), `price of star ${n}`).toBeGreaterThan(goodsWorth(starPrice(id, n - 2)));
        expect(slotsUsed(starPrice(id, n - 1)), 'fits into the first bag').toBeLessThanOrEqual(12);
        const says = starSays(id, n - 1).join(' ');
        if (w.damage !== was.damage) expect(says).toContain(`${Math.round(was.damage)} → ${Math.round(w.damage)}`);
        if (w.magazine !== was.magazine) expect(says).toContain(`${was.magazine} → ${w.magazine}`);
        was = w;
      }
      expect(dps(was) / dps(WEAPONS[id])).toBeGreaterThan(1.6); // all three together
      expect(dps(was) / dps(WEAPONS[id])).toBeLessThan(2.6);
      const [[key, value]] = Object.entries(GUN_STARS[id].trick), base = WEAPONS[id][key];
      expect(value, 'its trick').not.toBe(base);
      expect(starSays(id, 2)).toContain(GUN_STARS[id].says);
      expect(starSays(id, MAX_STARS)).toEqual([]);
    });
  }

  it('the words for the tricks are true', () => {
    const T = (id) => GUN_STARS[id].trick, W = WEAPONS;
    expect(T('shotgun').pellets - W.shotgun.pellets).toBe(3);
    expect(W.assault_rifle.interval / T('assault_rifle').interval).toBeCloseTo(1.2, 1);
    expect(T('smg').crit - W.smg.crit).toBeCloseTo(0.2);
    expect(T('flamethrower').range / W.flamethrower.range).toBeCloseTo(1.3, 1);
    expect(T('rocket_launcher').aoe / W.rocket_launcher.aoe).toBeCloseTo(1.3);
    expect([T('pistol').pierce, T('sniper_rifle').pierce, T('crossbow').pierce]).toEqual([1, 2, 6]);
    expect(damageText(gunAt('shotgun', 3))).toBe('14×10');
  });
});

describe('at the Crafting Station', () => {
  it('a star costs exactly its price, and the gun comes back loaded', () => {
    const room = shop(1), p = P(room), pool = room.poolOf(p), before = { ...pool.res };
    p.weapons.get('pistol').mag = 2;
    p.reloadLeft = 1; p.reloadingWeapon = 'pistol';
    expect(act(room, 0, { t: 'star', w: 'pistol' })).toEqual({ ok: true, stars: 1 });
    for (const r of Object.keys(before)) expect(before[r] - pool.res[r], r).toBe(GUN_STARS.pistol.price[0][r] ?? 0);
    expect(p.weapons.get('pistol')).toMatchObject({ stars: 1, mag: WEAPONS.pistol.magazine });
    expect(p.reloadLeft).toBe(0);
    idle(room, 1);
    expect(fxOf(room, 'star')).toMatchObject([{ p: 'p0', w: 'pistol', n: 1 }]);
  });

  it('its level says how many stars it can give, and the best one close by counts', () => {
    const room = shop(1), p = P(room), star = () => act(room, 0, { t: 'star', w: 'pistol' });
    expect(star().ok).toBe(true);
    expect(star().error).toBe('station_too_low');
    room.station.level = 2;
    expect(star().stars).toBe(2);
    expect(p.weapons.get('pistol').mag).toBe(gunAt('pistol', 2).magazine);
    expect(star().error).toBe('station_too_low');
    const c = core(room), r = act(room, 0, { t: 'build', type: 'crafting_station', tx: c.tx + 4, ty: c.ty + 4 });
    expect(r.ok, r.error).toBe(true);
    room.buildings.list.get(r.id).level = 3;
    expect(star().stars).toBe(3);
    expect(star().error).toBe('all_stars');
  });

  it('says no without a station, the gun, the price, or two legs to stand on', () => {
    const room = shop(3), p = P(room), pool = room.poolOf(p), star = (w) => act(room, 0, { t: 'star', w }).error;
    expect(star('shotgun')).toBe('not_owned');
    expect(star('bat')).toBe('not_for_sale');
    p.giveWeapon('grenade');
    expect(star('grenade')).toBe('not_for_sale');
    const had = { ...pool.res };
    pool.res.iron = GUN_STARS.pistol.price[0].iron - 1;
    expect(star('pistol')).toBe('cannot_afford');
    pool.res.iron = had.iron;
    const x = p.x;
    p.x = room.station.x + RULES.craftRange + 60;
    expect(star('pistol')).toBe('need_crafting_station');
    p.x = x;
    p.state = 1;
    expect(star('pistol')).toBe('not_alive');
    p.state = 0;
    expect(pool.res).toEqual(had);
    expect(star('pistol')).toBeUndefined();
  });

  it('only takes a request that makes sense', () => {
    expect(actionSchema.safeParse({ t: 'star', w: 'pistol' }).success).toBe(true);
    for (const bad of [{ t: 'star' }, { t: 'star', w: 5 }, { t: 'star', w: 'pistol', n: 3 }, { t: 'star', w: '__proto__' }]) {
      const r = actionSchema.safeParse(bad);
      if (r.success) expect(act(shop(1), 0, r.data).ok).toBe(false);
    }
  });

  it('not in Bomb Defusal, where money buys guns for a round', () => {
    const room = makeRoom('bomb', 2);
    expect(room.initPayload('p0').stars).toBe(false);
    give(room, 0, { stone: 900, iron: 900, gold: 300 });
    expect(act(room, 0, { t: 'star', w: 'pistol' }).error).toBe('not_for_sale');
    for (const mode of ['coop', 'homes', 'competitive', 'brawl']) expect(makeRoom(mode, 2).initPayload('p0').stars, mode).toBe(true);
  });
});

describe('in a fight', () => {
  /** What one pull of the trigger does to a zombie that can take anything (or to a player, in Versus). */
  const shot = (id, stars, at = 'zombie') => {
    const pvp = at === 'player', room = makeRoom(pvp ? 'competitive' : 'coop', pvp ? 2 : 1), c = core(room, P(room).team);
    room.rng = () => 0.5; // straight ahead, never a critical hit
    place(room, 0, c.x + 150, c.y);
    const p = arm(room, 0, id, stars), q = pvp ? P(room, 1) : zombieOf(room, 'brute', c.x + 230, c.y);
    if (pvp) { place(room, 1, c.x + 230, c.y); q.invuln = 0; q.health = q.maxHealth = 1e6; q.queue.length = 0; } else q.hp = q.maxHp = 1e6;
    p.aim = 0;
    const was = pvp ? q.health : q.hp;
    step(room, 'p0', { aim: 0, fire: true });
    for (let t = 0; t < 12; t++) step(room, 'p0', { aim: 0 });
    return was - (pvp ? q.health : q.hp);
  };

  for (const id of GUNS) {
    it(`${id}: zombies take the extra damage, players don't`, () => {
      const zombie = [0, 1, 2, 3].map((n) => shot(id, n)), player = [0, 1, 2, 3].map((n) => shot(id, n, 'player'));
      expect(zombie[0]).toBeGreaterThan(0);
      expect(zombie[1] / zombie[0]).toBeCloseTo(1.25, 1);
      expect(zombie[2]).toBeCloseTo(zombie[1], 1);
      expect(zombie[3] / zombie[0]).toBeCloseTo(id === 'shotgun' ? (1.5 * 10) / 7 : 1.5, 1);
      expect(player[0]).toBeGreaterThan(0);
      for (const n of [1, 2]) expect(player[n], `${n} stars`).toBeCloseTo(player[0], 0);
      // the third one: the same for a shot, or for a second of them when it shoots faster
      expect(player[3] / (id === 'assault_rifle' ? gunAt(id, 3).interval / WEAPONS[id].interval : 1) / player[0]).toBeCloseTo(1, id === 'rocket_launcher' ? 0 : 1);
    });
  }

  it('a chain of explosions spares players, too', () => {
    const hurt = [0, 3].map((stars) => {
      const room = makeRoom('competitive', 2, {}, 42, [{ cls: 'demolisher', skills: {} }]), c = core(room, P(room).team), p = arm(room, 0, 'rocket_launcher', stars), w = p.weapon;
      p.mods = { ...p.mods, chain: 1 };
      place(room, 0, c.x + 60, c.y); place(room, 1, c.x + 400, c.y);
      const q = P(room, 1);
      q.invuln = 0; q.health = q.maxHealth = 1e6;
      const z = zombieOf(room, 'walker', c.x + 230, c.y, p.team);
      z.hp = 1;
      room.zhash.clear(); room.zhash.insert(z);
      room.combat.explode({ x: z.x, y: z.y, aoe: 60, damage: w.damage, vs: w.vs ?? 1, kind: 'rocket', ownerId: 'p0', team: p.team, hand: true });
      expect(z.dead).toBe(true);
      expect(room.combat.chained).toHaveLength(1);
      place(room, 1, z.x + 20, z.y);
      run(room, 6);
      return 1e6 - q.health;
    });
    expect(hurt[0]).toBeGreaterThan(0);
    expect(hurt[1]).toBeCloseTo(hurt[0], 5);
  });

  it('from the second star on more fits into the magazine, and it is reloaded faster', () => {
    const time = (stars) => {
      const room = makeRoom('coop', 1), p = arm(room, 0, 'assault_rifle', stars);
      p.weapons.get('assault_rifle').mag = 0;
      act(room, 0, { t: 'reload' });
      let t = 0;
      while (p.reloadLeft > 0 && t < 100) { idle(room, 1); t++; }
      return { secs: t * TICK_DT, mag: p.weapons.get('assault_rifle').mag };
    };
    expect(time(1).mag).toBe(30);
    expect(time(2).mag).toBe(40);
    expect(time(2).secs / time(1).secs).toBeCloseTo(0.8, 1);
  });

  it('what the third star teaches: a pistol bullet flies through a zombie, a shell has more pellets', () => {
    const hits = (id, stars, n) => {
      const room = makeRoom('coop', 1), c = core(room);
      place(room, 0, c.x + 150, c.y);
      arm(room, 0, id, stars);
      const zs = Array.from({ length: n }, (_, i) => zombieOf(room, 'brute', c.x + 220 + i * 45, c.y));
      room.rng = () => 0.5;
      step(room, 'p0', { aim: 0, fire: true });
      for (let t = 0; t < 14; t++) step(room, 'p0', { aim: 0 });
      return zs.filter((z) => z.hp < z.maxHp).length;
    };
    expect([hits('pistol', 2, 4), hits('pistol', 3, 4)]).toEqual([1, 2]);
    expect([hits('sniper_rifle', 0, 5), hits('sniper_rifle', 3, 5)]).toEqual([1, 3]);
    const room = makeRoom('coop', 1);
    arm(room, 0, 'shotgun', 3);
    step(room, 'p0', { aim: 0, fire: true });
    expect(room.combat.projectiles.filter((pr) => pr.ownerId === 'p0')).toHaveLength(10);
  });
});

describe('what everybody hears about it', () => {
  it('the stars of the gun in your hand are in your row, and nothing is sent about guns without', () => {
    const room = makeRoom('coop', 2), p = P(room);
    expect(p.toNet()).toHaveLength(7);
    expect('stars' in JSON.parse(JSON.stringify(p.toYou(room.poolOf(p), 12)))).toBe(false);
    arm(room, 0, 'smg', 2);
    expect(p.toNet()).toHaveLength(8);
    expect(p.toNet()[7]).toBe(2);
    expect(p.toYou(room.poolOf(p), 12).stars).toEqual({ smg: 2 });
    expect(room.initPayload('p0').youState.stars).toEqual({ smg: 2 }); // (back after a lost connection)
    p.cur = 'pistol';
    expect(p.toNet()).toHaveLength(7);
  });

  for (const [id, stars] of [['assault_rifle', 3], ['shotgun', 2], ['pistol', 3], ['flamethrower', 3]]) {
    it(`${id} with ${stars} stars: your own screen fires on exactly the server's ticks`, () => {
      const room = makeRoom('coop', 1), p = arm(room, 0, id, stars), server = [], client = [], mag = p.weapons.get(id).mag;
      const g = {
        time: 1, me: 'p0', you: { st: 0, cur: id, mags: { [id]: mag }, stars: { [id]: stars }, reserve: { ...p.reserve }, veh: {} }, zombies: new Map(), drawPlayers: [], cw: { shotBlocked: () => false },
        audio: { play: () => {} }, _hostile: () => false, localShot: () => {}, localSwing: () => {}, tracerHit: () => {}, noAmmo: () => {},
      };
      const lc = new LocalCombat(g);
      lc.sync(g.you);
      for (let t = 0; t < 80 && server.length < mag; t++) {
        const before = room.events.length, n = lc.shots.length;
        step(room, 'p0', { aim: 0, fire: true });
        for (const e of room.events.slice(before)) if (e.k === 'fx' && e.f === 'shot' && e.p === 'p0') server.push(t);
        lc.step(true, 0, 0, 0);
        for (let k = lc.shots.length - n; k > 0; k--) client.push(t);
        for (let i = 0; i < 5; i++) { g.time += TICK_DT / 5; lc.update(TICK_DT / 5); }
      }
      expect(server.length).toBeGreaterThan(4);
      expect(client).toEqual(server);
      expect(lc.tracers.every((t) => t.stars === stars && t.speed === WEAPONS[id].speed)).toBe(true);
    });
  }
});

describe('stars and other people', () => {
  /** Two players next to each other who have agreed to trade. */
  const deal = () => {
    const sent = [], room = makeRoom('coop', 2, {}, 7, [], { emitTo: (id, ev, d) => { if (ev === 'match:trade') sent.push([id, d]); } }), c = core(room);
    place(room, 0, c.x + 150, c.y); place(room, 1, c.x + 200, c.y);
    idle(room, 5);
    room.trade('p0', { t: 'ask', p: 'p1' });
    expect(room.trade('p1', { t: 'answer', p: 'p0', yes: true }).ok).toBe(true);
    const last = (i) => sent.filter((s) => s[0] === `p${i}`).at(-1)?.[1];
    return Object.assign(room, { last });
  };

  it('a gun keeps them in a trade, and the other one sees them before', () => {
    const room = deal();
    arm(room, 0, 'smg', 2);
    idle(room, 12);
    expect(room.last(1).stars).toEqual({ smg: 2 });
    expect(room.trade('p0', { t: 'set', side: 'give', good: 'w_smg', n: 1 }).ok).toBe(true);
    P(room).weapons.get('smg').mag = 11;
    for (const i of [0, 1]) expect(room.trade(`p${i}`, { t: 'ok', rev: room.last(i).rev, on: true }).ok, `p${i}`).toBe(true);
    expect(P(room).weapons.has('smg')).toBe(false);
    expect(P(room, 1).weapons.get('smg')).toMatchObject({ stars: 2, mag: 11 });
    expect(P(room, 1).gunOf('smg')).toBe(gunAt('smg', 2));
  });

  it('they are worth what they have cost', () => {
    expect(goodsWorth({ w_smg: 1 }, { smg: 2 })).toBeCloseTo(goodsWorth({ w_smg: 1 }) + goodsWorth(starsPaid('smg', 2)));
    expect(goodsWorth({ w_smg: 0 }, {})).toBe(0);
    expect(starsPaid('smg', 0)).toEqual({});
    expect(starsPaid('smg', 3)).toEqual({ stone: 20, iron: 86, gold: 11 });
  });

  it('computer players get stars for their best gun when they can afford them', () => {
    const room = shop(2), p = P(room), brain = Object.create(SurvivalBrain.prototype);
    Object.assign(brain, { p, room });
    Object.defineProperty(brain, 'pool', { get: () => room.poolOf(p) });
    p.giveWeapon('assault_rifle');
    expect(brain._star(3, room.station)).toBeNull(); // too early
    expect(brain._star(4, room.station)).toBe('assault_rifle');
    p.weapons.get('assault_rifle').stars = 2;
    expect(brain._star(12, room.station)).toBeNull(); // the station is not good enough
    room.station.level = 3;
    expect(brain._star(12, room.station)).toBe('assault_rifle');
    room.poolOf(p).res.gold = 0;
    expect(brain._star(12, room.station)).toBeNull();
    p.weapons.get('assault_rifle').stars = 3;
    expect(brain._star(20, room.station)).toBeNull();
  });
});

describe('keeping them', () => {
  it('finding the same gun again and dying change nothing about its stars', () => {
    const room = makeRoom('coop', 2), p = arm(room, 0, 'smg', 2);
    expect(p.giveWeapon('smg')).toBe(false);
    expect(p.starsOf('smg')).toBe(2);
    p.health = 1; p.invuln = 0;
    room.combat.damagePlayer(p, 500, null);
    expect(p.state).not.toBe(0);
    p.state = 0; p.health = p.maxHealth;
    expect(p.gunOf('smg')).toBe(gunAt('smg', 2));
  });

  it("a Soldier's special move fills the bigger magazine", () => {
    const room = makeRoom('coop', 1, {}, 42, [{ cls: 'soldier', skills: {} }]), p = arm(room, 0, 'smg', 2);
    p.weapons.get('smg').mag = 3;
    expect(act(room, 0, { t: 'special' }).ok).toBe(true);
    expect(p.weapons.get('smg').mag).toBe(gunAt('smg', 2).magazine);
  });
});
