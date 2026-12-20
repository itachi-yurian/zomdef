import { ZOMBIES, BOSS_VARIANTS } from './zombies.js';

/**
 * Endless wave generator: one formula, no per-wave tables.
 *   - A "threat budget" grows with the wave number and is spent on the zombie types
 *     that are unlocked by then (see UNLOCK; boss every 10th wave from 20).
 *   - Health and damage multipliers keep growing for ever.
 */
export const UNLOCK = { walker: 1, crawler: 3, runner: 6, shielder: 8, brute: 11, splitter: 13, exploder: 16 };
// Share of the budget spent on each type once unlocked (walkers get the remainder).
const SHARE = { crawler: 0.12, runner: 0.22, shielder: 0.12, brute: 0.24, splitter: 0.1, exploder: 0.12 };
const SPECIALS = ['brute', 'splitter', 'shielder', 'exploder', 'runner', 'crawler']; // most expensive first
/** Order of the per-type counts in the wave info sent to clients (the HUD shows them in this order). */
export const WAVE_ORDER = ['walker', 'crawler', 'runner', 'shielder', 'brute', 'splitter', 'exploder', 'boss'];

export const isBossWave = (w) => w >= 20 && w % 10 === 0;
export const bossVariantFor = (w) => ((w / 10 - 2) % BOSS_VARIANTS.length + BOSS_VARIANTS.length) % BOSS_VARIANTS.length;

export const waveBudget = (w, players = 1) => (4 + 2.2 * w + 0.1 * w * w) * (0.7 + 0.3 * players);
export const hpMult = (w) => 1 + 0.07 * (w - 1) + 0.002 * (w - 1) ** 2;
export const dmgMult = (w) => 1 + 0.03 * (w - 1);

/** @returns {{wave:number, counts:Record<string,number>, total:number, hpMult:number, dmgMult:number, boss:null|{count:number,variant:number}}} */
export function waveSpec(w, players = 1) {
  const budget = waveBudget(w, players) * (isBossWave(w) ? 0.6 : 1);
  const counts = Object.fromEntries(WAVE_ORDER.map((t) => [t, 0]));
  let left = budget;
  for (const t of SPECIALS) {
    if (w < UNLOCK[t]) continue;
    // Newly unlocked types ramp in over a few waves so the first one is a gentle intro.
    const ramp = Math.min(1, (w - UNLOCK[t] + 1) / 3);
    const n = Math.floor((budget * SHARE[t] * ramp) / ZOMBIES[t].cost);
    counts[t] = Math.max(n, 1);
    left -= counts[t] * ZOMBIES[t].cost;
  }
  counts.walker = Math.max(3, Math.floor(left / ZOMBIES.walker.cost));
  let boss = null;
  if (isBossWave(w)) {
    boss = { count: 1 + Math.floor((w - 20) / 20), variant: bossVariantFor(w) };
    counts.boss = boss.count;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { wave: w, counts, total, hpMult: hpMult(w), dmgMult: dmgMult(w), boss };
}
