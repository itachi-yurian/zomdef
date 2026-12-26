import { BOSS_VARIANTS } from '@zd/shared';

/** Facts about the baked art that the renderer, the effects and the menus share. */

export const NAME_FONT = '"Lilita One", "Trebuchet MS", system-ui, sans-serif'; // what is written in the world
export const INK = '#1d2b3a';

// The sprites are 3D models seen from 50° above the horizon: how much of a height / a depth shows on screen.
export const SEEN_HEIGHT = 0.643;
export const SEEN_DEPTH = 0.766;
/** People are drawn this much bigger than they were modelled, so that you see them well on a phone. Only their looks: what hits them is as small as ever. */
export const BIG = 1.2;
/** Guns are held this far above the ground (screen units): bullets and hits are drawn that much higher than they fly. */
export const LIFT = 12 * BIG;

/** How many different looks each creature has, and the distance one walk cycle covers (world units). */
export const LOOKS = {
  walker: { looks: 4, step: 27 }, runner: { looks: 3, step: 46 }, brute: { looks: 2, step: 34 }, exploder: { looks: 2, step: 29 },
  boss: { looks: 7, step: 58 }, crawler: { looks: 2, step: 38 }, shielder: { looks: 2, step: 26 }, splitter: { looks: 2, step: 29 },
  spitter: { looks: 2, step: 28 }, screamer: { looks: 2, step: 27 }, leaper: { looks: 2, step: 40 }, raider: { looks: 3, step: 33 },
  freezer: { looks: 2, step: 27 }, digger: { looks: 2, step: 28 }, toxic: { looks: 2, step: 27 },
  drowned: { looks: 2, step: 27 }, cinder: { looks: 2, step: 27 },
};
/** Height of a creature's head above its feet on screen (health bars go above it). */
export const TALL = {
  walker: 36, runner: 34, brute: 50, exploder: 38, boss: 84, crawler: 20, shielder: 38, splitter: 42, spitter: 36, screamer: 40, leaper: 28, raider: 38, freezer: 40, digger: 38, toxic: 38, drowned: 38, cinder: 38,
};
const BOSS_TALL = [88, 84, 78, 88, 90, 88, 84];
export const tallness = (type, look) => (type === 'boss' ? BOSS_TALL[look] ?? 84 : TALL[type] ?? 36);

/** Goo colour of a creature (bosses use their tint). */
const GOO = {
  walker: '#7cc04a', runner: '#a3b83a', brute: '#8f55c4', exploder: '#ff8a2e', crawler: '#93b548', shielder: '#74ad5a',
  splitter: '#c765cf', spitter: '#9be04a', screamer: '#a9bd84', leaper: '#4fb8a4', raider: '#d8323c', freezer: '#7fc8ee', digger: '#c98f52', toxic: '#b9e03a',
  drowned: '#7fa06a', cinder: '#ff8a2e',
};
const BOSS_GOO = ['#9a4fd0', '#d8432e', '#58c04a', '#a88455', '#ff8a2a', '#d8cfb4', '#5a8cf0'];
export function gooColor(type, look = 0) {
  return type === 'boss' ? BOSS_GOO[look % BOSS_VARIANTS.length] ?? '#c0392b' : GOO[type] ?? GOO.walker;
}

/** Hats that press the hair flat (the rest sit on top of it). */
export const FULL_HATS = new Set(['helmet', 'viking', 'miner', 'cowboy', 'chef_hat', 'pirate_hat', 'wizard_hat', 'cap', 'bandana',
  'cadet', 'lucky_hat', 'straw_hat', 'captain_hat', 'grad_cap', 'pumpkin_head', 'fox_hat', 'santa_hat',
  'pilot_cap', 'propeller_cap', 'traffic_cone', 'knight_helmet', 'space_helmet',
  'top_hat', 'cactus', 'ninja_hood', 'jester', 'shark_hat', 'gladiator', 'samurai', 'dragon_helm']);
const FLAT = new Set(['short', 'ponytail', 'long', 'bob', 'pigtails', 'curly', 'beard']); // hairdos of which something of their own shows below such a hat
/** The sprite of a hairdo, or of what is left of it below a hat that presses it flat. '' = nothing to draw. */
export function hairSprite(style, flat) {
  if (style === 'bald') return '';
  return !flat || style === 'buzz' ? style : FLAT.has(style) ? `${style}_under` : 'short_under';
}

/** Weapon skins: colours for metal, wood and blade parts, plus the one or two colours of a pattern printed over them. */
export const WSKINS = {
  camo: { metal: '#5f7d46', wood: '#7d6a45', blade: '#93a56c', dot: '#2f4226', print: 'camo' },
  neon: { metal: '#1fd0ff', wood: '#ff3fd2', blade: '#b6ff3a', dot: '#ffffff', print: 'lines' },
  slime: { metal: '#47354f', wood: '#2c2436', blade: '#a4ff4d', dot: '#8df03a', dot2: '#e2ff9a', print: 'bubbles' },
  circuit: { metal: '#12695a', wood: '#1d3340', blade: '#b9ffe6', dot: '#63f5b0', dot2: '#ffd84a', print: 'circuit' },
  gold: { metal: '#f7c848', wood: '#a8742a', blade: '#ffdf82', dot: '#fff6cf', print: 'none' },
  galaxy: { metal: '#43318c', wood: '#1d1748', blade: '#b9a0ff', dot: '#ffffff', dot2: '#ff8fe4', print: 'stars' },
  dragon: { metal: '#d23a2c', wood: '#3b2622', blade: '#ffcf70', dot: '#8c1d22', dot2: '#ff8a3c', print: 'scales' },
  diamond: { metal: '#bfe9ff', wood: '#7fa8e0', blade: '#ffffff', dot: '#ffffff', dot2: '#86cdf6', print: 'facets' },
  bone: { metal: '#ece5d2', wood: '#8a7a5e', blade: '#f8f3e6', dot: '#b5a78a', print: 'cracks' },
  inferno: { metal: '#4a2f2a', wood: '#d2480f', blade: '#ff8a2a', dot: '#ffb23a', print: 'flames' },
  tiger: { metal: '#f59231', wood: '#4a3524', blade: '#ffb851', dot: '#241a14', print: 'stripes' },
  frost_skin: { metal: '#a9e4ff', wood: '#5aa9e6', blade: '#e4f8ff', dot: '#ffffff', print: 'cracks' },
  // on the way to level 100
  hazard: { metal: '#ffd21f', wood: '#33363d', blade: '#ffe26b', dot: '#22252b', print: 'hazard' },
  bubblegum: { metal: '#ff8fc7', wood: '#8f5fd6', blade: '#ffd3ea', dot: '#ffc9e4', dot2: '#ffffff', print: 'bubbles' },
  denim: { metal: '#4a72a8', wood: '#8a5a32', blade: '#b9cee6', dot: '#e8a13c', dot2: '#3a5c8c', print: 'stitches' },
  zebra: { metal: '#f4f2ea', wood: '#2b2b30', blade: '#ffffff', dot: '#26262b', print: 'stripes' },
  emerald: { metal: '#1f9e5c', wood: '#6b4a26', blade: '#a8f5c4', dot: '#6ff0a6', dot2: '#0f7042', print: 'facets' },
  graffiti: { metal: '#3c4250', wood: '#23262e', blade: '#d8dde6', dot: '#ff3f8e', dot2: '#2ee6c5', print: 'splats' },
  mecha: { metal: '#eef1f5', wood: '#2f4d8f', blade: '#d8e8ff', dot: '#ff4b3e', dot2: '#f3b71c', print: 'plates' },
  ruby: { metal: '#c71f3a', wood: '#4a2a20', blade: '#ffc2cc', dot: '#ff6d80', dot2: '#8f0f28', print: 'facets' },
  thunder: { metal: '#2c3f7d', wood: '#1a2347', blade: '#d5e4ff', dot: '#ffe14a', dot2: '#8fd0ff', print: 'bolts' },
  mummy: { metal: '#e9dcb8', wood: '#6b5a3e', blade: '#f3ead0', dot: '#b59a68', dot2: '#8c744a', print: 'wraps' },
  skulls: { metal: '#2e2b38', wood: '#1d1b25', blade: '#dcd8e8', dot: '#f3efe2', dot2: '#2e2b38', print: 'skulls' },
  phoenix: { metal: '#ff7a1c', wood: '#8a1f1c', blade: '#ffd76a', dot: '#ffd23f', dot2: '#d8291c', print: 'feathers' },
  void: { metal: '#1a1430', wood: '#0f0b1e', blade: '#c79bff', dot: '#a24dff', dot2: '#4be0ff', print: 'swirl' },
  hologram: { metal: '#a6f3ff', wood: '#c79bff', blade: '#ffffff', dot: '#ff9be8', dot2: '#fff3a6', print: 'rainbow' },
  legend: { metal: '#ffd257', wood: '#5a2b9c', blade: '#fff4cc', dot: '#7a3fd0', dot2: '#ffffff', print: 'laurel' },
  // seasons
  snowfall: { metal: '#3f6fb0', wood: '#274368', blade: '#dff1ff', dot: '#ffffff', dot2: '#bfe2ff', print: 'flakes' },
  love_letter: { metal: '#fff1f1', wood: '#c23a5e', blade: '#ffffff', dot: '#e23355', dot2: '#f7b2c1', print: 'letters' },
  rainbow_end: { metal: '#fff3c9', wood: '#2f8f4a', blade: '#ffffff', dot: '#ff6a4d', dot2: '#38a8f0', print: 'arcs' },
  spring_meadow: { metal: '#a6db7a', wood: '#8a5a33', blade: '#eaffd6', dot: '#ffffff', dot2: '#ffd23c', print: 'flowers' },
  honeycomb: { metal: '#ffc22e', wood: '#7a4a1a', blade: '#fff0b8', dot: '#c67a10', dot2: '#ffe28a', print: 'hexes' },
  watermelon: { metal: '#f2505f', wood: '#2f8f3f', blade: '#ffd3d6', dot: '#2a1a1c', print: 'seeds' },
  fireworks: { metal: '#1d2a5c', wood: '#3a1f4d', blade: '#dfe8ff', dot: '#ffd23c', dot2: '#ff5a7a', print: 'bursts' },
  coral_reef: { metal: '#1f9fb5', wood: '#d9874a', blade: '#d6fbff', dot: '#ff7f6b', dot2: '#ffd98a', print: 'corals' },
  chalkboard: { metal: '#2f5a48', wood: '#8a5f35', blade: '#cfe3d8', dot: '#f2f5ee', dot2: '#ffe28a', print: 'scribbles' },
  candy_corn: { metal: '#ff9a1f', wood: '#5b2d82', blade: '#fff6df', dot: '#fff6df', dot2: '#ffd43a', print: 'corn' },
  harvest: { metal: '#b0592a', wood: '#5c3a22', blade: '#f0c98a', dot: '#7a2f1c', dot2: '#f0b040', print: 'plaid' },
  gingerbread: { metal: '#a8662c', wood: '#7a4419', blade: '#ffe9cf', dot: '#fff7ec', dot2: '#e2324a', print: 'icing' },
  icicle: { metal: '#6fabe2', wood: '#35548c', blade: '#cdeeff', dot: '#f3fcff', print: 'ice' },
  heartbreaker: { metal: '#ff9dbd', wood: '#8e2347', blade: '#ffdbe6', dot: '#dd1f3c', print: 'hearts' },
  four_leaf: { metal: '#d6edbb', wood: '#8a5a2e', blade: '#f0ffdc', dot: '#2a9440', print: 'clovers' },
  eggshell: { metal: '#fff0d6', wood: '#a98ada', blade: '#fff8ea', dot: '#ff86b6', dot2: '#5cbcf0', print: 'dots' },
  petals: { metal: '#7cc48a', wood: '#7a5a3a', blade: '#dff3dc', dot: '#ffb0d3', dot2: '#ffd23c', print: 'flowers' },
  beach_towel: { metal: '#ffe7bd', wood: '#c08244', blade: '#fff2d8', dot: '#ff6f4d', dot2: '#18a9ba', print: 'bands' },
  sailor: { metal: '#f0f5fb', wood: '#1f3d6e', blade: '#ffffff', dot: '#2456a0', dot2: '#e0353f', print: 'bands' },
  shark: { metal: '#6f8ea6', wood: '#2d4558', blade: '#f4f8fb', dot: '#1d3344', print: 'gills' },
  notebook: { metal: '#fbfaf3', wood: '#2f3e5c', blade: '#ffffff', dot: '#7fb0e8', dot2: '#ff5c5c', print: 'grid' },
  cobweb: { metal: '#4b3a66', wood: '#ff8a1f', blade: '#a795cc', dot: '#f1ecfa', print: 'web' },
  leaf_fall: { metal: '#6e4227', wood: '#4e6b3a', blade: '#c98d4a', dot: '#ff8226', dot2: '#ffc93c', print: 'leaves' },
  candy_cane: { metal: '#fff4f2', wood: '#1f8a4c', blade: '#fff4f2', dot: '#dd1f33', dot2: '#dd1f33', print: 'bands' },
};

/** Guns are drawn in 32 directions with one pose; everything swung or thrown has 16 directions with several. */
export const GUNS = new Set(['pistol', 'smg', 'shotgun', 'assault_rifle', 'sniper_rifle', 'crossbow', 'flamethrower', 'rocket_launcher']);
const SWING_FRAMES = { grenade: 4 };
export const swingFrames = (weapon) => SWING_FRAMES[weapon] ?? 6;

/** Muzzle of each gun in body space: to the side, forward, up (and of a raider's: those are smaller than you). */
const MUZZLE = {
  pistol: [0.6, 24.4, 19.5], smg: [1.6, 24.2, 19], shotgun: [1.8, 27.6, 19.4], assault_rifle: [1.6, 30.5, 19.3], sniper_rifle: [1.6, 36.2, 19.8],
  crossbow: [1.4, 24.7, 20.3], flamethrower: [2.4, 30.7, 19], rocket_launcher: [6.4, 30, 24.7], raider: [1.6, 22.4, 18.6],
};
/** Muzzle flash per gun: sprite and size. */
export const FLASH = {
  pistol: ['muzzle_small', 1.1], smg: ['muzzle_small', 1.05], shotgun: ['muzzle_wide', 1.35], assault_rifle: ['muzzle_long', 1.1], sniper_rifle: ['muzzle_long', 1.5], raider: ['muzzle_small', 0.95],
  basic_turret: ['muzzle_small', 1.15], machine_gun_turret: ['muzzle_long', 0.95], sniper_turret: ['muzzle_long', 1.45],
};

const out = { x: 0, y: 0 };
/**
 * Where a point of a body (side, forward, up) that faces the on-screen angle `a` appears relative to its feet.
 * Directions on the left are mirrored sprites, so they mirror the point too. Returns a shared object.
 */
export function bodyPoint(a, s, f, u) {
  const flip = Math.cos(a) < -1e-6, c = Math.abs(Math.cos(a)), t = Math.atan2(c, Math.sin(a) / SEEN_DEPTH);
  const X = s * Math.cos(t) + f * Math.sin(t), Y = s * Math.sin(t) - f * Math.cos(t);
  out.x = flip ? -X : X;
  out.y = -(Y * SEEN_DEPTH + u * SEEN_HEIGHT);
  return out;
}

/** Muzzle position relative to the shooter's feet, on screen. `big`: how big they are drawn. */
export function muzzleAt(weapon, a, big = weapon === 'raider' ? 1 : BIG) {
  const m = MUZZLE[weapon];
  if (!m) { out.x = Math.cos(a) * 20 * big; out.y = Math.sin(a) * 20 * big - LIFT; return out; }
  return bodyPoint(a, m[0] * big, m[1] * big, m[2] * big);
}

/** End of each turret's barrel, from the pivot of its head: forward and up. */
export const TURRET_BARREL = { basic_turret: [27.6, 11.4], machine_gun_turret: [27, 11.8], sniper_turret: [39.4, 10.6], flame_turret: [28.4, 11] };
export const TURRET_PIVOT = 9; // the head sprite's anchor sits this far above the footprint's centre
