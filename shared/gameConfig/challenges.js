import { createRng } from './rng.js';

/**
 * Daily and weekly challenges. Everyone gets the same three dailies (UTC day) and three weeklies
 * (weeks start on Monday, UTC). Progress comes only from match results the server computed.
 *
 * `stat` is read from one player's match result (`waves`: waves cleared in that match, `cleared`:
 * the highest wave cleared, `bosses`: boss kills and boss assists); `best: true` means "in one match"
 * (the best single match counts, not a running total). `modes` limits which modes count.
 */
const COOP = ['coop', 'homes'];
const PVP = ['competitive', 'brawl', 'bomb'];
export const DAILY_POOL = [
  { id: 'd_kills', text: 'Kill {goal} zombies', stat: 'kills', goal: 150, xp: 300 },
  { id: 'd_play', text: 'Play {goal} matches', stat: 'played', goal: 3, xp: 250 },
  { id: 'd_build', text: 'Build {goal} things', stat: 'built', goal: 25, xp: 250 },
  { id: 'd_gather', text: 'Gather {goal} resources', stat: 'gathered', goal: 400, xp: 250 },
  { id: 'd_revive', text: 'Revive teammates {goal} times', stat: 'revives', goal: 2, xp: 300 },
  { id: 'd_wave', text: 'Clear {goal} waves in one match', stat: 'waves', goal: 8, xp: 350, best: true, modes: COOP },
  { id: 'd_boss', text: 'Beat a boss', stat: 'bosses', goal: 1, xp: 400 },
  { id: 'd_win', text: 'Win a Versus, Brawl or Bomb match', stat: 'won', goal: 1, xp: 350, modes: PVP },
  { id: 'd_homes', text: 'Clear {goal} waves in Homes', stat: 'waves', goal: 5, xp: 300, modes: ['homes'] },
];
export const WEEKLY_POOL = [
  { id: 'w_kills', text: 'Kill {goal} zombies', stat: 'kills', goal: 1500, xp: 1500 },
  { id: 'w_play', text: 'Play {goal} matches', stat: 'played', goal: 15, xp: 1200 },
  { id: 'w_wave', text: 'Clear wave {goal}', stat: 'cleared', goal: 20, xp: 2000, best: true, modes: COOP },
  { id: 'w_boss', text: 'Beat {goal} bosses', stat: 'bosses', goal: 5, xp: 1500 },
  { id: 'w_build', text: 'Build {goal} things', stat: 'built', goal: 200, xp: 1200 },
  { id: 'w_win', text: 'Win {goal} PvP matches', stat: 'won', goal: 5, xp: 1500, modes: PVP },
  { id: 'w_revive', text: 'Revive teammates {goal} times', stat: 'revives', goal: 10, xp: 1300 },
];
export const CHALLENGES_PER_SET = 3;
const DAY = 86400000;

export const dayIndex = (now = Date.now()) => Math.floor(now / DAY);
/** Day 0 (1 Jan 1970) was a Thursday: +3 makes weeks start on Monday. */
export const weekIndex = (now = Date.now()) => Math.floor((dayIndex(now) + 3) / 7);
export const msToNextDay = (now = Date.now()) => (dayIndex(now) + 1) * DAY - now;
export const msToNextWeek = (now = Date.now()) => ((weekIndex(now) + 1) * 7 - 3) * DAY - now;

function pick(pool, seed) {
  const rng = createRng(seed).next, list = [...pool];
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list.slice(0, CHALLENGES_PER_SET);
}
export const dailyChallenges = (day) => pick(DAILY_POOL, 0x5eed + day * 7919);
export const weeklyChallenges = (week) => pick(WEEKLY_POOL, 0xbeef + week * 104729);
export const challengeText = (c) => c.text.replace('{goal}', String(c.goal));

/** How much one match moves a challenge forward (0 if it doesn't count). */
export function matchAmount(c, mode, r) {
  if (c.modes && !c.modes.includes(mode)) return 0;
  const num = (v) => Math.max(0, Math.floor(Number(v) || 0));
  if (c.stat === 'played') return 1;
  if (c.stat === 'won') return r.won ? 1 : 0;
  if (c.stat === 'bosses') return num(r.bossKills) + num(r.bossAssists);
  return num(r[c.stat]);
}

/** A fresh or carried-over state for today / this week. Old progress resets when the day or week changes. */
export function normalizeChallenges(state, now = Date.now()) {
  const d = dayIndex(now), w = weekIndex(now);
  const ok = (a) => Array.isArray(a) && a.length === CHALLENGES_PER_SET && a.every((n) => Number.isSafeInteger(n) && n >= 0);
  return {
    d, w,
    dp: state && state.d === d && ok(state.dp) ? [...state.dp] : [0, 0, 0],
    wp: state && state.w === w && ok(state.wp) ? [...state.wp] : [0, 0, 0],
  };
}

/**
 * Adds one finished match to the state. `r` is the player's row from the server's results
 * (kills, built, ..., won) plus `waves` (waves cleared in that match).
 * @returns {{state, done: {id, text, xp}[], xp: number}}
 */
export function applyChallenges(state, mode, r, now = Date.now()) {
  const s = normalizeChallenges(state, now), done = [];
  const step = (list, prog) => list.forEach((c, i) => {
    const before = prog[i];
    if (before >= c.goal) return;
    const amt = matchAmount(c, mode, r);
    prog[i] = Math.min(c.goal, c.best ? Math.max(before, amt) : before + amt);
    if (prog[i] >= c.goal) done.push({ id: c.id, text: challengeText(c), xp: c.xp });
  });
  step(dailyChallenges(s.d), s.dp);
  step(weeklyChallenges(s.w), s.wp);
  return { state: s, done, xp: done.reduce((a, c) => a + c.xp, 0) };
}

/** What the menu shows. */
export function challengeView(state, now = Date.now()) {
  const s = normalizeChallenges(state, now);
  const row = (c, n) => ({ id: c.id, text: challengeText(c), goal: c.goal, n, xp: c.xp, done: n >= c.goal });
  return {
    daily: dailyChallenges(s.d).map((c, i) => row(c, s.dp[i])),
    weekly: weeklyChallenges(s.w).map((c, i) => row(c, s.wp[i])),
    dayLeft: msToNextDay(now), weekLeft: msToNextWeek(now),
  };
}
