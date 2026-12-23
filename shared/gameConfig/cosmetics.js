import { seasonal } from './seasons.js';
import { EMOTES } from './emotes.js';

/**
 * Unlockable looks, earned by playing (profile level). Everybody can use the level-1 items.
 * The server checks the level before it accepts a look, so these cannot be unlocked by editing the client.
 */
// Levels get slower and slower up to 30 (level 2 at 350 xp, 5 at 5,600, 10 at 28,350, 20 at 126,350, 30 at 294,350).
// From there on every level is the same way again: about an hour of playing.
export const XP_PER_LEVEL_SQ = 350, STEADY_LEVEL = 30, XP_PER_STEADY_LEVEL = 10000;
const STEADY_XP = XP_PER_LEVEL_SQ * (STEADY_LEVEL - 1) ** 2;
export const levelForXp = (xp) => (xp >= STEADY_XP ? STEADY_LEVEL + Math.floor((xp - STEADY_XP) / XP_PER_STEADY_LEVEL) : 1 + Math.floor(Math.sqrt(Math.max(0, xp) / XP_PER_LEVEL_SQ)));
export const xpForLevel = (level) => XP_PER_LEVEL_SQ * (Math.max(1, Math.min(STEADY_LEVEL, level)) - 1) ** 2 + Math.max(0, level - STEADY_LEVEL) * XP_PER_STEADY_LEVEL;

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
  { id: 'top_hat', name: 'Top Hat', level: 35 },
  { id: 'cat_ears', name: 'Cat Ears', level: 42 },
  { id: 'cactus', name: 'Cactus', level: 47 },
  { id: 'ninja_hood', name: 'Ninja Hood', level: 53 },
  { id: 'jester', name: 'Jester Hat', level: 58 },
  { id: 'shark_hat', name: 'Shark Hat', level: 65 },
  { id: 'gladiator', name: 'Gladiator Helmet', level: 72 },
  { id: 'ufo', name: 'UFO', level: 78 },
  { id: 'samurai', name: 'Samurai Helmet', level: 84 },
  { id: 'disco_ball', name: 'Disco Ball', level: 91 },
  { id: 'dragon_helm', name: 'Dragon Helmet', level: 97 },
  { id: 'legend_crown', name: "Legend's Crown", level: 100 },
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
/** Shirts: one colour (`value`), and from level 31 on some with a pattern: what is printed on it, in one or two more colours. */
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
  { id: 'lumberjack', name: 'Lumberjack', level: 32, value: '#c8372f', print: 'plaid', dot: '#3a1a1c', dot2: '#f0705a' },
  { id: 'camo_shirt', name: 'Camo Shirt', level: 36, value: '#8a9a58', print: 'camo', dot: '#4a5c30' },
  { id: 'polka', name: 'Polka Dots', level: 41, value: '#f0508a', print: 'dots', dot: '#ffffff', dot2: '#ffffff' },
  { id: 'referee', name: 'Referee', level: 46, value: '#f4f7fb', print: 'bars', dot: '#2b303c' },
  { id: 'tropical', name: 'Tropical', level: 52, value: '#17b5ab', print: 'leaves', dot: '#0a6f5e', dot2: '#ffd84a' },
  { id: 'checkers', name: 'Checkers', level: 56, value: '#f7f4ee', print: 'checks', dot: '#2a2f3a' },
  { id: 'tiger_shirt', name: 'Tiger Stripes', level: 62, value: '#ff9a34', print: 'stripes', dot: '#2f1f16' },
  { id: 'starry_night', name: 'Starry Night', level: 66, value: '#33307c', print: 'stars', dot: '#fff0a0', dot2: '#9fd8ff' },
  { id: 'toxic_shirt', name: 'Toxic', level: 69, value: '#6a37a0', print: 'bubbles', dot: '#a4ff4d', dot2: '#eaffb8' },
  { id: 'hot_rod', name: 'Hot Rod', level: 75, value: '#30323e', print: 'flames', dot: '#ff7a1f' },
  { id: 'cyber', name: 'Cyber', level: 81, value: '#12505e', print: 'circuit', dot: '#4cf5c4', dot2: '#ffd84a' },
  { id: 'leopard', name: 'Leopard', level: 83, value: '#eab860', print: 'spots', dot: '#5c3416', dot2: '#b5742c' },
  { id: 'thunder_shirt', name: 'Thunderstorm', level: 88, value: '#33467e', print: 'bolts', dot: '#ffe14a' },
  { id: 'lava', name: 'Lava', level: 93, value: '#3a2426', print: 'cracks', dot: '#ff7a24' },
  { id: 'royal', name: 'Royal', level: 96, value: '#6c2bb0', print: 'diamonds', dot: '#ffd34a', dot2: '#fff2b8' },
  { id: 'ember', name: 'Ember', level: 1, wave: 15, value: '#ff7a2a' },
  { id: 'storm', name: 'Storm', level: 1, wave: 30, value: '#4fc3ff' },
  { id: 'coral', name: 'Coral', level: 1, price: 120, value: '#ff7f6e' },
  { id: 'violet', name: 'Violet', level: 1, price: 120, value: '#9b5de5' },
  { id: 'mint_ice', name: 'Mint Ice', level: 1, price: 200, value: '#7fffd4' },
  ...[
    { id: 'glacier', name: 'Glacier', value: '#a9dfff' }, { id: 'crimson', name: 'Crimson', value: '#c2184b' }, { id: 'clover', name: 'Clover', value: '#2f9e44' }, { id: 'lilac', name: 'Lilac', value: '#c9a7ff' },
    { id: 'blossom', name: 'Blossom', value: '#ffb7d5' }, { id: 'sandy', name: 'Sandy Beach', value: '#e6c58f' }, { id: 'regatta', name: 'Regatta', value: '#0f86c9' }, { id: 'abyss', name: 'Abyss', value: '#0d6b73' },
    { id: 'pencil', name: 'Pencil Yellow', value: '#f6c026' }, { id: 'witching', name: 'Witching Hour', value: '#5f2f9a' }, { id: 'maple', name: 'Maple', value: '#b5471f' }, { id: 'candy_red', name: 'Candy Red', value: '#e0243a' },
    { id: 'nordic_knit', name: 'Nordic Knit', value: '#2f5f9e', print: 'flakes', dot: '#ffffff' }, { id: 'sweetheart', name: 'Sweetheart', value: '#ffd9e4', print: 'hearts', dot: '#e8274b' },
    { id: 'shamrock', name: 'Shamrock Shirt', value: '#eaf7dc', print: 'clovers', dot: '#2f9e44' }, { id: 'painted_egg', name: 'Painted Egg', value: '#bfeaff', print: 'zigzag', dot: '#ff9ccb', dot2: '#ffe27a' },
    { id: 'flower_shirt', name: 'Flower Power', value: '#8fd77a', print: 'flowers', dot: '#ffffff', dot2: '#ffc233' }, { id: 'aloha', name: 'Aloha', value: '#ff7043', print: 'flowers', dot: '#ffe9a8', dot2: '#e0243a' },
    { id: 'deckhand', name: 'Deckhand', value: '#f6f9fc', print: 'hoops', dot: '#2456a0' }, { id: 'fish_scales', name: 'Fish Scales', value: '#1fa7a0', print: 'scales', dot: '#0d6b73', dot2: '#9ff0dc' },
    { id: 'school_plaid', name: 'School Plaid', value: '#3c5a9e', print: 'plaid', dot: '#1d2f5c', dot2: '#ffd04a' }, { id: 'spider_shirt', name: 'Spider Web', value: '#3a2f4c', print: 'web', dot: '#ff9a3c' },
    { id: 'flannel', name: 'Flannel', value: '#d98236', print: 'plaid', dot: '#6b3416', dot2: '#ffd9a0' }, { id: 'winter_knit', name: 'Winter Knit', value: '#d22f3c', print: 'zigzag', dot: '#ffffff', dot2: '#1f8a4c' },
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
  { id: 'hazard', name: 'Hazard', level: 34 },
  { id: 'bubblegum', name: 'Bubble Gum', level: 38 },
  { id: 'denim', name: 'Denim', level: 43 },
  { id: 'zebra', name: 'Zebra', level: 48 },
  { id: 'emerald', name: 'Emerald', level: 54 },
  { id: 'graffiti', name: 'Graffiti', level: 59 },
  { id: 'mecha', name: 'Mecha', level: 63 },
  { id: 'ruby', name: 'Ruby', level: 68 },
  { id: 'thunder', name: 'Thunder', level: 74 },
  { id: 'mummy', name: 'Mummy', level: 76 },
  { id: 'skulls', name: 'Skulls', level: 82 },
  { id: 'phoenix', name: 'Phoenix', level: 87 },
  { id: 'void', name: 'Void', level: 89 },
  { id: 'hologram', name: 'Hologram', level: 95 },
  { id: 'legend', name: 'Legend', level: 99 },
  { id: 'bone', name: 'Bone', level: 1, wave: 25 },
  { id: 'inferno', name: 'Inferno', level: 1, wave: 50 },
  { id: 'tiger', name: 'Tiger', level: 1, price: 350 },
  { id: 'frost_skin', name: 'Frost', level: 1, price: 500 },
  ...[
    { id: 'icicle', name: 'Icicle' }, { id: 'heartbreaker', name: 'Heartbreaker' }, { id: 'four_leaf', name: 'Four-Leaf' }, { id: 'eggshell', name: 'Eggshell' }, { id: 'petals', name: 'Petals' }, { id: 'beach_towel', name: 'Beach Towel' },
    { id: 'sailor', name: 'Sailor' }, { id: 'shark', name: 'Shark' }, { id: 'notebook', name: 'Notebook' }, { id: 'cobweb', name: 'Cobweb' }, { id: 'leaf_fall', name: 'Leaf Fall' }, { id: 'candy_cane', name: 'Candy Cane' },
    { id: 'snowfall', name: 'Snowfall' }, { id: 'love_letter', name: 'Love Letter' }, { id: 'rainbow_end', name: "Rainbow's End" }, { id: 'spring_meadow', name: 'Spring Meadow' }, { id: 'honeycomb', name: 'Honeycomb' }, { id: 'watermelon', name: 'Watermelon' },
    { id: 'fireworks', name: 'Fireworks' }, { id: 'coral_reef', name: 'Coral Reef' }, { id: 'chalkboard', name: 'Chalkboard' }, { id: 'candy_corn', name: 'Candy Corn' }, { id: 'harvest', name: 'Harvest' }, { id: 'gingerbread', name: 'Gingerbread' },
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
  { id: 'dog_snowball', name: 'Snowball', level: 35, price: 4000, body: 'dog', coat: { hair: '#f3f6fb', skin: '#ffd9dc', cloth: '#2ec4b6' } },
  { id: 'drone_toxin', name: 'Toxin', level: 45, price: 4500, body: 'drone', coat: { hair: '#8fe04a', skin: '#3a2a55', cloth: '#d6ff6a' } },
  { id: 'dog_magma', name: 'Magma', level: 55, price: 5000, body: 'dog', coat: { hair: '#4a3034', skin: '#ff7a24', cloth: '#ffcf4a' } },
  { id: 'drone_frostbite', name: 'Frostbite', level: 65, price: 5500, body: 'drone', coat: { hair: '#a9e4ff', skin: '#3f7fc4', cloth: '#ffffff' } },
  { id: 'dog_goldie', name: 'Golden Paw', level: 75, price: 6000, body: 'dog', coat: { hair: '#f7c53a', skin: '#fff3c4', cloth: '#7a2fd0' } },
  { id: 'drone_ruby', name: 'Ruby Eye', level: 85, price: 7000, body: 'drone', coat: { hair: '#c81f45', skin: '#ffb3c6', cloth: '#ffe14a' } },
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
    { id: 'drone_snow', name: 'Snow Globe', body: 'drone', coat: { hair: '#eaf7ff', skin: '#7fc4ee', cloth: '#3f7fe0' } },
    { id: 'dog_cupid', name: 'Cupid', body: 'dog', coat: { hair: '#ffd0dc', skin: '#fff7f9', cloth: '#e0243a' } },
    { id: 'drone_clover', name: 'Clover Copter', body: 'drone', coat: { hair: '#4fbf5a', skin: '#e4f7d8', cloth: '#ffcf3a' } },
    { id: 'dog_lamb', name: 'Lamb', body: 'dog', coat: { hair: '#fff6e6', skin: '#e9c9b4', cloth: '#c9a7ff' } },
    { id: 'dog_poppy', name: 'Poppy', body: 'dog', coat: { hair: '#c98a5a', skin: '#fff0e0', cloth: '#ff6fae' } },
    { id: 'drone_sun', name: 'Sunny', body: 'drone', coat: { hair: '#ffd23c', skin: '#ff8a3c', cloth: '#ffffff' } },
    { id: 'dog_skipper', name: 'Skipper', body: 'dog', coat: { hair: '#8c94a3', skin: '#f2f5f9', cloth: '#1f5fae' } },
    { id: 'dog_seal', name: 'Flipper', body: 'dog', coat: { hair: '#4c6f86', skin: '#bfe0ea', cloth: '#ffb52e' } },
    { id: 'drone_pencil', name: 'Sharpener', body: 'drone', coat: { hair: '#f6b826', skin: '#ffe1bd', cloth: '#ff7f9f' } },
    { id: 'dog_bones', name: 'Bones', body: 'dog', coat: { hair: '#2b2a36', skin: '#f6f1e2', cloth: '#ff8a1f' } },
    { id: 'drone_lantern', name: 'Lantern', body: 'drone', coat: { hair: '#7a4326', skin: '#ffb03a', cloth: '#ffe58a' } },
    { id: 'dog_reindeer', name: 'Reindeer Pup', body: 'dog', coat: { hair: '#8a5a36', skin: '#ead2b0', cloth: '#d8232f' } },
  ].map(seasonal),
];

/**
 * Trails: what you leave behind when you run. `bits` are the little things (pictures of the sheet fx_trail), one of
 * them every `every` units you run. `way`: 'fly' (they float up), 'fall' (they tumble to the ground), 'step' (they stay
 * on the ground, left and right like footprints) or 'stream' (a coloured band behind your feet).
 */
export const TRAILS = [
  { id: 'none', name: 'No trail', level: 1 },
  { id: 'smoke_trail', name: 'Smoke', level: 33, bits: ['puff'], way: 'fly', every: 16 },
  { id: 'slime_trail', name: 'Slime', level: 39, bits: ['slime'], way: 'step', every: 15 },
  { id: 'paw_trail', name: 'Paw Prints', level: 45, bits: ['paw'], way: 'step', every: 17 },
  { id: 'note_trail', name: 'Music', level: 49, bits: ['note', 'notes'], way: 'fly', every: 24 },
  { id: 'coin_trail', name: 'Gold Rush', level: 55, bits: ['coin'], way: 'fall', every: 24 },
  { id: 'spark_trail', name: 'Sparks', level: 61, bits: ['spark'], way: 'fall', every: 12 },
  { id: 'ghost_trail', name: 'Little Ghosts', level: 67, bits: ['ghost'], way: 'fly', every: 30 },
  { id: 'crystal_trail', name: 'Crystals', level: 73, bits: ['crystal'], way: 'step', every: 19 },
  { id: 'bolt_trail', name: 'Lightning', level: 79, bits: ['bolt'], way: 'fall', every: 21 },
  { id: 'skull_trail', name: 'Skulls', level: 85, bits: ['skull'], way: 'fall', every: 27 },
  { id: 'fire_trail', name: 'Fire', level: 92, bits: ['flame'], way: 'fly', every: 11 },
  { id: 'rainbow_trail', name: 'Rainbow', level: 98, way: 'stream', bands: ['#ff4d5e', '#ff9a3c', '#ffe14a', '#5fd36a', '#3ea6ff', '#9b5de5'] },
  ...[
    { id: 'snow_trail', name: 'Snowflakes', bits: ['flake'], way: 'fall', every: 17 }, { id: 'heart_trail', name: 'Hearts', bits: ['heart'], way: 'fly', every: 21 },
    { id: 'clover_trail', name: 'Clovers', bits: ['clover'], way: 'fall', every: 20 }, { id: 'egg_trail', name: 'Painted Eggs', bits: ['egg'], way: 'fall', every: 28 },
    { id: 'petal_trail', name: 'Petals', bits: ['petal'], way: 'fall', every: 13 }, { id: 'sun_trail', name: 'Little Suns', bits: ['sun'], way: 'fly', every: 27 },
    { id: 'splash_trail', name: 'Splash', bits: ['drop'], way: 'fall', every: 11 }, { id: 'bubble_trail', name: 'Bubbles', bits: ['bubble'], way: 'fly', every: 16 },
    { id: 'paper_trail', name: 'Paper Planes', bits: ['plane'], way: 'fly', every: 30 }, { id: 'bat_trail', name: 'Bats', bits: ['bat'], way: 'fly', every: 28 },
    { id: 'leaf_trail', name: 'Autumn Leaves', bits: ['leaf'], way: 'fall', every: 14 }, { id: 'tinsel_trail', name: 'Tinsel', bits: ['star', 'bauble'], way: 'fall', every: 18 },
  ].map(seasonal),
];

/** Names: the colours your name is written in (from its top to its bottom). `shine`: a light runs through it, `flow`: the colours run along it. */
export const NAMES = [
  { id: 'none', name: 'Plain name', level: 1 },
  { id: 'name_sky', name: 'Sky', level: 40, colors: ['#d8f1ff', '#4fb8ff'] },
  { id: 'name_lime', name: 'Lime', level: 50, colors: ['#f0ffc4', '#8fdc3a'] },
  { id: 'name_rose', name: 'Rose', level: 60, colors: ['#ffe0ec', '#ff6fa5'] },
  { id: 'name_sunset', name: 'Sunset', level: 70, colors: ['#ffe27a', '#ff6a4d'] },
  { id: 'name_neon', name: 'Neon', level: 80, colors: ['#7dfff0', '#e05cff'], shine: true },
  { id: 'name_gold', name: 'Golden', level: 90, colors: ['#fff6c9', '#f5b524'], shine: true },
  { id: 'name_legend', name: 'Legend', level: 100, colors: ['#ff7b8a', '#ffb45c', '#ffe96b', '#7fe58a', '#6fc3ff', '#c79bff'], flow: true },
  ...[
    { id: 'name_ice', name: 'Frozen', colors: ['#ffffff', '#7fd0ff'] }, { id: 'name_love', name: 'Love', colors: ['#ffd3df', '#ff3f6c'] }, { id: 'name_luck', name: 'Lucky', colors: ['#e6ffb8', '#3fbf55'] }, { id: 'name_pastel', name: 'Pastel', colors: ['#ffd6ec', '#b9a7ff'] },
    { id: 'name_bloom', name: 'Blooming', colors: ['#ffe3f1', '#ff9ac8'] }, { id: 'name_summer', name: 'Summer', colors: ['#fff3a6', '#ffb02e'] }, { id: 'name_wave', name: 'Wave', colors: ['#d5fbff', '#2fa9ee'] }, { id: 'name_deep', name: 'Deep Sea', colors: ['#c4fff2', '#1fb5ad'] },
    { id: 'name_chalk', name: 'Chalk', colors: ['#ffffff', '#ffe08a'] }, { id: 'name_spooky', name: 'Spooky', colors: ['#ffc27a', '#a55cff'] }, { id: 'name_maple', name: 'Maple', colors: ['#ffd9a0', '#f0672e'] }, { id: 'name_festive', name: 'Festive', colors: ['#ffe9e6', '#ff4a55'], shine: true },
  ].map(seasonal),
];

/** What you wear, all at the same time... */
export const LOOK_KINDS = { hat: HATS, color: COLORS, skin: SKINS, pet: PETS, trail: TRAILS, name: NAMES };
/** ...and everything there is to collect: emotes are unlocked, bought and given the same way, but nobody wears one. */
export const COLLECTION = { ...LOOK_KINDS, emote: EMOTES };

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
export const DEFAULT_LOOK = Object.freeze({ hat: 'none', color: 'auto', skin: 'none', pet: 'none', trail: 'none', name: 'none' });

/** Every item you simply get at exactly `level` (used for "new unlock" messages). */
export function unlocksAt(level) {
  const out = [];
  for (const [kind, list] of Object.entries(COLLECTION)) for (const it of list) if (it.level === level && !it.wave && !it.gift && !it.price) out.push({ kind, id: it.id, name: it.name });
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
export const SHOP_ITEMS = Object.entries(COLLECTION).flatMap(([kind, list]) => list.filter((it) => it.price).map((it) => ({ kind, id: it.id, name: it.name, price: it.price, level: it.level })));
/** What you can buy from exactly `level` on. */
export const shopAt = (level) => (level > 1 ? SHOP_ITEMS.filter((it) => it.level === level) : []);
export const shopItem = (id) => SHOP_ITEMS.find((it) => it.id === id) ?? null;
/** Every look and emote by its id: {kind, id, name, …}. */
const BY_ID = new Map(Object.entries(COLLECTION).flatMap(([kind, list]) => list.map((it) => [it.id, { kind, ...it }])));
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
/** The shirt with a pattern called `id` (null: it has one colour). */
export const printedShirt = (id) => COLORS.find((c) => c.id === id && c.print) ?? null;
export const petInfo = (id) => PETS.find((p) => p.id === id && p.body) ?? null;
export const trailInfo = (id) => TRAILS.find((t) => t.id === id && t.way) ?? null;
export const nameStyle = (id) => NAMES.find((n) => n.id === id && n.colors) ?? null;
/** Can somebody at `level` who owns `owned` play this emote? */
export const canEmote = (id, level, owned = []) => { const e = BY_ID.get(id); return e?.kind === 'emote' && lookUnlocked(e, level, 0, owned); };
