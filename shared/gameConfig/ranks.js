import { THEMES } from './themes.js';
import { HELI } from './helicopter.js';

/**
 * Ranked play: rank points (RP) move up and down with every ranked match; classic matches never
 * touch them. Tiers have three divisions (III -> II -> I) except the top one.
 */
export const RANK_TIERS = [
  { id: 'bronze', name: 'Bronze', min: 0, color: '#c98a4b' },
  { id: 'silver', name: 'Silver', min: 300, color: '#c3ccd6' },
  { id: 'gold', name: 'Gold', min: 750, color: '#f5c23a' },
  { id: 'platinum', name: 'Platinum', min: 1350, color: '#5fd6c8' },
  { id: 'diamond', name: 'Diamond', min: 2100, color: '#7aa8ff' },
  { id: 'master', name: 'Master', min: 3000, color: '#c77dff' },
];
const DIVS = ['III', 'II', 'I'];
export const RANK_LEAVE_PENALTY = 30;

/** { tier, div, name, color, rp, next } for a number of rank points. `next` is the RP of the next step (null at the top). */
export function rankFor(rp) {
  rp = Math.max(0, Math.floor(Number(rp) || 0));
  let i = 0;
  while (i + 1 < RANK_TIERS.length && rp >= RANK_TIERS[i + 1].min) i++;
  const t = RANK_TIERS[i];
  if (i === RANK_TIERS.length - 1) return { tier: t.id, div: '', name: t.name, color: t.color, rp, next: null, floor: t.min };
  const span = (RANK_TIERS[i + 1].min - t.min) / 3;
  const d = Math.min(2, Math.floor((rp - t.min) / span));
  const floor = Math.round(t.min + d * span);
  return { tier: t.id, div: DIVS[d], name: `${t.name} ${DIVS[d]}`, color: t.color, rp, floor, next: Math.round(t.min + (d + 1) * span) };
}

/**
 * RP change for one ranked match. Higher ranks are expected to do better, so the same result
 * gains less (or loses) as you climb.
 *   co-op / homes: the highest wave (stage) you cleared against the wave expected for your RP.
 *     Starting at a later stage counts: clear wave 12 and it scores as 12, however you got there.
 *     Clearing nothing scores as 2 waves below where you started, and never wins points.
 *     On a harder map a wave counts for more (THEMES: rank), as the same team doesn't get as far there.
 *     Whoever gets away with the helicopter has won: HELI.rp on top, and always at least HELI.rpLeast.
 *   versus / brawl / bomb: finishing place among the players
 * Leaving early: the waves cleared until then count, and in versus your place, once you are knocked out.
 * Without either of them it costs RANK_LEAVE_PENALTY.
 */
export function rankDelta({ mode, wave = 0, cleared, stage = 1, place = 0, players = 1, left = false, won = false, theme = 'forest' }, rp = 0) {
  const pvp = mode === 'competitive' || mode === 'brawl' || mode === 'bomb';
  if (left && !(pvp ? place : cleared)) return -RANK_LEAVE_PENALTY;
  rp = Math.max(0, rp);
  let d;
  if (pvp) {
    const n = Math.max(2, players), p = Math.min(Math.max(1, place || n), n);
    d = Math.round(40 - ((p - 1) / (n - 1)) * 65) - Math.floor(rp / 400);
    if (won) d += 5;
  } else {
    const expected = 4 + rp / 220;
    const reached = (cleared === undefined ? wave : cleared > 0 ? cleared : Math.max(0, stage - 3)) * (THEMES[theme]?.rank ?? 1);
    d = Math.round((reached - expected) * 7);
    if (cleared === 0) d = Math.min(0, d); // (a late start alone is worth nothing)
    if (won) return Math.max(HELI.rpLeast, Math.min(HELI.rpMost, d + HELI.rp));
  }
  return Math.max(-35, Math.min(50, d));
}
