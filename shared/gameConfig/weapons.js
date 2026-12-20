/** Weapon + ammo definitions. Times in seconds, distances in world units. */
export const WEAPONS = {
  pistol: { name: 'Pistol', type: 'ranged', damage: 16, interval: 0.35, range: 430, speed: 720, magazine: 12, reload: 1.1, ammo: 'pistol', pellets: 1, spread: 0.03, cost: null, icon: '🔫' },
  shotgun: { name: 'Shotgun', type: 'ranged', damage: 9, interval: 0.85, range: 240, speed: 640, magazine: 6, reload: 1.9, ammo: 'shell', pellets: 7, spread: 0.24, cost: { iron: 30, gold: 20 }, icon: '💥' },
  assault_rifle: { name: 'Assault Rifle', type: 'ranged', damage: 12, interval: 0.11, range: 470, speed: 800, magazine: 30, reload: 1.8, ammo: 'rifle', pellets: 1, spread: 0.06, cost: { iron: 50, gold: 50 }, icon: '🪖' },
  sniper_rifle: { name: 'Sniper Rifle', type: 'ranged', damage: 95, interval: 1.3, range: 820, speed: 1400, magazine: 5, reload: 2.4, ammo: 'sniper', pellets: 1, spread: 0.005, cost: { iron: 60, gold: 120 }, icon: '🎯' },
  bat: { name: 'Baseball Bat', type: 'melee', damage: 28, interval: 0.45, range: 54, arc: 1.5, cost: null, icon: '🏏', gather: { tree: { dmg: 30, yield: 5 }, rock: { dmg: 10, yield: 2 }, iron: { dmg: 6, yield: 1 } } },
  // Farming tools: weak in a fight, but each one is the fastest way to harvest its resource.
  axe: { name: 'Axe', type: 'melee', damage: 16, interval: 0.42, range: 52, arc: 1.3, cost: null, icon: '🪓', tool: true, gather: { tree: { dmg: 50, yield: 9 }, rock: { dmg: 5, yield: 1 } } },
  pickaxe: { name: 'Pickaxe', type: 'melee', damage: 14, interval: 0.46, range: 52, arc: 1.2, cost: null, icon: '⛏️', tool: true, gather: { tree: { dmg: 8, yield: 1 }, rock: { dmg: 46, yield: 8 }, iron: { dmg: 36, yield: 4 } } },
  crowbar: { name: 'Crowbar', type: 'melee', damage: 22, interval: 0.32, range: 50, arc: 1.2, cost: { wood: 40, stone: 20 }, icon: '🪝', gather: { tree: { dmg: 14, yield: 3 }, rock: { dmg: 32, yield: 5 }, iron: { dmg: 22, yield: 3 } } },
  // Bolts pass through `pierce` extra zombies.
  crossbow: { name: 'Crossbow', type: 'ranged', damage: 48, interval: 0.85, range: 620, speed: 950, magazine: 5, reload: 2.0, ammo: 'bolt', pellets: 1, spread: 0.01, pierce: 3, proj: 'bolt', cost: { iron: 40, gold: 60 }, icon: '🏹' },
  // Thrown: flies until it touches a zombie or a wall, or reaches its range, then explodes (no friendly fire, ignores shields).
  grenade: { name: 'Grenade', type: 'ranged', damage: 110, interval: 0.9, range: 330, speed: 430, magazine: 1, reload: 0.7, ammo: 'grenade', pellets: 1, spread: 0, proj: 'grenade', aoe: 85, cost: { iron: 30, gold: 40 }, icon: '💣' },
};
// New entries go at the END: snapshots send a player's weapon as an index into this list.
export const WEAPON_ORDER = ['pistol', 'shotgun', 'assault_rifle', 'sniper_rifle', 'bat', 'crowbar', 'axe', 'pickaxe', 'crossbow', 'grenade'];
export const STARTING_WEAPONS = ['pistol', 'bat', 'axe', 'pickaxe'];

/** Ammo packs are bought at a Crafting Station. */
export const AMMO = {
  pistol: { name: 'Pistol ammo', pack: 24, cost: { iron: 3 }, max: 240 },
  shell: { name: 'Shotgun shells', pack: 12, cost: { iron: 6 }, max: 96 },
  rifle: { name: 'Rifle ammo', pack: 60, cost: { iron: 10 }, max: 420 },
  sniper: { name: 'Sniper rounds', pack: 10, cost: { iron: 12, gold: 5 }, max: 60 },
  bolt: { name: 'Crossbow bolts', pack: 10, cost: { iron: 6 }, max: 60 },
  grenade: { name: 'Grenades', pack: 3, cost: { iron: 8, gold: 6 }, max: 12 },
};
export const STARTING_RESERVE = { pistol: 48, shell: 0, rifle: 0, sniper: 0, bolt: 0, grenade: 0 };
