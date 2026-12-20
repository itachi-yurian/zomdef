/**
 * Unlockable looks, earned by playing (profile level). Everybody can use the level-1 items.
 * The server checks the level before it accepts a look, so these cannot be unlocked by editing the client.
 */
// Profile levels get slower and slower: level 2 at 350 xp, 5 at 5,600, 10 at 28,350, 20 at 126,350.
export const XP_PER_LEVEL_SQ = 350;
export const levelForXp = (xp) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / XP_PER_LEVEL_SQ));
export const xpForLevel = (level) => XP_PER_LEVEL_SQ * (Math.max(1, level) - 1) ** 2;

export const HATS = [
  { id: 'none', name: 'No hat', level: 1 },
  { id: 'cap', name: 'Cap', level: 2 },
  { id: 'bandana', name: 'Bandana', level: 4 },
  { id: 'headphones', name: 'Headphones', level: 6 },
  { id: 'helmet', name: 'Army Helmet', level: 8 },
  { id: 'cowboy', name: 'Cowboy Hat', level: 11 },
  { id: 'viking', name: 'Viking Helmet', level: 14 },
  { id: 'crown', name: 'Crown', level: 18 },
];
export const COLORS = [
  { id: 'auto', name: 'Auto', level: 1, value: null },
  { id: 'teal', name: 'Teal', level: 3, value: '#2ec4b6' },
  { id: 'pink', name: 'Bubblegum', level: 5, value: '#ff6fae' },
  { id: 'lime', name: 'Lime', level: 7, value: '#b5e550' },
  { id: 'navy', name: 'Navy', level: 9, value: '#3d5afe' },
  { id: 'white', name: 'Snow', level: 12, value: '#eef2f7' },
  { id: 'black', name: 'Shadow', level: 16, value: '#3a3f4b' },
];
export const SKINS = [
  { id: 'none', name: 'Standard', level: 1 },
  { id: 'camo', name: 'Camo', level: 7 },
  { id: 'neon', name: 'Neon', level: 12 },
  { id: 'gold', name: 'Gold', level: 20 },
];
export const LOOK_KINDS = { hat: HATS, color: COLORS, skin: SKINS };
export const DEFAULT_LOOK = Object.freeze({ hat: 'none', color: 'auto', skin: 'none' });

/** Every item unlocked at exactly `level` (used for "new unlock" messages). */
export function unlocksAt(level) {
  const out = [];
  for (const [kind, list] of Object.entries(LOOK_KINDS)) for (const it of list) if (it.level === level) out.push({ kind, id: it.id, name: it.name });
  return out;
}

/** Keeps only items that exist and are unlocked at `level`; anything else falls back to the default. */
export function sanitizeLook(look, level) {
  const out = { ...DEFAULT_LOOK };
  if (!look || typeof look !== 'object') return out;
  for (const [kind, list] of Object.entries(LOOK_KINDS)) {
    const it = list.find((x) => x.id === look[kind]);
    if (it && it.level <= level) out[kind] = it.id;
  }
  return out;
}
export const colorValue = (id) => COLORS.find((c) => c.id === id)?.value ?? null;
