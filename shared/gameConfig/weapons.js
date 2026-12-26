/**
 * Weapon + ammo definitions. Times in seconds, distances in world units.
 * `kb`: how far a hit shoves a zombie back (explosions: at the centre). `crit`: chance a hit on a zombie
 * is a critical hit for CRIT_MULT damage (never against players, so PvP stays predictable).
 */
export const WEAPONS = {
  pistol: { name: 'Pistol', type: 'ranged', damage: 16, kb: 7, crit: 0.12, interval: 0.35, range: 430, speed: 720, magazine: 12, reload: 1.1, ammo: 'pistol', pellets: 1, spread: 0.03, cost: null, icon: '🔫' },
  shotgun: { name: 'Shotgun', type: 'ranged', damage: 9, kb: 9, crit: 0.05, interval: 0.85, range: 240, speed: 640, magazine: 6, reload: 1.9, ammo: 'shell', pellets: 7, spread: 0.24, cost: { wood: 30, iron: 16, gold: 2 }, icon: '💥' },
  assault_rifle: { name: 'Assault Rifle', type: 'ranged', damage: 12, kb: 4, crit: 0.07, interval: 0.11, range: 470, speed: 800, magazine: 30, reload: 1.8, ammo: 'rifle', pellets: 1, spread: 0.06, cost: { iron: 40, gold: 6 }, icon: '🪖' },
  sniper_rifle: { name: 'Sniper Rifle', type: 'ranged', damage: 95, kb: 34, crit: 0.3, interval: 1.3, range: 820, speed: 1400, magazine: 5, reload: 2.4, ammo: 'sniper', pellets: 1, spread: 0.005, cost: { iron: 50, gold: 12 }, icon: '🎯' },
  bat: { name: 'Baseball Bat', type: 'melee', damage: 28, kb: 38, crit: 0.12, interval: 0.45, range: 54, arc: 1.5, cost: null, icon: '🏏', gather: { tree: { dmg: 20, yield: 3 }, rock: { dmg: 8, yield: 1 }, iron: { dmg: 4, yield: 0.5 } } },
  // Farming tools: weak in a fight, but each one is the fastest way to harvest its resource.
  axe: { name: 'Axe', type: 'melee', damage: 16, kb: 22, crit: 0.1, interval: 0.42, range: 52, arc: 1.3, cost: null, icon: '🪓', tool: true, gather: { tree: { dmg: 40, yield: 6 }, rock: { dmg: 4, yield: 0.5 } } },
  pickaxe: { name: 'Pickaxe', type: 'melee', damage: 14, kb: 20, crit: 0.1, interval: 0.46, range: 52, arc: 1.2, cost: null, icon: '⛏️', tool: true, gather: { tree: { dmg: 8, yield: 1 }, rock: { dmg: 30, yield: 3 }, iron: { dmg: 16, yield: 1 }, gold: { dmg: 14, yield: 0.25 } } },
  crowbar: { name: 'Crowbar', type: 'melee', damage: 22, kb: 28, crit: 0.14, interval: 0.32, range: 50, arc: 1.2, cost: { wood: 40, stone: 30, iron: 6 }, icon: '🪝', gather: { tree: { dmg: 14, yield: 2 }, rock: { dmg: 24, yield: 2.5 }, iron: { dmg: 18, yield: 1.2 }, gold: { dmg: 12, yield: 0.25 } } },
  // Bolts pass through `pierce` extra zombies.
  crossbow: { name: 'Crossbow', type: 'ranged', damage: 48, kb: 18, crit: 0.22, interval: 0.85, range: 620, speed: 950, magazine: 5, reload: 2.0, ammo: 'bolt', pellets: 1, spread: 0.01, pierce: 3, proj: 'bolt', cost: { wood: 40, iron: 30, gold: 5 }, icon: '🏹' },
  // Thrown: flies until it touches a zombie or a wall, or reaches its range, then explodes (no friendly fire, ignores shields).
  grenade: { name: 'Grenade', type: 'ranged', damage: 110, kb: 70, crit: 0, interval: 0.9, range: 330, speed: 430, magazine: 1, reload: 0.7, ammo: 'grenade', pellets: 1, spread: 0, proj: 'grenade', aoe: 85, cost: { iron: 30, gold: 6 }, icon: '💣' },
  // Fast, light and inaccurate; uses pistol ammo.
  smg: { name: 'SMG', type: 'ranged', damage: 9, kb: 3, crit: 0.06, interval: 0.08, range: 380, speed: 760, magazine: 32, reload: 1.6, ammo: 'pistol', pellets: 1, spread: 0.11, cost: { iron: 28, gold: 3 }, icon: '🔫' },
  // Short range cone of fire that passes through everything in its way.
  flamethrower: { name: 'Flamethrower', type: 'ranged', damage: 7, kb: 0, crit: 0, interval: 0.07, range: 170, speed: 390, magazine: 60, reload: 2.2, ammo: 'fuel', pellets: 1, spread: 0.16, pierce: true, proj: 'flame', cost: { iron: 45, gold: 8 }, icon: '🔥' },
  // Slow rocket with a big blast.
  rocket_launcher: { name: 'Rocket Launcher', type: 'ranged', damage: 190, kb: 95, crit: 0, interval: 1.4, range: 600, speed: 520, magazine: 1, reload: 2.4, ammo: 'rocket', pellets: 1, spread: 0.01, proj: 'rocket', aoe: 120, cost: { iron: 70, gold: 20 }, icon: '🚀' },
  // Wide, fast melee swing.
  // Only infected players who turned use these: they cannot be bought, found or dropped.
  claws: { name: 'Claws', type: 'melee', damage: 26, kb: 16, crit: 0.1, interval: 0.5, range: 50, arc: 1.4, cost: null, icon: '🧟', zombie: true },
  machete: { name: 'Machete', type: 'melee', damage: 34, kb: 30, crit: 0.15, interval: 0.36, range: 58, arc: 1.7, cost: { wood: 30, iron: 10 }, icon: '🗡️', gather: { tree: { dmg: 26, yield: 3 } } },
};
export const CRIT_MULT = 2;
/** Weapons keep their exact rhythm although the game moves in ticks: the fastest ones fire more than once in some. */
export const ATTACKS_PER_TICK = 4;
/** Kill combos: kills less than `window` seconds apart chain up; from `from` kills on each kill gives bonus XP. */
export const COMBO = Object.freeze({ window: 2.5, from: 3, xpEvery: 3, xpMax: 5 });
export const comboXp = (n) => (n >= COMBO.from ? Math.min(COMBO.xpMax, Math.floor(n / COMBO.xpEvery)) : 0);
// New entries go at the END: snapshots send a player's weapon as an index into this list.
export const WEAPON_ORDER = ['pistol', 'shotgun', 'assault_rifle', 'sniper_rifle', 'bat', 'crowbar', 'axe', 'pickaxe', 'crossbow', 'grenade', 'smg', 'flamethrower', 'rocket_launcher', 'machete', 'claws'];
export const STARTING_WEAPONS = ['pistol', 'bat', 'axe', 'pickaxe'];

/**
 * The guns that lie in houses and car wrecks, in percent: exactly so many of every 100 that are found in a match, on the
 * whole map and in all of its waves. Nobody's bag changes that: a gun you have already gives you its ammo.
 */
export const FOUND_GUNS = Object.freeze({ smg: 50, shotgun: 30, assault_rifle: 15, rocket_launcher: 3, flamethrower: 2 });
/** One of those that are left ({ gun: how many }). `roll`: 0 to 1. */
export function foundGun(left, roll) {
  let n = roll * Object.values(left).reduce((a, b) => a + b, 0);
  return Object.keys(left).find((id) => (n -= left[id]) < 0);
}

/** Ammo packs are bought at a Crafting Station. */
export const AMMO = {
  pistol: { name: 'Pistol ammo', pack: 24, cost: { wood: 4, stone: 4 }, max: 240 },
  shell: { name: 'Shotgun shells', pack: 12, cost: { stone: 6, iron: 2 }, max: 96 },
  rifle: { name: 'Rifle ammo', pack: 60, cost: { stone: 6, iron: 6 }, max: 420 },
  sniper: { name: 'Sniper rounds', pack: 10, cost: { iron: 8, gold: 1 }, max: 60 },
  bolt: { name: 'Crossbow bolts', pack: 10, cost: { wood: 10, iron: 2 }, max: 60 },
  grenade: { name: 'Grenades', pack: 3, cost: { iron: 8, gold: 1 }, max: 12 },
  fuel: { name: 'Fuel', pack: 60, cost: { iron: 8 }, max: 360 },
  rocket: { name: 'Rockets', pack: 2, cost: { iron: 14, gold: 2 }, max: 10 },
};
export const STARTING_RESERVE = { pistol: 36, shell: 0, rifle: 0, sniper: 0, bolt: 0, grenade: 0, fuel: 0, rocket: 0 };

/**
 * Vehicles are built at a Crafting Station and are very expensive. A vehicle is yours for the
 * match: get on and off any time. Riding is faster and runs zombies over, but the driver cannot attack,
 * gather or build, and zombie hits damage the vehicle first. Teammates can hop on as passengers
 * (`seats` counts the driver) and shoot while you drive.
 */
export const VEHICLES = {
  motorcycle: { name: 'Motorcycle', seats: 2, speed: 1.8, hp: 260, ram: 30, cost: { wood: 100, stone: 70, iron: 80, gold: 12 }, icon: '🏍️' },
  car: { name: 'Car', seats: 4, speed: 1.5, hp: 700, ram: 60, cost: { wood: 150, stone: 120, iron: 150, gold: 40 }, icon: '🚗' },
};
export const VEHICLE_ORDER = ['motorcycle', 'car'];
export const VEHICLE_ABSORB = 0.8; // share of damage the vehicle takes for its rider
export const VEHICLE_REGEN = 4; // hp per second while parked

/** Gear: things you carry that are not weapons. */
export const GEAR = {
  antidote: { name: 'Antidote', desc: 'Cures a zombie bite before you turn', cost: { iron: 10, gold: 3 }, max: 3, icon: '💉' },
};

// ---- Bomb Defusal (no zombies): money instead of resources -------------------------------------------
export const BOMB = Object.freeze({
  winRounds: 5, // first team to this many round wins takes the match
  maxRounds: 9,
  buySeconds: 15, // buying is allowed this long after a round starts, in your own spawn
  roundSeconds: 105,
  postSeconds: 5,
  bombSeconds: 35, // fuse once planted
  plantSeconds: 3,
  defuseSeconds: 5,
  siteRadius: 110,
  defuseRange: 46,
  blastRadius: 330,
  startMoney: 800, maxMoney: 9000,
  winMoney: 3000, lossMoney: 1900, killMoney: 300, plantMoney: 300, defuseMoney: 300,
  // what can be bought (weapons come with full ammo)
  prices: { smg: 1200, shotgun: 1300, assault_rifle: 2700, sniper_rifle: 4750, crossbow: 1800, grenade: 300, machete: 300, armor: 650 },
  armor: 0.7, // damage taken with armor
  startWeapons: ['pistol', 'machete'],
});
export const BOMB_SHOP = ['smg', 'shotgun', 'crossbow', 'assault_rifle', 'sniper_rifle', 'grenade', 'armor'];
