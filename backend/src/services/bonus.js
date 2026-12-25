import { EVENTS, CLAN_SQUAD_BONUS, CHAMPION_BONUS, HELI, THEMES, mapBonus } from '@zd/shared';

/**
 * Bonus xp, worked out by the server at the end of a match: getting away with the helicopter, a harder map, this week's
 * event (double xp...), finishing in a squad with a clanmate and being in last week's champion clan. Adds the bonus to
 * each player's match xp and returns [session, {xp, list}] for the players who got one.
 */
export function applyXpBonus(results, sessionOf, champion = null) {
  const tags = new Map();
  for (const p of results.crew ?? results.players) { // (crew: everybody in the match, when only one of them has finished it so far)
    const s = (!p.left || p.rescued) && sessionOf(p.id);
    if (s?.accountId && s.clanTag) tags.set(s.clanTag, (tags.get(s.clanTag) ?? 0) + 1);
  }
  const ev = results.special ? EVENTS[results.special] : null, map = mapBonus(results.theme, results.mode);
  const out = [];
  for (const p of results.players) {
    if (p.left || p.human === false || !(p.xp > 0)) continue;
    const s = sessionOf(p.id);
    if (!s) continue;
    const list = [];
    let mult = 1;
    if (p.rescued) { mult *= 1 + HELI.xp; list.push({ label: 'Rescued', pct: Math.round(HELI.xp * 100) }); }
    if (map) { mult *= 1 + map; list.push({ label: THEMES[results.theme].name, pct: Math.round(map * 100) }); }
    if (ev && results.xpMult > 1) { mult *= results.xpMult; list.push({ label: ev.name, pct: Math.round((results.xpMult - 1) * 100) }); }
    const tag = s.accountId ? s.clanTag : null;
    if (tag && tags.get(tag) >= 2) { mult *= 1 + CLAN_SQUAD_BONUS; list.push({ label: 'Clan squad', pct: Math.round(CLAN_SQUAD_BONUS * 100) }); }
    if (tag && champion === tag) { mult *= 1 + CHAMPION_BONUS; list.push({ label: 'Champion clan', pct: Math.round(CHAMPION_BONUS * 100) }); }
    if (mult <= 1) continue;
    const add = Math.round(p.xp * (mult - 1));
    p.xp += add;
    out.push([s, { xp: add, list }]);
  }
  return out;
}
