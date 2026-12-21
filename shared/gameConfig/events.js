/**
 * Weekly events, by UTC day: everybody sees the same one at the same time. The server decides
 * when a match starts which event it runs under, and it alone applies the bonus.
 *   Wednesday: Boss Rush   (a boss every 3rd wave, +25% xp)
 *   Friday:    Night Hunt  (dark all match, +50% xp)
 *   Sat + Sun: Double XP Weekend
 */
export const EVENTS = {
  boss_rush: { id: 'boss_rush', name: 'Boss Rush', desc: 'A boss every 3rd wave · +25% XP', icon: 'skull', xp: 1.25, bossEvery: 3 },
  night_hunt: { id: 'night_hunt', name: 'Night Hunt', desc: 'Dark all match · +50% XP', icon: 'moon', xp: 1.5, night: true },
  double_xp: { id: 'double_xp', name: 'Double XP Weekend', desc: 'All match XP is doubled', icon: 'star', xp: 2 },
};
const BY_DAY = [EVENTS.double_xp, null, null, EVENTS.boss_rush, null, EVENTS.night_hunt, EVENTS.double_xp]; // 0 = Sunday
const DAY = 86400000;

/** The event running at `ms` (with when it ends), or null. */
export function eventAt(ms = Date.now()) {
  const day = Math.floor(ms / DAY), ev = BY_DAY[new Date(ms).getUTCDay()];
  if (!ev) return null;
  let end = (day + 1) * DAY;
  while (BY_DAY[new Date(end).getUTCDay()] === ev) end += DAY; // the weekend runs Saturday to Sunday night
  return { ...ev, ends: end };
}

/** The next event that starts after `ms`. */
export function nextEvent(ms = Date.now()) {
  const now = eventAt(ms);
  let t = (Math.floor(ms / DAY) + 1) * DAY;
  for (let i = 0; i < 8; i++, t += DAY) {
    const ev = eventAt(t);
    if (ev && ev.id !== now?.id) return { ...ev, starts: t };
  }
  return null;
}

/** Clan perks: bonus xp when at least two clanmates finish a match together, and for last week's top clan. */
export const CLAN_SQUAD_BONUS = 0.15;
export const CHAMPION_BONUS = 0.1;
