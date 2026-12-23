import { botRoster, createRng, hashString, HATS, COLORS, SKINS, PETS, TRAILS, NAMES, CLASS_IDS, CLASS_LEVEL, SKILL_IDS, SKILLS, colorValue, freePoints, learnSkill, levelForXp, skillBlocked, xpForLevel } from '@zd/shared';

/** Something they could have at this level; of what is sold only the pets (none of those is free). */
const pickFrom = (list, rng, level) => { const ok = list.filter((it) => (!it.price || list === PETS) && !it.wave && !it.gift && it.level <= level); return ok[Math.floor(rng() * ok.length)].id; };

/** Puts all the points a bot of this level still has into its skill tree. Like people, it is keener on what is good in a fight and on its own class. */
export function growTree(skills, level, cls, rng) {
  while (freePoints(skills, level) > 0) {
    const open = SKILL_IDS.filter((id) => (!SKILLS[id].cls || SKILLS[id].cls === cls) && !skillBlocked(skills, id, level));
    if (!open.length) break;
    const keen = open.map((id) => [id, (SKILLS[id].cls ? (SKILLS[id].big ? 9 : 3) : ['lumber', 'pack', 'scavenger'].includes(id) ? 0.6 : 1.4) * (skills[id] ? 1.6 : 1) * rng()]);
    skills = learnSkill(skills, keen.sort((a, b) => b[1] - a[1])[0][0]);
  }
  return skills;
}

/**
 * The bots of a room as match members. They dress up like people of about the same level as `people`
 * (member rows with xp), a different way every match.
 */
export function botMembers(code, n, seed, people = []) {
  const rng = createRng(seed ^ hashString('bot looks')).next;
  const lv = people.length ? people.reduce((a, m) => a + levelForXp(m.xp ?? 0), 0) / people.length : 1;
  return botRoster(code, n).map((b) => {
    const level = Math.max(1, Math.round(lv + (rng() - 0.45) * (3 + lv * 0.3)));
    const look = { hat: pickFrom(HATS, rng, level + 5), color: pickFrom(COLORS, rng, level + 5), skin: rng() < 0.6 ? 'none' : pickFrom(SKINS, rng, level + 4), pet: pickFrom(PETS, rng, level), ...b.look };
    if (level >= TRAILS[1].level) Object.assign(look, { trail: rng() < 0.4 ? 'none' : pickFrom(TRAILS, rng, level), name: rng() < 0.4 ? 'none' : pickFrom(NAMES, rng, level) }); // (what the high levels give)
    const cls = level >= CLASS_LEVEL ? CLASS_IDS[Math.floor(rng() * CLASS_IDS.length)] : null;
    return { ...b, bot: true, look, color: colorValue(look.color), xp: xpForLevel(level), cls, skills: growTree({}, level, cls, rng) };
  });
}
