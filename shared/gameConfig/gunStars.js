import { WEAPONS } from './weapons.js';

/**
 * STARS FOR GUNS. At a Crafting Station every gun can be made stronger with what you carry, up to three stars, and it
 * keeps them for the match (also when it goes to somebody else in a trade):
 *   1. it hits harder,
 *   2. more fits into its magazine, and it is reloaded faster,
 *   3. it hits harder still and learns a trick of its own.
 * The station has to be at least of the level of the star. There are none for grenades and melee weapons, and none in
 * Bomb Defusal, where money buys guns for a round.
 *
 * A star only changes values the gun has anyway (see WEAPONS): `gunAt` is the gun the way it is now, for the server and
 * for the game. It hits zombies and buildings harder, but not players (`vs`: how much of its damage they take).
 */
export const MAX_STARS = 3;
const HARDER = [1, 1.25, 1.25, 1.5]; // times its damage, by stars
const RELOAD = 0.8; // times its reload, from the second star on

/**
 * `price`: of each star. `magazine`: from the second star on. `trick`: what the third one changes, `says`: in words.
 * `fair`: how much weaker a hit on a player gets by that, as there are more of them.
 */
export const GUN_STARS = {
  pistol: { price: [{ stone: 20, iron: 6 }, { stone: 30, iron: 16 }, { iron: 30, gold: 5 }], magazine: 16, trick: { pierce: 1 }, says: 'Bullets fly through a zombie' },
  shotgun: { price: [{ stone: 20, iron: 14 }, { iron: 28, gold: 3 }, { iron: 44, gold: 8 }], magazine: 8, trick: { pellets: 10 }, fair: 7 / 10, says: '3 more pellets in every shell' },
  assault_rifle: { price: [{ iron: 20, gold: 2 }, { iron: 36, gold: 5 }, { iron: 54, gold: 11 }], magazine: 40, trick: { interval: 0.09 }, fair: 9 / 11, says: 'Shoots 20% faster' },
  sniper_rifle: { price: [{ iron: 22, gold: 3 }, { iron: 40, gold: 7 }, { iron: 58, gold: 13 }], magazine: 7, trick: { pierce: 2 }, says: 'Bullets fly through 2 zombies' },
  crossbow: { price: [{ wood: 30, iron: 14 }, { iron: 28, gold: 4 }, { iron: 44, gold: 9 }], magazine: 7, trick: { pierce: 6 }, says: 'Bolts fly through 6 zombies' },
  smg: { price: [{ stone: 20, iron: 14 }, { iron: 28, gold: 3 }, { iron: 44, gold: 8 }], magazine: 42, trick: { crit: 0.26 }, says: '20% more critical hits' },
  flamethrower: { price: [{ iron: 22, gold: 3 }, { iron: 38, gold: 6 }, { iron: 56, gold: 12 }], magazine: 80, trick: { range: 220 }, says: 'Flames reach 30% further' },
  rocket_launcher: { price: [{ iron: 28, gold: 5 }, { iron: 48, gold: 10 }, { iron: 72, gold: 16 }], magazine: 2, trick: { aoe: 156 }, says: 'Explosions 30% bigger' },
};

const made = Object.fromEntries(Object.entries(WEAPONS).map(([id, w]) => {
  const g = GUN_STARS[id];
  return [id, !g ? [w] : HARDER.map((x, n) => (n ? Object.freeze({
    ...w, damage: w.damage * x, vs: (n >= 3 ? g.fair ?? 1 : 1) / x, ...(n >= 2 ? { magazine: g.magazine, reload: w.reload * RELOAD } : null), ...(n >= 3 ? g.trick : null),
  }) : w))];
}));

/** A weapon the way it is with so many stars. */
export const gunAt = (id, stars = 0) => made[id]?.[stars] ?? WEAPONS[id];

/** What the next star of a gun costs, or null: it has them all, or there are none for it. */
export const starPrice = (id, stars = 0) => GUN_STARS[id]?.price[stars] ?? null;

/** What all of its stars have cost so far. */
export function starsPaid(id, stars = 0) {
  const all = {};
  for (const cost of GUN_STARS[id]?.price.slice(0, stars) ?? []) for (const [r, n] of Object.entries(cost)) all[r] = (all[r] ?? 0) + n;
  return all;
}

/** The damage of one shot, in words: every pellet of a shell counts. */
export const damageText = (w) => `${Math.round(w.damage)}${w.pellets > 1 ? `×${w.pellets}` : ''}`;

/** What the next star does, line by line. */
export function starSays(id, stars = 0) {
  const now = gunAt(id, stars), next = gunAt(id, stars + 1);
  if (stars >= MAX_STARS || !GUN_STARS[id]) return [];
  if (stars === 1) return [`Magazine ${now.magazine} → ${next.magazine}`, `Reloads ${Math.round((1 - RELOAD) * 100)}% faster`];
  const harder = `Damage ${Math.round(now.damage)} → ${Math.round(next.damage)}`;
  return stars === 2 ? [harder, GUN_STARS[id].says] : [harder];
}
