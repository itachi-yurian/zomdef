import { levelForXp, unlocksAt, shopAt } from './cosmetics.js';
import { CLASS_LEVEL } from './classes.js';
import { RULES, levelBonuses } from './rules.js';
import { mapAt } from './themes.js';

/**
 * LEVELS: what reaching one is worth. Every level gives coins (once) and, up to LEVELS_WITH_LOOKS, something of its
 * own: looks and emotes that are simply yours, a pet you can buy from then on, the classes, or a new map. In a match a level adds
 * health and damage, but only up to level 30 (rules.js: levelBonuses). The server gives all of it; the levels page and
 * the messages only show it.
 */
export const LEVELS_WITH_LOOKS = 100;
const EACH = 10, MOST = 300;

/** Coins for reaching `level`: ten times the level, at most 300. */
export const levelCoins = (level) => (level > 1 ? Math.min(MOST, EACH * level) : 0);

/** Coins for all levels above `from`, up to and including `to`. */
export function levelCoinsBetween(from, to) {
  let n = 0;
  for (let l = Math.max(1, from) + 1; l <= to; l++) n += levelCoins(l);
  return n;
}

/** Everything `level` gives: {level, coins, looks: [{kind, id, name}], shop: [{kind, id, name, price}], classes, map (one of THEMES, or null)}. */
export const levelReward = (level) => ({ level, coins: levelCoins(level), looks: unlocksAt(level), shop: shopAt(level), classes: level === CLASS_LEVEL, map: mapAt(level) });

/**
 * Coins somebody with `xp` is still owed for their levels, when they were paid up to level `paid` (0 or 1: for none so
 * far). Returns {level, coins}: the level they are paid up to after that, and how much it is.
 */
export function levelPay(xp, paid) {
  const level = Math.max(levelForXp(xp ?? 0), Math.max(1, paid || 1));
  return { level, coins: levelCoinsBetween(paid || 1, level) };
}

/** How much stronger one level makes you in a match (nothing from RULES.maxPlayerLevel on): {hp, damage (in percent)}. */
export function levelStep(level) {
  const a = levelBonuses(level - 1), b = levelBonuses(level);
  return { hp: Math.round(b.maxHp - a.maxHp), damage: Math.round((b.damageMult - a.damageMult) * 1000) / 10 };
}
export const LAST_STRONGER_LEVEL = RULES.maxPlayerLevel;
