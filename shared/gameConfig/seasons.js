/**
 * SEASONS
 * Every calendar month (UTC) is a season with its own reward track: xp from matches and challenges moves
 * you along it, and every step gives coins or one of the month's four looks. The looks belong to that month
 * and come back with it a year later. The ranks start over softly when a new season begins.
 *
 * Everything here is worked out and given by the server; the client only shows it.
 */

/** The twelve themes: the month's name for the season and its looks (colour, weapon skin, pet, hat). */
export const SEASON_THEMES = [
  { name: 'Deep Freeze', tint: '#8fd4ff', color: 'glacier', skin: 'icicle', pet: 'dog_husky', hat: 'frost_crown' },
  { name: 'Broken Hearts', tint: '#ff7da8', color: 'crimson', skin: 'heartbreaker', pet: 'drone_love', hat: 'heart_band' },
  { name: 'Lucky Charm', tint: '#6fd36a', color: 'clover', skin: 'four_leaf', pet: 'dog_setter', hat: 'lucky_hat' },
  { name: 'Egg Hunt', tint: '#d3b4ff', color: 'lilac', skin: 'eggshell', pet: 'drone_egg', hat: 'bunny_ears' },
  { name: 'Full Bloom', tint: '#ffb3d1', color: 'blossom', skin: 'petals', pet: 'drone_bee', hat: 'flower_crown' },
  { name: 'Long Summer', tint: '#ffd36b', color: 'sandy', skin: 'beach_towel', pet: 'dog_golden', hat: 'straw_hat' },
  { name: 'High Tide', tint: '#5fc3f5', color: 'regatta', skin: 'sailor', pet: 'drone_lifeguard', hat: 'captain_hat' },
  { name: 'Deep Dive', tint: '#46c9c2', color: 'abyss', skin: 'shark', pet: 'drone_shark', hat: 'snorkel' },
  { name: 'Back to School', tint: '#ffd04a', color: 'pencil', skin: 'notebook', pet: 'dog_corgi', hat: 'grad_cap' },
  { name: 'Pumpkin Night', tint: '#ff9a3c', color: 'witching', skin: 'cobweb', pet: 'drone_pumpkin', hat: 'pumpkin_head' },
  { name: 'Foxfire', tint: '#f0824a', color: 'maple', skin: 'leaf_fall', pet: 'dog_fox', hat: 'fox_hat' },
  { name: 'Red Winter', tint: '#ff6b6b', color: 'candy_red', skin: 'candy_cane', pet: 'drone_gift', hat: 'santa_hat' },
];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Season 1 was December 2026. */
const FIRST = 2026 * 12 + 11;
/** The season running at `now`: {n, month (0-11), year, name, tint, looks, start, end} (start and end in ms). */
export function seasonAt(now = Date.now()) {
  const d = new Date(now), year = d.getUTCFullYear(), month = d.getUTCMonth();
  return seasonOf(year * 12 + month - FIRST + 1);
}
/** Season number `n` (1 = December 2026). */
export function seasonOf(n) {
  const at = FIRST + n - 1, year = Math.floor(at / 12), month = at - year * 12, { name, tint, ...looks } = SEASON_THEMES[month];
  return { n, month, year, name, tint, looks, start: Date.UTC(year, month, 1), end: Date.UTC(year, month + 1, 1) };
}

export const SEASON_TIERS = 20;
/** Xp of one step: 400 for the first, 80 more for every one after it (23,200 for all twenty: some 25 matches). */
const STEP = 400, GROW = 80;
export const seasonTierXp = (tier) => tier * STEP + (GROW * tier * (tier - 1)) / 2;
/** After the last step the track goes on: every 2,500 xp is worth some coins. */
export const SEASON_EXTRA_XP = 2500;
export const SEASON_EXTRA_COINS = 50;
const MAX_TIERS = 99; // (what the account's marker can hold)

/** How many steps `xp` is good for (more than 20 once the track is finished). */
export function seasonTier(xp) {
  let t = 0;
  while (t < SEASON_TIERS && xp >= seasonTierXp(t + 1)) t++;
  if (t === SEASON_TIERS) t += Math.floor((xp - seasonTierXp(SEASON_TIERS)) / SEASON_EXTRA_XP);
  return Math.min(MAX_TIERS, t);
}
/** Xp at which step `tier` is reached (also past the end of the track). */
export const seasonXpFor = (tier) => (tier <= SEASON_TIERS ? seasonTierXp(tier) : seasonTierXp(SEASON_TIERS) + (tier - SEASON_TIERS) * SEASON_EXTRA_XP);

const COINS = [30, 30, 40, 40, 0, 40, 50, 50, 50, 0, 60, 60, 60, 60, 0, 75, 75, 75, 100, 0];
const LOOK_AT = { 5: 'color', 10: 'skin', 15: 'pet', 20: 'hat' };
/** What step `tier` of season `n` gives: {tier, xp, coins} or {tier, xp, kind, item}. */
export function seasonReward(n, tier) {
  const xp = seasonXpFor(tier), kind = LOOK_AT[tier];
  if (kind) return { tier, xp, kind, item: seasonOf(n).looks[kind] };
  return { tier, xp, coins: tier > SEASON_TIERS ? SEASON_EXTRA_COINS : COINS[tier - 1] };
}
/** The whole track of season `n`. */
export const seasonTrack = (n) => Array.from({ length: SEASON_TIERS }, (_, i) => seasonReward(n, i + 1));

/** Every season look and the months (0-11) it can be earned in. */
export const SEASON_LOOKS = new Map(SEASON_THEMES.flatMap((t, month) => ['color', 'skin', 'pet', 'hat'].map((kind) => [t[kind], { kind, month, season: t.name }])));

// ---- ranks -----------------------------------------------------------------------------------------
/** Rank points kept when a new season starts: Bronze stays, above that half of what you had on top. */
const KEEP = 300;
export const seasonRankStart = (rp) => (rp <= KEEP ? rp : KEEP + Math.floor((rp - KEEP) / 2));
/** Coins for the rank you finished a season with (you have to have played ranked in it). */
export const SEASON_RANK_COINS = { bronze: 20, silver: 60, gold: 120, platinum: 200, diamond: 350, master: 500 };
