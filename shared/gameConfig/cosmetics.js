import { SEASON_LOOKS, MONTHS } from './seasons.js';

/**
 * Unlockable looks, earned by playing (profile level). Everybody can use the level-1 items.
 * The server checks the level before it accepts a look, so these cannot be unlocked by editing the client.
 */
// Profile levels get slower and slower: level 2 at 350 xp, 5 at 5,600, 10 at 28,350, 20 at 126,350.
export const XP_PER_LEVEL_SQ = 350;
export const levelForXp = (xp) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / XP_PER_LEVEL_SQ));
export const xpForLevel = (level) => XP_PER_LEVEL_SQ * (Math.max(1, level) - 1) ** 2;

/** A look from the reward track of its month (see seasons.js): given by the server, never sold. */
const seasonal = (it) => {
  const { month, season } = SEASON_LOOKS.get(it.id);
  return { ...it, level: 1, season: month, gift: `${season}: reward of the ${MONTHS[month]} season`, short: MONTHS[month].slice(0, 3) };
};

export const HATS = [
  { id: 'none', name: 'No hat', level: 1 },
  { id: 'cap', name: 'Cap', level: 2 },
  { id: 'bandana', name: 'Bandana', level: 4 },
  { id: 'headphones', name: 'Headphones', level: 6 },
  { id: 'helmet', name: 'Army Helmet', level: 8 },
  { id: 'pilot_cap', name: 'Pilot Cap', level: 10 },
  { id: 'cowboy', name: 'Cowboy Hat', level: 11 },
  { id: 'viking', name: 'Viking Helmet', level: 14 },
  { id: 'propeller_cap', name: 'Propeller Cap', level: 15 },
  { id: 'crown', name: 'Crown', level: 18 },
  { id: 'traffic_cone', name: 'Traffic Cone', level: 21 },
  { id: 'knight_helmet', name: 'Knight Helmet', level: 25 },
  { id: 'space_helmet', name: 'Space Helmet', level: 28 },
  { id: 'fire_crown', name: 'Fire Crown', level: 30 },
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
  // seasons: one a month
  ...[
    { id: 'frost_crown', name: 'Frost Crown' }, { id: 'heart_band', name: 'Heart Boppers' }, { id: 'lucky_hat', name: 'Lucky Hat' }, { id: 'bunny_ears', name: 'Bunny Ears' },
    { id: 'flower_crown', name: 'Flower Crown' }, { id: 'straw_hat', name: 'Straw Hat' }, { id: 'captain_hat', name: "Captain's Hat" }, { id: 'snorkel', name: 'Diving Mask' },
    { id: 'grad_cap', name: 'Graduation Cap' }, { id: 'pumpkin_head', name: 'Pumpkin Head' }, { id: 'fox_hat', name: 'Fox Hat' }, { id: 'santa_hat', name: 'Santa Hat' },
  ].map(seasonal),
];
export const COLORS = [
  { id: 'auto', name: 'Auto', level: 1, value: null },
  { id: 'teal', name: 'Teal', level: 3, value: '#2ec4b6' },
  { id: 'pink', name: 'Bubblegum', level: 5, value: '#ff6fae' },
  { id: 'lime', name: 'Lime', level: 7, value: '#b5e550' },
  { id: 'navy', name: 'Navy', level: 9, value: '#3d5afe' },
  { id: 'white', name: 'Snow', level: 12, value: '#eef2f7' },
  { id: 'black', name: 'Shadow', level: 16, value: '#3a3f4b' },
  { id: 'plum', name: 'Plum', level: 17, value: '#93306f' },
  { id: 'pine', name: 'Pine', level: 22, value: '#1f6b4a' },
  { id: 'chocolate', name: 'Chocolate', level: 24, value: '#7a4a2e' },
  { id: 'chrome', name: 'Chrome', level: 26, value: '#9fb0c6' },
  { id: 'midnight', name: 'Midnight', level: 29, value: '#25306b' },
  { id: 'ember', name: 'Ember', level: 1, wave: 15, value: '#ff7a2a' },
  { id: 'storm', name: 'Storm', level: 1, wave: 30, value: '#4fc3ff' },
  { id: 'coral', name: 'Coral', level: 1, price: 120, value: '#ff7f6e' },
  { id: 'violet', name: 'Violet', level: 1, price: 120, value: '#9b5de5' },
  { id: 'mint_ice', name: 'Mint Ice', level: 1, price: 200, value: '#7fffd4' },
  ...[
    { id: 'glacier', name: 'Glacier', value: '#a9dfff' }, { id: 'crimson', name: 'Crimson', value: '#c2184b' }, { id: 'clover', name: 'Clover', value: '#2f9e44' }, { id: 'lilac', name: 'Lilac', value: '#c9a7ff' },
    { id: 'blossom', name: 'Blossom', value: '#ffb7d5' }, { id: 'sandy', name: 'Sandy Beach', value: '#e6c58f' }, { id: 'regatta', name: 'Regatta', value: '#0f86c9' }, { id: 'abyss', name: 'Abyss', value: '#0d6b73' },
    { id: 'pencil', name: 'Pencil Yellow', value: '#f6c026' }, { id: 'witching', name: 'Witching Hour', value: '#5f2f9a' }, { id: 'maple', name: 'Maple', value: '#b5471f' }, { id: 'candy_red', name: 'Candy Red', value: '#e0243a' },
  ].map(seasonal),
];
export const SKINS = [
  { id: 'none', name: 'Standard', level: 1 },
  { id: 'camo', name: 'Camo', level: 7 },
  { id: 'neon', name: 'Neon', level: 12 },
  { id: 'slime', name: 'Slime', level: 13 },
  { id: 'circuit', name: 'Circuit', level: 19 },
  { id: 'gold', name: 'Gold', level: 20 },
  { id: 'galaxy', name: 'Galaxy', level: 23 },
  { id: 'dragon', name: 'Dragon Scales', level: 27 },
  { id: 'diamond', name: 'Diamond', level: 30 },
  { id: 'bone', name: 'Bone', level: 1, wave: 25 },
  { id: 'inferno', name: 'Inferno', level: 1, wave: 50 },
  { id: 'tiger', name: 'Tiger', level: 1, price: 350 },
  { id: 'frost_skin', name: 'Frost', level: 1, price: 500 },
  ...[
    { id: 'icicle', name: 'Icicle' }, { id: 'heartbreaker', name: 'Heartbreaker' }, { id: 'four_leaf', name: 'Four-Leaf' }, { id: 'eggshell', name: 'Eggshell' }, { id: 'petals', name: 'Petals' }, { id: 'beach_towel', name: 'Beach Towel' },
    { id: 'sailor', name: 'Sailor' }, { id: 'shark', name: 'Shark' }, { id: 'notebook', name: 'Notebook' }, { id: 'cobweb', name: 'Cobweb' }, { id: 'leaf_fall', name: 'Leaf Fall' }, { id: 'candy_cane', name: 'Candy Cane' },
  ].map(seasonal),
];
/**
 * Pets: a dog or a drone (`body`) in its own colours. They all help the same way (see pets.js), so which one you
 * take is a matter of taste. None is free: reach its level, then buy it with coins (or earn one of the rewards).
 */
export const PETS = [
  { id: 'none', name: 'No pet', level: 1 },
  { id: 'dog', name: 'Rusty', level: 3, price: 100, body: 'dog', coat: { hair: '#d08a45', skin: '#fff1dc', cloth: '#e5404b' } },
  { id: 'dog_choco', name: 'Choco', level: 3, price: 150, body: 'dog', coat: { hair: '#7a4d33', skin: '#d9ab7c', cloth: '#3ea6ff' } },
  { id: 'drone', name: 'Buzz', level: 5, price: 300, body: 'drone', coat: { hair: '#e9f0f8', skin: '#8fa3bd', cloth: '#ffb52e' } },
  { id: 'dog_shadow', name: 'Shadow', level: 8, price: 500, body: 'dog', coat: { hair: '#3a404e', skin: '#a9825c', cloth: '#ffc233' } },
  { id: 'drone_neon', name: 'Neon', level: 12, price: 800, body: 'drone', coat: { hair: '#2a2f5c', skin: '#ff3fd2', cloth: '#1fd0ff' } },
  { id: 'drone_night', name: 'Night Eye', level: 16, price: 1200, body: 'drone', coat: { hair: '#434b5e', skin: '#232835', cloth: '#ff4d5e' } },
  { id: 'drone_gold', name: 'Goldie', level: 20, price: 2000, body: 'drone', coat: { hair: '#f7c848', skin: '#a8742a', cloth: '#fff1b8' } },
  { id: 'dog_ghost', name: 'Spooky', level: 24, price: 2600, body: 'dog', coat: { hair: '#c4d6ff', skin: '#f3f7ff', cloth: '#7a5cff' } },
  { id: 'drone_star', name: 'Stardust', level: 28, price: 3500, body: 'drone', coat: { hair: '#4a36a8', skin: '#ffd34a', cloth: '#ff7be0' } },
  { id: 'dog_undead', name: 'Undead Pup', level: 1, wave: 20, body: 'dog', coat: { hair: '#8fbf5a', skin: '#d5e3a8', cloth: '#7a4fd0' } },
  ...[
    { id: 'dog_husky', name: 'Husky', body: 'dog', coat: { hair: '#6f7f96', skin: '#f4f8ff', cloth: '#4fb6f2' } },
    { id: 'drone_love', name: 'Love Drone', body: 'drone', coat: { hair: '#ff86ad', skin: '#ffe3ec', cloth: '#e0243a' } },
    { id: 'dog_setter', name: 'Red Setter', body: 'dog', coat: { hair: '#a4431f', skin: '#d98a54', cloth: '#2f9e44' } },
    { id: 'drone_egg', name: 'Egg Drone', body: 'drone', coat: { hair: '#bfe8ff', skin: '#ffd9ec', cloth: '#ffe58a' } },
    { id: 'drone_bee', name: 'Bumblebee', body: 'drone', coat: { hair: '#ffcb2b', skin: '#2b2a33', cloth: '#e9f6ff' } },
    { id: 'dog_golden', name: 'Golden Retriever', body: 'dog', coat: { hair: '#e8b765', skin: '#fff0cf', cloth: '#19b3a6' } },
    { id: 'drone_lifeguard', name: 'Lifeguard', body: 'drone', coat: { hair: '#f04438', skin: '#fff6ee', cloth: '#fff6ee' } },
    { id: 'drone_shark', name: 'Shark Drone', body: 'drone', coat: { hair: '#5f7f98', skin: '#eef5fa', cloth: '#2c4a63' } },
    { id: 'dog_corgi', name: 'Corgi', body: 'dog', coat: { hair: '#e39a4c', skin: '#ffffff', cloth: '#5a63d8' } },
    { id: 'drone_pumpkin', name: 'Pumpkin Drone', body: 'drone', coat: { hair: '#ff8a1f', skin: '#5f2f9a', cloth: '#35b04a' } },
    { id: 'dog_fox', name: 'Fox', body: 'dog', coat: { hair: '#e8641b', skin: '#fff4e6', cloth: '#3a404e' } },
    { id: 'drone_gift', name: 'Gift Drone', body: 'drone', coat: { hair: '#d8232f', skin: '#ffd34a', cloth: '#1f8a4c' } },
  ].map(seasonal),
];
export const LOOK_KINDS = { hat: HATS, color: COLORS, skin: SKINS, pet: PETS };

/** These pets used to come with a level. Whoever had them when that ended keeps them (see ProgressTokens and AccountService). */
const PETS_BEFORE = { dog: 1, dog_choco: 4, drone: 6, drone_night: 13 };
export const petsBefore = (xp) => (xp > 0 ? Object.keys(PETS_BEFORE).filter((id) => PETS_BEFORE[id] <= levelForXp(xp)) : []);

/**
 * Who you are under all that: free for everybody, and everything goes with everything. A hairdo's `for` only says
 * whom it is offered to first, and `rare` hair colours are left out when a character is made up by chance.
 */
export const GENDERS = [{ id: 'man', name: 'Male' }, { id: 'woman', name: 'Female' }];
export const TONES = [
  { id: 'porcelain', name: 'Porcelain', value: '#ffe8d6' }, { id: 'light', name: 'Light', value: '#ffd7a8' }, { id: 'peach', name: 'Peach', value: '#f3c79c' },
  { id: 'honey', name: 'Honey', value: '#e3ad7c' }, { id: 'tan', name: 'Tan', value: '#cf955f' }, { id: 'bronze', name: 'Bronze', value: '#b07848' },
  { id: 'chestnut', name: 'Chestnut', value: '#8f5c3a' }, { id: 'cocoa', name: 'Cocoa', value: '#6f4630' }, { id: 'espresso', name: 'Espresso', value: '#523528' },
];
export const HAIRS = [
  { id: 'short', name: 'Short', for: 'man' }, { id: 'spiky', name: 'Spiky', for: 'man' }, { id: 'buzz', name: 'Buzz Cut', for: 'man' }, { id: 'beard', name: 'Beard', for: 'man' },
  { id: 'long', name: 'Long', for: 'woman' }, { id: 'ponytail', name: 'Ponytail', for: 'woman' }, { id: 'bun', name: 'Bun', for: 'woman' }, { id: 'bob', name: 'Bob', for: 'woman' }, { id: 'pigtails', name: 'Pigtails', for: 'woman' },
  { id: 'curly', name: 'Curly' }, { id: 'beanie', name: 'Beanie' }, { id: 'bald', name: 'Bald', for: 'man', rare: true },
];
export const DYES = [
  { id: 'black', name: 'Black', value: '#34343f' }, { id: 'dark_brown', name: 'Dark Brown', value: '#523829' }, { id: 'brown', name: 'Brown', value: '#7a5232' }, { id: 'auburn', name: 'Auburn', value: '#99452a' },
  { id: 'ginger', name: 'Ginger', value: '#d3702f' }, { id: 'blond', name: 'Blond', value: '#e0b04a' }, { id: 'platinum', name: 'Platinum', value: '#f2e3b8' }, { id: 'silver', name: 'Silver', value: '#a9b1bd', rare: true },
  { id: 'cherry', name: 'Cherry', value: '#c9283c', rare: true }, { id: 'candy', name: 'Candy Pink', value: '#ff7fb5', rare: true }, { id: 'grape', name: 'Grape', value: '#7a5ab0', rare: true }, { id: 'ocean', name: 'Ocean', value: '#2f8fc8', rare: true },
];
export const BODY_KINDS = { gender: GENDERS, tone: TONES, hair: HAIRS, dye: DYES };
export const toneValue = (id) => TONES.find((t) => t.id === id)?.value ?? null;
export const dyeValue = (id) => DYES.find((d) => d.id === id)?.value ?? null;
/** The hairdos that go best with a gender come first. */
export const hairsFor = (gender) => [...HAIRS].sort((a, b) => ((b.for ?? gender) === gender) - ((a.for ?? gender) === gender));

/** The body part of a look: only what exists. Whoever never chose (or plays an old version of the game) has none of it. */
export function bodyOf(look) {
  const out = {};
  for (const [kind, list] of Object.entries(BODY_KINDS)) if (list.some((x) => x.id === look?.[kind])) out[kind] = look[kind];
  return out;
}

/** A character made up by chance (`rand`: 0..1), keeping what `body` already says. */
export function randomBody(rand = Math.random, body = {}) {
  const any = (list) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))].id;
  const gender = body.gender ?? any(GENDERS);
  return {
    gender, tone: any(TONES), hair: any(HAIRS.filter((h) => !h.rare && (h.for ?? gender) === gender)), dye: any(DYES.filter((d) => !d.rare)), ...body,
  };
}
export const DEFAULT_LOOK = Object.freeze({ hat: 'none', color: 'auto', skin: 'none', pet: 'none' });

/** Every item you simply get at exactly `level` (used for "new unlock" messages). */
export function unlocksAt(level) {
  const out = [];
  for (const [kind, list] of Object.entries(LOOK_KINDS)) for (const it of list) if (it.level === level && !it.wave && !it.gift && !it.price) out.push({ kind, id: it.id, name: it.name });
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

/** Is this look worth showing in a list: season looks only while they can be earned, or once you have them. */
export const lookShown = (it, month, owned = []) => it.season === undefined || it.season === month || owned.includes(it.id);

/** Everything sold in the coin shop, some of it only from a level on. */
export const SHOP_ITEMS = Object.entries(LOOK_KINDS).flatMap(([kind, list]) => list.filter((it) => it.price).map((it) => ({ kind, id: it.id, name: it.name, price: it.price, level: it.level })));
/** What you can buy from exactly `level` on. */
export const shopAt = (level) => (level > 1 ? SHOP_ITEMS.filter((it) => it.level === level) : []);
export const shopItem = (id) => SHOP_ITEMS.find((it) => it.id === id) ?? null;
/** Every look by its id: {kind, id, name, …}. */
const BY_ID = new Map(Object.entries(LOOK_KINDS).flatMap(([kind, list]) => list.map((it) => [it.id, { kind, ...it }])));
export const lookItem = (id) => BY_ID.get(id) ?? null;
/** Can this be on somebody's list of owned looks (bought or given)? */
export const ownable = (id) => !!(BY_ID.get(id)?.price || BY_ID.get(id)?.gift);

/** Keeps only items that exist and are unlocked; anything else falls back to the default (and a body nobody chose stays unknown). */
export function sanitizeLook(look, level, cleared = 0, owned = []) {
  const out = { ...DEFAULT_LOOK };
  if (!look || typeof look !== 'object') return out;
  for (const [kind, list] of Object.entries(LOOK_KINDS)) {
    const it = list.find((x) => x.id === look[kind]);
    if (it && lookUnlocked(it, level, cleared, owned)) out[kind] = it.id;
  }
  return Object.assign(out, bodyOf(look));
}
export const colorValue = (id) => COLORS.find((c) => c.id === id)?.value ?? null;
export const petInfo = (id) => PETS.find((p) => p.id === id && p.body) ?? null;
