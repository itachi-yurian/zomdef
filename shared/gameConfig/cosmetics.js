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
  // milestone rewards: unlocked by clearing a wave (any level)
  { id: 'miner', name: 'Miner Helmet', level: 1, wave: 10 },
  { id: 'horns', name: 'Boss Horns', level: 1, wave: 20 },
  { id: 'halo', name: 'Halo', level: 1, wave: 40 },
  // coin shop: bought with coins (looks only, they never change gameplay)
  { id: 'party_hat', name: 'Party Hat', level: 1, price: 150 },
  { id: 'chef_hat', name: 'Chef Hat', level: 1, price: 250 },
  { id: 'pirate_hat', name: 'Pirate Hat', level: 1, price: 400 },
  { id: 'wizard_hat', name: 'Wizard Hat', level: 1, price: 600 },
  // gifts: given by the server, once
  { id: 'cadet', name: 'Cadet Cap', level: 1, gift: 'Finish the training', short: 'Training' },
];
export const COLORS = [
  { id: 'auto', name: 'Auto', level: 1, value: null },
  { id: 'teal', name: 'Teal', level: 3, value: '#2ec4b6' },
  { id: 'pink', name: 'Bubblegum', level: 5, value: '#ff6fae' },
  { id: 'lime', name: 'Lime', level: 7, value: '#b5e550' },
  { id: 'navy', name: 'Navy', level: 9, value: '#3d5afe' },
  { id: 'white', name: 'Snow', level: 12, value: '#eef2f7' },
  { id: 'black', name: 'Shadow', level: 16, value: '#3a3f4b' },
  { id: 'ember', name: 'Ember', level: 1, wave: 15, value: '#ff7a2a' },
  { id: 'storm', name: 'Storm', level: 1, wave: 30, value: '#4fc3ff' },
  { id: 'coral', name: 'Coral', level: 1, price: 120, value: '#ff7f6e' },
  { id: 'violet', name: 'Violet', level: 1, price: 120, value: '#9b5de5' },
  { id: 'mint_ice', name: 'Mint Ice', level: 1, price: 200, value: '#7fffd4' },
];
export const SKINS = [
  { id: 'none', name: 'Standard', level: 1 },
  { id: 'camo', name: 'Camo', level: 7 },
  { id: 'neon', name: 'Neon', level: 12 },
  { id: 'gold', name: 'Gold', level: 20 },
  { id: 'bone', name: 'Bone', level: 1, wave: 25 },
  { id: 'inferno', name: 'Inferno', level: 1, wave: 50 },
  { id: 'tiger', name: 'Tiger', level: 1, price: 350 },
  { id: 'frost_skin', name: 'Frost', level: 1, price: 500 },
];
export const LOOK_KINDS = { hat: HATS, color: COLORS, skin: SKINS };
export const DEFAULT_LOOK = Object.freeze({ hat: 'none', color: 'auto', skin: 'none' });

/** Every level item unlocked at exactly `level` (used for "new unlock" messages). */
export function unlocksAt(level) {
  const out = [];
  for (const [kind, list] of Object.entries(LOOK_KINDS)) for (const it of list) if (it.level === level && !it.wave && !it.gift) out.push({ kind, id: it.id, name: it.name });
  return out;
}

/** Milestone rewards: the wave each one needs, lowest first. */
export const WAVE_REWARDS = Object.entries(LOOK_KINDS).flatMap(([kind, list]) => list.filter((it) => it.wave).map((it) => ({ kind, id: it.id, name: it.name, wave: it.wave }))).sort((a, b) => a.wave - b.wave);
/** Milestone items unlocked by going from `before` to `after` waves cleared. */
export const waveUnlocks = (before, after) => WAVE_REWARDS.filter((r) => r.wave > before && r.wave <= after);
/**
 * Is this item unlocked for someone at `level` who has cleared `cleared` waves and owns `owned`: looks bought with
 * coins or given as a gift (their ids, or true for "anything": the match re-checks looks the lobby already checked)?
 */
export const lookUnlocked = (it, level, cleared = 0, owned = []) =>
  it.price || it.gift ? owned === true || (Array.isArray(owned) && owned.includes(it.id)) : it.level <= level && (it.wave ?? 0) <= cleared;

/** Everything sold in the coin shop. */
export const SHOP_ITEMS = Object.entries(LOOK_KINDS).flatMap(([kind, list]) => list.filter((it) => it.price).map((it) => ({ kind, id: it.id, name: it.name, price: it.price })));
export const shopItem = (id) => SHOP_ITEMS.find((it) => it.id === id) ?? null;
/** Every look by its id: {kind, id, name, …}. */
const BY_ID = new Map(Object.entries(LOOK_KINDS).flatMap(([kind, list]) => list.map((it) => [it.id, { kind, ...it }])));
export const lookItem = (id) => BY_ID.get(id) ?? null;
/** Can this be on somebody's list of owned looks (bought or given)? */
export const ownable = (id) => !!(BY_ID.get(id)?.price || BY_ID.get(id)?.gift);

/** Keeps only items that exist and are unlocked; anything else falls back to the default. */
export function sanitizeLook(look, level, cleared = 0, owned = []) {
  const out = { ...DEFAULT_LOOK };
  if (!look || typeof look !== 'object') return out;
  for (const [kind, list] of Object.entries(LOOK_KINDS)) {
    const it = list.find((x) => x.id === look[kind]);
    if (it && lookUnlocked(it, level, cleared, owned)) out[kind] = it.id;
  }
  return out;
}
export const colorValue = (id) => COLORS.find((c) => c.id === id)?.value ?? null;
