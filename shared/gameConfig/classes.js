import { perkMods } from './perks.js';
import { levelForXp } from './cosmetics.js';

/**
 * Classes: what you are good at. From level CLASS_LEVEL on you pick one before a match. Each has something that is
 * always on (`mods`, see playerMods) and a special move with a button of its own (`move`), which is ready again
 * `cooldown` seconds after it was used. There are none in Ranked, where everybody is the same, and in the training.
 */
export const CLASS_LEVEL = 5;

export const CLASSES = {
  medic: {
    name: 'Medic', icon: 'medkit', tint: '#3ecf6a', text: 'Revives friends twice as fast, and heals slowly all the time',
    mods: { revive: 2, regen: 2 },
    move: { name: 'Healing Circle', short: 'Heal', icon: 'heart', text: 'For 8\u00a0s it heals everyone in it and burns zombies', cooldown: 30, seconds: 8, radius: 130, heal: 0.06, burn: 20 }, // (each second: a share of the full health, damage)
  },
  engineer: {
    name: 'Engineer', icon: 'hammer', tint: '#ffb52e', text: 'Builds 25% cheaper, and repairs mend what is around, too',
    mods: { build: 0.75, mend: 0.4 },
    move: { name: 'Mini Turret', short: 'Turret', icon: 'mini_turret', text: 'Drops a little turret that shoots for 20\u00a0s', cooldown: 40, seconds: 20, damage: 12, interval: 0.3, range: 260, speed: 640, spread: 0.05, vsPlayers: 0.5 },
  },
  tank: {
    name: 'Tank', icon: 'shield', tint: '#4aa3ff', text: '30% more health, but a tiny bit slower',
    mods: { hp: 1.3, speed: 0.96 },
    move: { name: 'Shield', short: 'Shield', icon: 'shield', text: 'Hardly any damage for 5\u00a0s. Zombies go for you, and biting you hurts them', cooldown: 25, seconds: 5, armor: 0.25, taunt: 340, thorns: 25 },
  },
  soldier: {
    name: 'Soldier', icon: 'assault_rifle', tint: '#ff5d4d', text: '10% more damage, reloads 25% faster, carries 50% more ammo',
    mods: { dmg: 1.1, reload: 0.75, ammo: 1.5 },
    move: { name: 'Rage', short: 'Rage', icon: 'rage', text: 'Reloads at once and shoots twice as fast for 6\u00a0s', cooldown: 30, seconds: 6, interval: 0.5 },
  },
  demolisher: {
    name: 'Demolisher', icon: 'grenade', tint: '#b07cff', text: 'Mines, grenades and rockets blow up 30% bigger',
    mods: { blast: 1.3 },
    move: { name: 'Sticky Bomb', short: 'Bomb', icon: 'bomb', text: 'Throws a bomb that sticks to what it hits and blows up', cooldown: 20, damage: 220, radius: 120, kb: 90, range: 300, speed: 460, fuse: 1.3, vsPlayers: 0.4 },
  },
};
export const CLASS_IDS = Object.keys(CLASSES);
/** An Engineer's repair mends the buildings this close to the repaired one, too. */
export const MEND_RADIUS = 110;

const PLAIN = { hp: 1, speed: 1, dmg: 1, armor: 1, reload: 1, ammo: 1, blast: 1, revive: 1, build: 1, mend: 0, regen: 0 };
/** What a class leaves alone where everybody is to be equally strong (see isEven): a level 1 player has no class yet. */
const SAME = { hp: 1, speed: 1, dmg: 1, armor: 1, regen: 0 };
/** What a class changes about you (without one: nothing). */
export const classMods = (cls, even = false) => ({ ...PLAIN, ...CLASSES[cls]?.mods, ...(even && SAME) });

/** Everything that changes how a player plays: the wave abilities they picked ({id: count}) and their class. */
export function playerMods(perks = {}, cls = null, even = false) {
  const m = perkMods(perks), c = classMods(cls, even);
  return { ...m, ...c, hp: m.hp * c.hp, dmg: m.dmg * c.dmg, armor: m.armor * c.armor, reload: m.reload * c.reload, regen: m.regen + c.regen };
}

/** The class somebody with this much xp plays: what they picked, once their level allows one. */
export const classFor = (id, xp) => (CLASS_IDS.includes(id) && levelForXp(xp ?? 0) >= CLASS_LEVEL ? id : null);

/** A price for somebody who pays `k` times the usual: whole pieces, and at least one of everything it takes. */
export const costFor = (cost, k = 1) => (!cost || k === 1 ? cost : Object.fromEntries(Object.entries(cost).map(([r, n]) => [r, n > 0 ? Math.max(1, Math.round(n * k)) : 0])));
