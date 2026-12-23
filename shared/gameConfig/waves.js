import { ZOMBIES, BOSS_VARIANTS, BIG_BOSSES } from './zombies.js';
import { RULES } from './rules.js';

/**
 * Endless wave generator: one formula, no per-wave tables.
 *   - A "threat budget" grows with the wave number and is spent on the zombie types
 *     that are unlocked by then (see UNLOCK). A boss comes every 5th wave.
 *   - From wave 7, every second wave also brings a HORDE: a big extra group that all comes
 *     from one direction (the server picks the direction).
 *   - Health and damage multipliers keep growing for ever.
 */
export const UNLOCK = { walker: 1, crawler: 3, runner: 4, spitter: 6, shielder: 7, leaper: 9, brute: 10, splitter: 12, screamer: 13, exploder: 15 };
// Share of the budget spent on each type once unlocked (walkers get the remainder).
const SHARE = { crawler: 0.1, runner: 0.18, spitter: 0.08, shielder: 0.1, leaper: 0.08, brute: 0.2, splitter: 0.08, screamer: 0.05, exploder: 0.1 };
const SPECIALS = ['brute', 'splitter', 'shielder', 'screamer', 'spitter', 'exploder', 'leaper', 'runner', 'crawler']; // most expensive first
/** The special zombie of a world (themes.js) comes from this wave on, for this share of the budget. */
export const NATIVE = { unlock: 3, share: 0.13 };
/** Order of the per-type counts in the wave info sent to clients (new types go at the END). */
export const WAVE_ORDER = ['walker', 'crawler', 'runner', 'leaper', 'shielder', 'spitter', 'brute', 'splitter', 'screamer', 'exploder', 'raider', 'boss', 'freezer', 'digger', 'toxic'];

export const BOSS_EVERY = 5;
export const isBossWave = (w, every = BOSS_EVERY) => (w >= every && w % every === 0) || (w >= 10 && w % 10 === 0);
const SMALL_BOSSES = BOSS_VARIANTS.length - BIG_BOSSES.length;
/** Every 10th wave is a big boss wave (its own boss with a signature attack). */
export const isBigBossWave = (w) => w >= 10 && w % 10 === 0;
export const bossVariantFor = (w) => {
  const k = Math.max(0, Math.floor(w / 10) - 1);
  return isBigBossWave(w) ? BIG_BOSSES[k % BIG_BOSSES.length] : Math.floor(Math.max(0, w - 5) / 10) % SMALL_BOSSES;
};
export const isHordeWave = (w) => w >= RULES.hordeFirstWave && (w - RULES.hordeFirstWave) % RULES.hordeEvery === 0;
/** Wave abilities (perks) are handed out after every boss wave. */
export const givesAbility = (w) => isBossWave(w);
/** How many abilities you get for the bosses you skip when you start at wave `stage`. */
export const skippedAbilities = (stage) => { let n = 0; for (let w = 1; w < stage; w++) if (givesAbility(w)) n++; return n; };

const playerScale = (players) => 0.7 + 0.3 * players;
/** Nothing made easier (see RULES.ease). */
export const NO_EASE = Object.freeze({ count: 1, hp: 1, dmg: 1, bossHp: 1, bossDmg: 1, infect: 1, core: 1, heal: 0, mend: 0 });
export const waveBudget = (w, players = 1) => (6 + 2.6 * w + 0.12 * w * w) * playerScale(players);
export const hpMult = (w) => 1 + 0.09 * (w - 1) + 0.003 * (w - 1) ** 2;
export const dmgMult = (w) => 1 + 0.04 * (w - 1);
export const hordeSize = (w, players = 1) => Math.round((5 + 1.6 * w) * playerScale(players));
export const raidSize = (w) => 3 + Math.floor(w / 5);
/** Bosses get tougher with more players so a full lobby can't melt them in seconds. */
export const bossHpScale = (players = 1) => 0.55 + 0.45 * players;

/**
 * `native`: the special zombie of the world the match is in (or null). `ease`: see RULES.ease.
 * @returns {{wave:number, counts:Record<string,number>, total:number, hpMult:number, dmgMult:number,
 *   boss:null|{count:number,variant:number,hp:number,dmg:number}, horde:null|Record<string,number>}}
 */
export function waveSpec(w, players = 1, bossEvery = BOSS_EVERY, native = null, ease = NO_EASE) {
  const bossWave = isBossWave(w, bossEvery);
  const budget = waveBudget(w, players) * (bossWave ? 0.7 : 1) * ease.count;
  const counts = Object.fromEntries(WAVE_ORDER.map((t) => [t, 0]));
  let left = budget;
  for (const t of native ? [...SPECIALS.slice(0, 3), native, ...SPECIALS.slice(3)] : SPECIALS) {
    const from = t === native ? NATIVE.unlock : UNLOCK[t], share = t === native ? NATIVE.share : SHARE[t];
    if (w < from) continue;
    // Newly unlocked types ramp in over a few waves so the first one is a gentle intro.
    const ramp = Math.min(1, (w - from + 1) / 3);
    const n = Math.floor((budget * share * ramp) / ZOMBIES[t].cost);
    counts[t] = Math.max(n, 1);
    left -= counts[t] * ZOMBIES[t].cost;
  }
  counts.walker = Math.max(3, Math.floor(left / ZOMBIES.walker.cost));
  let boss = null;
  if (bossWave) {
    const variant = bossVariantFor(w);
    boss = { count: 1 + Math.floor(w / 25), variant, hp: (BOSS_VARIANTS[variant].hp ?? 1) * ease.bossHp, dmg: ease.bossDmg };
    counts.boss = boss.count;
  }
  let horde = null;
  if (isHordeWave(w)) {
    const n = Math.round(hordeSize(w, players) * ease.count);
    const runners = w >= UNLOCK.runner ? Math.round(n * 0.25) : 0;
    const crawlers = Math.round(n * 0.15);
    horde = { walker: n - runners - crawlers, runner: runners, crawler: crawlers };
    for (const [t, k] of Object.entries(horde)) counts[t] += k;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { wave: w, counts, total, hpMult: hpMult(w) * ease.hp, dmgMult: dmgMult(w) * ease.dmg, boss, horde };
}

/** Compass names, in the order compassIndex counts them (screen coordinates: y grows downwards). */
export const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
export const COMPASS_SHORT = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']; // the same, for signs
export const compassIndex = (angle) => Math.round(((angle % (Math.PI * 2)) + Math.PI * 2) / (Math.PI / 4)) % 8;
/** Compass name for an angle. */
export function compassName(angle) { return COMPASS[compassIndex(angle)]; }
