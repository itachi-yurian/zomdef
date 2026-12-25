/** Reward rules. The coins must stay in step with supabase/migrations (apply_match_result, cosmetics seed). */
import { XP, levelForXp, mapBonus } from '@zd/shared';

export { levelForXp };
/** What a player can earn by playing ends at XP.match, in the match itself. Bonuses and challenges come on top: this is only a guard against mistakes. */
export const XP_CAP = XP.match * 4;
export function rewardFor(d) {
  const xp = Math.min(Math.max(0, d.xp), XP_CAP);
  const coins = Math.min(Math.max(0, d.wave) * 5 + (d.won ? 25 : 0) + Math.floor(Math.max(0, d.kills) / 4), 500);
  return { xp, coins };
}
/** Coins on top of that for a match on a harder map (THEMES: xp). They stand in no migration: the server adds them itself. */
export const mapCoins = (coins, results) => Math.round(coins * mapBonus(results.theme, results.mode));
/**
 * A win for the records: beating only bots gets you the victory screen and xp, but not a win on your profile.
 * Getting away from the zombies with the helicopter is one, alone or not.
 */
export const wonFairly = (results, p) => !!p.won && (!!p.rescued || (results.people ?? 2) >= 2);
export const COSMETICS = [
  { id: 'color_sky', name: 'Sky Blue', kind: 'color', unlock_level: 1, value: '#3ea6ff' },
  { id: 'color_mint', name: 'Mint', kind: 'color', unlock_level: 3, value: '#5fd6a2' },
  { id: 'color_gold', name: 'Golden', kind: 'color', unlock_level: 8, value: '#ffc233' },
  { id: 'hair_punk', name: 'Punk Pink', kind: 'hair', unlock_level: 5, value: '#ff6fae' },
  { id: 'trail_dust', name: 'Dust Trail', kind: 'trail', unlock_level: 10, value: '#d9c08a' },
];
