import { describe, it, expect } from 'vitest';
import { AMMO, FOUND_GUNS, STARTING_WEAPONS, WEAPONS, foundGun } from '@zd/shared';
import { makeRoom, P } from './gameplay.helpers.js';

/** Searches cupboards and wrecks until `n` guns have come out, and counts them. `has`: what the player owns before each search. */
function findGuns(room, n, { has = [], kinds = ['crate', 'wreck'], onFind = () => {} } = {}) {
  const p = P(room), all = [...room.resources.crates.values()], things = kinds.map((k) => all.find((c) => c.o.kind === k)), out = {};
  const real = p.giveWeapon.bind(p);
  let gun = null, found = 0;
  p.giveWeapon = (id, ...rest) => { gun = id; return real(id, ...rest); }; // (everything that lies in there goes through this)
  for (let i = 0; found < n; i++) {
    if (i > n * 200) throw new Error('no guns in there');
    p.weapons = new Map([...STARTING_WEAPONS, ...has].map((id) => [id, { mag: 0 }]));
    for (const a in p.reserve) p.reserve[a] = 0;
    p.health = p.maxHealth; gun = null;
    const { item } = room.resources.search(p, things[i % things.length]);
    expect(item).toBe(has.includes(gun) ? null : gun); // a new gun, or only ammo for the one you have
    if (!gun) continue;
    const { ammo } = WEAPONS[gun];
    expect(p.weapons.has(gun)).toBe(true);
    expect(p.reserve[ammo]).toBeGreaterThanOrEqual(AMMO[ammo].pack);
    out[gun] = (out[gun] ?? 0) + 1;
    onFind(++found);
  }
  delete p.giveWeapon;
  return out;
}

describe('guns that lie around', () => {
  it('SMG 50%, Shotgun 30%, Assault Rifle 15%, Rocket Launcher 3%, Flamethrower 2%: 100% together', () => {
    expect(FOUND_GUNS).toEqual({ smg: 50, shotgun: 30, assault_rifle: 15, rocket_launcher: 3, flamethrower: 2 });
    expect(Object.values(FOUND_GUNS).reduce((a, b) => a + b)).toBe(100);
    const got = {};
    for (let i = 0; i < 1000; i++) { const id = foundGun(FOUND_GUNS, (i + 0.5) / 1000); got[id] = (got[id] ?? 0) + 1; }
    for (const [id, share] of Object.entries(FOUND_GUNS)) expect(got[id], id).toBe(share * 10);
    expect(FOUND_GUNS[foundGun(FOUND_GUNS, 1 - 2 ** -53)]).toBeGreaterThan(0); // the very end, too
    expect(foundGun({ smg: 0, shotgun: 0, assault_rifle: 0, rocket_launcher: 1, flamethrower: 0 }, 0)).toBe('rocket_launcher'); // what is gone is gone
  });

  it('exactly so in a whole match, all over the map and through all of its waves', () => {
    const room = makeRoom('coop', 1), waves = [...room.waves.values()];
    const got = findGuns(room, 100, { onFind: (n) => { for (const w of waves) w.wave = 1 + Math.floor(n / 5); } });
    expect(got).toEqual(FOUND_GUNS); // these five, nothing else, and just as many of each
    expect(findGuns(room, 100)).toEqual(FOUND_GUNS); // and the next hundred, too
  });

  it('in houses alone, in wrecks alone, and in every mode with loot', () => {
    for (const kind of ['crate', 'wreck']) expect(findGuns(makeRoom('coop', 1), 100, { kinds: [kind] })).toEqual(FOUND_GUNS);
    for (const mode of ['homes', 'competitive', 'brawl']) expect(findGuns(makeRoom(mode, 2), 100)).toEqual(FOUND_GUNS);
  });

  it('the rare ones stay as rare for somebody who has the others: those give ammo', () => {
    expect(findGuns(makeRoom('coop', 1), 100, { has: ['smg', 'shotgun', 'assault_rifle'] })).toEqual(FOUND_GUNS);
  });

  it('the first gun of a match is as lucky as any other', () => {
    const first = {};
    for (let seed = 1; seed <= 60; seed++) for (const id in findGuns(makeRoom('coop', 1, {}, seed), 1)) first[id] = (first[id] ?? 0) + 1;
    expect(first.smg).toBeGreaterThan(20); expect(first.shotgun).toBeGreaterThan(8);
    expect((first.flamethrower ?? 0) + (first.rocket_launcher ?? 0)).toBeLessThan(9);
  });
});
