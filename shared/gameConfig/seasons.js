/**
 * SEASONS
 * Every calendar month (UTC) is a season with its own reward track: xp from matches and challenges moves
 * you along it, and every step gives coins or, every fifth one, one of the month's ten looks. The looks belong to
 * that month and come back with it a year later. The ranks start over softly when a new season begins.
 *
 * Everything here is worked out and given by the server; the client only shows it.
 */

/** What every fifth step gives: the place in a theme's `looks`, and what kind of look that is. */
const PRIZES = [['color', 'color'], ['skin', 'skin'], ['pet', 'pet'], ['hat', 'hat'], ['trail', 'trail'], ['shirt', 'color'], ['pal', 'pet'], ['gear', 'skin'], ['name', 'name'], ['dance', 'emote']];

/** The twelve themes: the month's name for the season, and its looks in the order the track gives them. */
const theme = (name, tint, ...ids) => ({ name, tint, looks: Object.fromEntries(PRIZES.map(([slot], i) => [slot, ids[i]])) });
export const SEASON_THEMES = [
  theme('Deep Freeze', '#8fd4ff', 'glacier', 'icicle', 'dog_husky', 'frost_crown', 'snow_trail', 'nordic_knit', 'drone_snow', 'snowfall', 'name_ice', 'ice_dance'),
  theme('Broken Hearts', '#ff7da8', 'crimson', 'heartbreaker', 'drone_love', 'heart_band', 'heart_trail', 'sweetheart', 'dog_cupid', 'love_letter', 'name_love', 'big_heart'),
  theme('Lucky Charm', '#6fd36a', 'clover', 'four_leaf', 'dog_setter', 'lucky_hat', 'clover_trail', 'shamrock', 'drone_clover', 'rainbow_end', 'name_luck', 'lucky_jig'),
  theme('Egg Hunt', '#d3b4ff', 'lilac', 'eggshell', 'drone_egg', 'bunny_ears', 'egg_trail', 'painted_egg', 'dog_lamb', 'spring_meadow', 'name_pastel', 'bunny_hop'),
  theme('Full Bloom', '#ffb3d1', 'blossom', 'petals', 'drone_bee', 'flower_crown', 'petal_trail', 'flower_shirt', 'dog_poppy', 'honeycomb', 'name_bloom', 'bee_dance'),
  theme('Long Summer', '#ffd36b', 'sandy', 'beach_towel', 'dog_golden', 'straw_hat', 'sun_trail', 'aloha', 'drone_sun', 'watermelon', 'name_summer', 'surf'),
  theme('High Tide', '#5fc3f5', 'regatta', 'sailor', 'drone_lifeguard', 'captain_hat', 'splash_trail', 'deckhand', 'dog_skipper', 'fireworks', 'name_wave', 'heave_ho'),
  theme('Deep Dive', '#46c9c2', 'abyss', 'shark', 'drone_shark', 'snorkel', 'bubble_trail', 'fish_scales', 'dog_seal', 'coral_reef', 'name_deep', 'front_crawl'),
  theme('Back to School', '#ffd04a', 'pencil', 'notebook', 'dog_corgi', 'grad_cap', 'paper_trail', 'school_plaid', 'drone_pencil', 'chalkboard', 'name_chalk', 'rope_skip'),
  theme('Pumpkin Night', '#ff9a3c', 'witching', 'cobweb', 'drone_pumpkin', 'pumpkin_head', 'bat_trail', 'spider_shirt', 'dog_bones', 'candy_corn', 'name_spooky', 'rattle_bones'),
  theme('Foxfire', '#f0824a', 'maple', 'leaf_fall', 'dog_fox', 'fox_hat', 'leaf_trail', 'flannel', 'drone_lantern', 'harvest', 'name_maple', 'rake_waltz'),
  theme('Red Winter', '#ff6b6b', 'candy_red', 'candy_cane', 'drone_gift', 'santa_hat', 'tinsel_trail', 'winter_knit', 'dog_reindeer', 'gingerbread', 'name_festive', 'sleigh_bells'),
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
  const at = FIRST + n - 1, year = Math.floor(at / 12), month = at - year * 12, { name, tint, looks } = SEASON_THEMES[month];
  return { n, month, year, name, tint, looks, start: Date.UTC(year, month, 1), end: Date.UTC(year, month + 1, 1) };
}

export const SEASON_TIERS = 50;
/** The track had this many steps until December 23, 2026: who was past its end then gets the new rewards from there on. */
export const SEASON_TIERS_BEFORE = 20;
/** Xp of one step: 400 for the first, 80 more for every one after it up to the twentieth, then always the same (98,200 for all fifty: some ten hours of playing). */
const STEP = 400, GROW = 80, GROWS = 20;
export const SEASON_STEP_XP = 2500;
/** Xp at which step `tier` is reached (also past the end of the track). */
export function seasonXpFor(tier) {
  const t = Math.min(tier, GROWS);
  return t * STEP + (GROW * t * (t - 1)) / 2 + Math.max(0, tier - GROWS) * SEASON_STEP_XP;
}
/** After the last step the track goes on: every 2,500 xp more is worth some coins. */
export const SEASON_EXTRA_COINS = 50;
const MAX_TIERS = 99; // (what the account's marker can hold)

/** How many steps `xp` is good for (more than SEASON_TIERS once the track is finished). */
export function seasonTier(xp) {
  let t = 0;
  while (t < MAX_TIERS && xp >= seasonXpFor(t + 1)) t++;
  return t;
}

/** Coins of the steps between two looks: every step of the same five gives about the same. */
const COINS = [[30, 30, 40, 40], [40, 50, 50, 50], [60, 60, 60, 60], [75, 75, 75, 100], [75, 75, 75, 75], [80, 80, 80, 80], [90, 90, 90, 90], [100, 100, 100, 100], [110, 110, 110, 110], [125, 125, 125, 125]];
/** What step `tier` of season `n` gives: {tier, xp, coins} or {tier, xp, kind, item}. */
export function seasonReward(n, tier) {
  const xp = seasonXpFor(tier), five = Math.floor((tier - 1) / 5), prize = tier % 5 === 0 ? PRIZES[five] : null;
  if (prize) return { tier, xp, kind: prize[1], item: seasonOf(n).looks[prize[0]] };
  return { tier, xp, coins: tier > SEASON_TIERS ? SEASON_EXTRA_COINS : COINS[five][(tier - 1) % 5] };
}
/** The whole track of season `n`. */
export const seasonTrack = (n) => Array.from({ length: SEASON_TIERS }, (_, i) => seasonReward(n, i + 1));

/** Every season look and the month (0-11) it can be earned in. */
export const SEASON_LOOKS = new Map(SEASON_THEMES.flatMap((t, month) => PRIZES.map(([slot, kind]) => [t.looks[slot], { kind, month, season: t.name }])));
/** Makes a look one that the track of its month gives: handed out by the server, never sold. */
export function seasonal(it) {
  const { month, season } = SEASON_LOOKS.get(it.id);
  return { ...it, level: 1, season: month, gift: `${season}: reward of the ${MONTHS[month]} season`, short: MONTHS[month].slice(0, 3) };
}

// ---- ranks -----------------------------------------------------------------------------------------
/** Rank points kept when a new season starts: Bronze stays, above that half of what you had on top. */
const KEEP = 300;
export const seasonRankStart = (rp) => (rp <= KEEP ? rp : KEEP + Math.floor((rp - KEEP) / 2));
/** Coins for the rank you finished a season with (you have to have played ranked in it). */
export const SEASON_RANK_COINS = { bronze: 20, silver: 60, gold: 120, platinum: 200, diamond: 350, master: 500 };
