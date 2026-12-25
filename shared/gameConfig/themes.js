import { createRng } from './rng.js';

/**
 * The worlds a match can take place in, from the easiest to the hardest. Each has its own layout (LAYOUTS in
 * mapGenerator.js), art, weather, music and, but for the first, a special zombie that only lives there (`zombie`, see
 * ZOMBIES and waveSpec).
 *
 *   level  you need this level to pick the map (whose level counts: see _mapLevel in RoomManager)
 *   grade  how hard it is, in a word
 *   hard   times as many zombies, with this many times the health, that hit this many times as hard
 *   xp     so much more XP and coins for a match there (0.2: a fifth more): see mapBonus
 *   rank   Ranked: a wave cleared there counts this many times, as the same team doesn't get as far
 *   since  the pages that can draw it (`worlds` in handshakeAuthSchema)
 *   pond   what its ponds do to whoever is in them (PONDS), if anything
 */
export const THEMES = {
  forest: { id: 'forest', level: 1, grade: 'Easy', name: 'Green Forest', short: 'Forest', icon: 'forest', text: 'Woods, meadows and small towns.', zombie: null, hard: { count: 1, hp: 1, dmg: 1 }, xp: 0, rank: 1, since: 0 },
  snow: { id: 'snow', level: 3, grade: 'Normal', name: 'Frozen North', short: 'Snow', icon: 'snow', text: 'Deep snow and icy ponds. Frostbiters chill you and slow you down.', zombie: 'freezer', hard: { count: 1, hp: 1.1, dmg: 1.08 }, xp: 0.1, rank: 1.05, since: 1 },
  desert: { id: 'desert', level: 6, grade: 'Hard', name: 'Dead Desert', short: 'Desert', icon: 'desert', text: 'Dunes, old temples and oases. Burrowers dig under your walls.', zombie: 'digger', hard: { count: 1.05, hp: 1.25, dmg: 1.2 }, xp: 0.2, rank: 1.12, since: 1 },
  city: { id: 'city', level: 10, grade: 'Very hard', name: 'Ruined City', short: 'City', icon: 'city', text: 'Streets full of wrecks. Hazmats leave poison gas where they die.', zombie: 'toxic', hard: { count: 1.1, hp: 1.4, dmg: 1.3 }, xp: 0.35, rank: 1.2, since: 1 },
  swamp: { id: 'swamp', level: 15, grade: 'Extreme', name: 'Rotten Swamp', short: 'Swamp', icon: 'swamp', text: 'Black water that slows you down. The Drowned get up again.', zombie: 'drowned', pond: 'bog', hard: { count: 1.15, hp: 1.7, dmg: 1.5 }, xp: 0.5, rank: 1.3, since: 2 },
  volcano: { id: 'volcano', level: 20, grade: 'Nightmare', name: 'Burning Lands', short: 'Volcano', icon: 'volcano', text: 'Ash and lakes of lava. Cinders set you on fire: dash to put it out.', zombie: 'cinder', pond: 'lava', hard: { count: 1.2, hp: 1.8, dmg: 1.55 }, xp: 1, rank: 1.4, since: 2 },
};
export const THEME_IDS = Object.keys(THEMES);
/** What a room can ask for: one of the worlds, or a surprise. */
export const THEME_CHOICES = ['random', ...THEME_IDS];
/** What today's pages can draw: from version 3 on the big maps, too. 2 had all the worlds, 1 four of them, and before that there was only the forest. */
export const WORLDS_VERSION = 3;
export const BIG_SINCE = 3;

export const mapLevel = (id) => THEMES[id]?.level ?? 1;
/** Has somebody at this level opened the map? A surprise is always open. */
export const mapOpen = (id, level) => level >= mapLevel(id);
/** The map that opens at exactly this level (from 2 on), or null. */
export const mapAt = (level) => (level > 1 ? Object.values(THEMES).find((t) => t.level === level) ?? null : null);
/** How hard it is, as a number of skulls: 1 for the first map, 2 for the next... */
export const mapSkulls = (id) => THEME_IDS.indexOf(id) + 1;

/**
 * How much harder a map makes the zombies. Where levels make nobody stronger (`even`: Ranked and the modes where players
 * fight each other), it is only half of it.
 */
export function mapHardness(id, even = false) {
  const { count, hp, dmg } = THEMES[id]?.hard ?? THEMES.forest.hard, k = even ? 0.5 : 1;
  return { count: 1 + (count - 1) * k, hp: 1 + (hp - 1) * k, dmg: 1 + (dmg - 1) * k };
}

/** How much more XP and coins a match on this map is worth (0.2: a fifth more). Bomb Defusal has no zombies: there all maps are the same. */
export const mapBonus = (id, mode = null) => (mode === 'bomb' ? 0 : THEMES[id]?.xp ?? 0);

/** The world of a match: what the room chose, or one drawn with the match's seed from those open at `level` that `worlds` can draw. */
export function pickTheme(choice, seed, level = Infinity, worlds = WORLDS_VERSION) {
  const known = (id) => THEMES[id].since <= worlds;
  if (THEMES[choice] && known(choice)) return choice;
  const rng = createRng((seed ^ 0x3c6ef35f) >>> 0), list = THEME_IDS.filter((id) => known(id) && mapOpen(id, level));
  rng.next();
  return list[rng.int(0, list.length - 1)] ?? 'forest';
}
