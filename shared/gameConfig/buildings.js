import { RES } from './rules.js';

/**
 * Building catalogue. `size` is in tiles [w,h] (swapped when rot=1).
 * hp / stats arrays are indexed by level-1 (3 levels). `build` is the cost to place,
 * `upgrade[i]` the cost to go from level i+1 to i+2.
 */
const T = (o) => o;
export const BUILDINGS = {
  wood_wall: T({ name: 'Wooden Wall', category: 'defense', size: [1, 1], hp: [150, 300, 520], build: { wood: 10 }, upgrade: [{ wood: 20, stone: 8 }, { wood: 30, stone: 20, iron: 4 }], blocks: true, icon: '🪵' }),
  stone_wall: T({ name: 'Stone Wall', category: 'defense', size: [1, 1], hp: [400, 800, 1400], build: { stone: 14, wood: 4 }, upgrade: [{ stone: 24, iron: 4 }, { stone: 40, iron: 10 }], blocks: true, icon: '🧱' }),
  metal_wall: T({ name: 'Metal Wall', category: 'defense', size: [1, 1], hp: [900, 1800, 3200], build: { iron: 12, stone: 8 }, upgrade: [{ iron: 18, stone: 14 }, { iron: 30, stone: 24, gold: 3 }], blocks: true, icon: '⛓️' }),
  wood_gate: T({ name: 'Wooden Gate', category: 'defense', size: [2, 1], hp: [200, 400, 700], build: { wood: 20 }, upgrade: [{ wood: 28, stone: 12 }, { wood: 40, stone: 26, iron: 6 }], blocks: true, gate: true, icon: '🚪' }),
  reinforced_gate: T({ name: 'Reinforced Gate', category: 'defense', size: [2, 1], hp: [800, 1600, 2800], build: { iron: 14, wood: 10 }, upgrade: [{ iron: 22, stone: 14 }, { iron: 34, stone: 24, gold: 3 }], blocks: true, gate: true, icon: '🛡️' }),
  spike_trap: T({ name: 'Spike Trap', category: 'defense', size: [1, 1], hp: [60, 100, 160], build: { wood: 10, stone: 6 }, upgrade: [{ wood: 14, iron: 4 }, { iron: 10, stone: 12 }], blocks: false, trap: { damage: [14, 22, 34], interval: 0.5, wear: 3 }, icon: '🔺' }),
  electric_trap: T({ name: 'Electric Trap', category: 'defense', size: [1, 1], hp: [70, 120, 190], build: { iron: 10, stone: 8, gold: 2 }, upgrade: [{ iron: 14, gold: 3 }, { iron: 22, gold: 6 }], blocks: false, trap: { damage: [10, 16, 25], interval: 0.4, wear: 2, slow: 0.45, radius: 26 }, needsPower: true, icon: '⚡' }),
  landmine: T({ name: 'Landmine', category: 'defense', size: [1, 1], hp: [40, 60, 90], build: { iron: 6, stone: 8 }, upgrade: [{ iron: 8, gold: 1 }, { iron: 14, gold: 3 }], blocks: false, mine: { damage: [140, 210, 300], radius: [70, 82, 96], arm: 1.5 }, icon: '💣' }),

  basic_turret: T({ name: 'Basic Turret', category: 'offense', size: [2, 2], hp: [250, 420, 680], build: { wood: 30, stone: 26 }, upgrade: [{ wood: 36, stone: 36 }, { stone: 60, iron: 16 }], blocks: true, turret: { damage: [14, 22, 34], interval: [0.6, 0.5, 0.42], range: [230, 250, 270], speed: 560, kind: 'bullet' }, icon: '🔫' }),
  machine_gun_turret: T({ name: 'Machine Gun', category: 'offense', size: [2, 2], hp: [300, 520, 820], build: { stone: 30, iron: 18 }, upgrade: [{ stone: 36, iron: 26 }, { iron: 44, gold: 5 }], blocks: true, turret: { damage: [7, 11, 16], interval: [0.14, 0.12, 0.1], range: [210, 225, 240], speed: 640, kind: 'bullet', spread: 0.08 }, icon: '⚙️' }),
  sniper_turret: T({ name: 'Sniper Turret', category: 'offense', size: [2, 2], hp: [240, 400, 650], build: { iron: 30, stone: 26, gold: 6 }, upgrade: [{ iron: 40, gold: 8 }, { iron: 60, gold: 14 }], blocks: true, turret: { damage: [75, 120, 190], interval: [1.6, 1.4, 1.2], range: [520, 560, 600], speed: 1300, kind: 'bullet' }, icon: '🎯' }),
  flame_turret: T({ name: 'Flame Turret', category: 'offense', size: [2, 2], hp: [280, 480, 760], build: { iron: 26, stone: 26, gold: 8 }, upgrade: [{ iron: 34, gold: 10 }, { iron: 54, gold: 18 }], blocks: true, turret: { damage: [9, 14, 22], interval: [0.22, 0.2, 0.18], range: [120, 135, 150], speed: 380, kind: 'flame' }, icon: '🔥' }),
  frost_tower: T({ name: 'Frost Tower', category: 'offense', size: [2, 2], hp: [260, 440, 700], build: { iron: 22, stone: 28, gold: 4 }, upgrade: [{ iron: 30, gold: 6 }, { iron: 46, gold: 12 }], blocks: true, frost: { radius: [150, 172, 196], slow: [0.55, 0.42, 0.3], every: 1 }, icon: '❄️' }),

  generator: T({ name: 'Generator', category: 'utility', size: [2, 2], hp: [220, 380, 600], build: { iron: 24, stone: 20 }, upgrade: [{ iron: 30, stone: 24 }, { iron: 44, gold: 6 }], blocks: true, generator: { gold: [1, 1, 2], every: 30 }, icon: '🔋' }),
  storage: T({ name: 'Storage', desc: '+1 bag slot per level for your team', category: 'utility', size: [2, 2], hp: [300, 500, 800], build: { wood: 40, stone: 26 }, upgrade: [{ wood: 50, stone: 40 }, { stone: 70, iron: 18 }], blocks: true, icon: '📦' }),
  crafting_station: T({ name: 'Crafting Station', category: 'utility', size: [2, 2], hp: [250, 420, 680], build: { wood: 50, stone: 26, iron: 6 }, upgrade: [{ iron: 28, stone: 36 }, { iron: 46, gold: 8 }], blocks: true, icon: '🛠️' }),
  repair_station: T({ name: 'Repair Station', category: 'utility', size: [2, 2], hp: [250, 420, 680], build: { stone: 36, iron: 20 }, upgrade: [{ iron: 30, stone: 26 }, { iron: 44, gold: 6 }], blocks: true, repairer: { hps: [4, 8, 14], radius: 170 }, icon: '🔧' }),

  // Not buildable by players: the objective / home base.
  core: T({ name: 'Base Core', category: 'core', size: [2, 2], hp: [2000, 2000, 2000], build: {}, upgrade: [], blocks: true, unbuildable: true, icon: '🏰' }),
};

export const BUILD_ORDER = Object.keys(BUILDINGS).filter((k) => !BUILDINGS[k].unbuildable);
export const CATEGORIES = [['defense', 'Defense'], ['offense', 'Offense'], ['utility', 'Utility']];
export const MAX_BUILDING_LEVEL = 3;

export function buildingSize(type, rot = 0) {
  const [w, h] = BUILDINGS[type].size;
  return rot ? [h, w] : [w, h];
}
export const buildingHp = (type, level) => BUILDINGS[type].hp[level - 1];
export const upgradeCost = (type, level) => (level >= MAX_BUILDING_LEVEL ? null : BUILDINGS[type].upgrade[level - 1] ?? null);

/** Everything spent on a building so far (build + upgrades), used for refunds. */
export function investedCost(type, level) {
  const total = { ...BUILDINGS[type].build };
  for (let l = 1; l < level; l++) for (const [k, v] of Object.entries(BUILDINGS[type].upgrade[l - 1])) total[k] = (total[k] ?? 0) + v;
  return total;
}
/** Repair costs half of the build cost, scaled by missing health (at least 1 of the first resource). The core, which nobody built, takes wood and stone. */
export function repairCost(type, hp, maxHp) {
  const missing = (maxHp - hp) / maxHp;
  if (missing <= 0) return null;
  if (type === 'core') return { wood: Math.ceil(missing * 60) || 1, stone: Math.ceil(missing * 40) };
  const cost = {};
  const base = BUILDINGS[type].build;
  for (const [k, v] of Object.entries(base)) cost[k] = Math.max(0, Math.ceil(v * 0.5 * missing));
  const first = Object.keys(base)[0];
  if (first && !cost[first]) cost[first] = 1;
  return cost;
}
export const refundOf = (type, level) => Object.fromEntries(Object.entries(investedCost(type, level)).map(([k, v]) => [k, Math.floor(v * 0.5)]));

export const canAfford = (pool, cost) => RES.every((r) => (pool[r] ?? 0) >= (cost[r] ?? 0));

export function turretStats(type, level) {
  const t = BUILDINGS[type].turret;
  const i = level - 1;
  return { damage: t.damage[i], interval: t.interval[i], range: t.range[i], speed: t.speed, kind: t.kind, spread: t.spread ?? 0.02 };
}
