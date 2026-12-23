import { BOSS_VARIANTS } from '@zd/shared';

/** Facts about the baked art that the renderer, the effects and the menus share. */

export const INK = '#1d2b3a';

// The sprites are 3D models seen from 50° above the horizon: how much of a height / a depth shows on screen.
export const SEEN_HEIGHT = 0.643;
export const SEEN_DEPTH = 0.766;
/** Guns are held this far above the ground (screen units): bullets and hits are drawn that much higher than they fly. */
export const LIFT = 12;

/** How many different looks each creature has, and the distance one walk cycle covers (world units). */
export const LOOKS = {
  walker: { looks: 4, step: 27 }, runner: { looks: 3, step: 46 }, brute: { looks: 2, step: 34 }, exploder: { looks: 2, step: 29 },
  boss: { looks: 7, step: 58 }, crawler: { looks: 2, step: 38 }, shielder: { looks: 2, step: 26 }, splitter: { looks: 2, step: 29 },
  spitter: { looks: 2, step: 28 }, screamer: { looks: 2, step: 27 }, leaper: { looks: 2, step: 40 }, raider: { looks: 3, step: 33 },
  freezer: { looks: 2, step: 27 }, digger: { looks: 2, step: 28 }, toxic: { looks: 2, step: 27 },
};
/** Height of a creature's head above its feet on screen (health bars go above it). */
export const TALL = {
  walker: 36, runner: 34, brute: 50, exploder: 38, boss: 84, crawler: 20, shielder: 38, splitter: 42, spitter: 36, screamer: 40, leaper: 28, raider: 38, freezer: 40, digger: 38, toxic: 38,
};
const BOSS_TALL = [88, 84, 78, 88, 90, 88, 84];
export const tallness = (type, look) => (type === 'boss' ? BOSS_TALL[look] ?? 84 : TALL[type] ?? 36);

/** Goo colour of a creature (bosses use their tint). */
const GOO = {
  walker: '#7cc04a', runner: '#a3b83a', brute: '#8f55c4', exploder: '#ff8a2e', crawler: '#93b548', shielder: '#74ad5a',
  splitter: '#c765cf', spitter: '#9be04a', screamer: '#a9bd84', leaper: '#4fb8a4', raider: '#d8323c', freezer: '#7fc8ee', digger: '#c98f52', toxic: '#b9e03a',
};
const BOSS_GOO = ['#9a4fd0', '#d8432e', '#58c04a', '#a88455', '#ff8a2a', '#d8cfb4', '#5a8cf0'];
export function gooColor(type, look = 0) {
  return type === 'boss' ? BOSS_GOO[look % BOSS_VARIANTS.length] ?? '#c0392b' : GOO[type] ?? GOO.walker;
}

/** Hats that press the hair flat (the rest sit on top of it). */
export const FULL_HATS = new Set(['helmet', 'viking', 'miner', 'cowboy', 'chef_hat', 'pirate_hat', 'wizard_hat', 'cap', 'bandana',
  'cadet', 'lucky_hat', 'straw_hat', 'captain_hat', 'grad_cap', 'pumpkin_head', 'fox_hat', 'santa_hat',
  'pilot_cap', 'propeller_cap', 'traffic_cone', 'knight_helmet', 'space_helmet']);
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
  // seasons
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

/** Muzzle of each gun in body space: to the side, forward, up. */
const MUZZLE = {
  pistol: [0.6, 21.8, 18.7], smg: [1.6, 22.4, 18.6], shotgun: [1.8, 27.6, 18.9], assault_rifle: [1.6, 30, 18.8], sniper_rifle: [1.6, 38.2, 19],
  crossbow: [1.4, 23.6, 19.6], flamethrower: [2.4, 29.8, 18.6], rocket_launcher: [6.4, 30, 24.2],
};
/** Muzzle flash per gun: sprite and size. */
export const FLASH = {
  pistol: ['muzzle_small', 1], smg: ['muzzle_small', 0.95], shotgun: ['muzzle_wide', 1.25], assault_rifle: ['muzzle_long', 1], sniper_rifle: ['muzzle_long', 1.4],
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

/** Muzzle position relative to the shooter's feet, on screen. */
export function muzzleAt(weapon, a) {
  const m = MUZZLE[weapon];
  if (!m) { out.x = Math.cos(a) * 20; out.y = Math.sin(a) * 20 - LIFT; return out; }
  return bodyPoint(a, m[0], m[1], m[2]);
}

/** End of each turret's barrel, from the pivot of its head: forward and up. */
export const TURRET_BARREL = { basic_turret: [27.6, 11.4], machine_gun_turret: [27, 11.8], sniper_turret: [39.4, 10.6], flame_turret: [28.4, 11] };
export const TURRET_PIVOT = 9; // the head sprite's anchor sits this far above the footprint's centre
