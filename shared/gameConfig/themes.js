import { createRng } from './rng.js';

/**
 * The worlds a match can take place in. Each has its own layout (LAYOUTS in mapGenerator.js), art, weather, music
 * and a special zombie that only lives there (`zombie`, see ZOMBIES and waveSpec).
 */
export const THEMES = {
  forest: { id: 'forest', name: 'Green Forest', short: 'Forest', icon: 'forest', text: 'Woods, meadows and small towns.', zombie: null },
  snow: { id: 'snow', name: 'Frozen North', short: 'Snow', icon: 'snow', text: 'Deep snow and icy ponds. Frostbiters chill you and slow you down.', zombie: 'freezer' },
  desert: { id: 'desert', name: 'Dead Desert', short: 'Desert', icon: 'desert', text: 'Dunes, old temples and oases. Burrowers dig under your walls.', zombie: 'digger' },
  city: { id: 'city', name: 'Ruined City', short: 'City', icon: 'city', text: 'Streets full of wrecks. Hazmats leave poison gas where they die.', zombie: 'toxic' },
};
export const THEME_IDS = Object.keys(THEMES);
/** What a room can ask for: one of the worlds, or a surprise. */
export const THEME_CHOICES = ['random', ...THEME_IDS];

/** The world of a match: what the room chose, or one drawn with the match's seed. */
export function pickTheme(choice, seed) {
  if (THEMES[choice]) return choice;
  const rng = createRng((seed ^ 0x3c6ef35f) >>> 0);
  rng.next();
  return THEME_IDS[rng.int(0, THEME_IDS.length - 1)];
}
