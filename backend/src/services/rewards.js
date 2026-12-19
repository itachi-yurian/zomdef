/** Reward rules. Must stay in step with supabase/migrations (apply_match_result / level_for_xp / cosmetics seed). */
export const XP_CAP = 5000;
export const levelForXp = (xp) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 100));
export function rewardFor(d) {
  const xp = Math.min(Math.max(0, d.xp), XP_CAP);
  const coins = Math.min(Math.max(0, d.wave) * 5 + (d.won ? 25 : 0) + Math.floor(Math.max(0, d.kills) / 4), 500);
  return { xp, coins };
}
export const COSMETICS = [
  { id: 'color_sky', name: 'Sky Blue', kind: 'color', unlock_level: 1, value: '#3ea6ff' },
  { id: 'color_mint', name: 'Mint', kind: 'color', unlock_level: 3, value: '#5fd6a2' },
  { id: 'color_gold', name: 'Golden', kind: 'color', unlock_level: 8, value: '#ffc233' },
  { id: 'hair_punk', name: 'Punk Pink', kind: 'hair', unlock_level: 5, value: '#ff6fae' },
  { id: 'trail_dust', name: 'Dust Trail', kind: 'trail', unlock_level: 10, value: '#d9c08a' },
];
