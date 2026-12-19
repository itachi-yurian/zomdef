import { RES } from './rules.js';

/**
 * Building catalogue. `size` is in tiles [w,h] (swapped when rot=1).
 * hp / stats arrays are indexed by level-1 (3 levels). `build` is the cost to place,
 * `upgrade[i]` the cost to go from level i+1 to i+2.
 */
const T = (o) => o;
export const BUILDINGS = {
  wood_wall: T({ name: 'Wooden Wall', category: 'defense', size: [1, 1], hp: [150, 300, 520], build: { wood: 8 }, upgrade: [{ wood: 16, stone: 6 }, { wood: 24, stone: 16, iron: 4 }], blocks: true, icon: '🪵' }),
  stone_wall: T({ name: 'Stone Wall', category: 'defense', size: [1, 1], hp: [400, 800, 1400], build: { stone: 10, wood: 2 }, upgrade: [{ stone: 20, iron: 4 }, { stone: 34, iron: 10 }], blocks: true, icon: '🧱' }),
  metal_wall: T({ name: 'Metal Wall', category: 'defense', size: [1, 1], hp: [900, 1800, 3200], build: { iron: 8, stone: 6 }, upgrade: [{ iron: 16, stone: 10 }, { iron: 28, stone: 20, gold: 10 }], blocks: true, icon: '⛓️' }),
  wood_gate: T({ name: 'Wooden Gate', category: 'defense', size: [2, 1], hp: [200, 400, 700], build: { wood: 16 }, upgrade: [{ wood: 24, stone: 10 }, { wood: 36, stone: 24, iron: 6 }], blocks: true, gate: true, icon: '🚪' }),
  reinforced_gate: T({ name: 'Reinforced Gate', category: 'defense', size: [2, 1], hp: [800, 1600, 2800], build: { iron: 10, wood: 8 }, upgrade: [{ iron: 20, stone: 10 }, { iron: 34, stone: 20, gold: 10 }], blocks: true, gate: true, icon: '🛡️' }),
  spike_trap: T({ name: 'Spike Trap', category: 'defense', size: [1, 1], hp: [60, 100, 160], build: { wood: 8, stone: 4 }, upgrade: [{ wood: 10, iron: 4 }, { iron: 12, stone: 10 }], blocks: false, trap: { damage: [14, 22, 34], interval: 0.5, wear: 3 }, icon: '🔺' }),
  electric_trap: T({ name: 'Electric Trap', category: 'defense', size: [1, 1], hp: [70, 120, 190], build: { iron: 8, stone: 6, gold: 10 }, upgrade: [{ iron: 12, gold: 15 }, { iron: 20, gold: 30 }], blocks: false, trap: { damage: [10, 16, 25], interval: 0.4, wear: 2, slow: 0.45, radius: 26 }, needsPower: true, icon: '⚡' }),

  basic_turret: T({ name: 'Basic Turret', category: 'offense', size: [2, 2], hp: [250, 420, 680], build: { wood: 20, stone: 20 }, upgrade: [{ wood: 30, stone: 30 }, { stone: 50, iron: 20 }], blocks: true, turret: { damage: [14, 22, 34], interval: [0.6, 0.5, 0.42], range: [230, 250, 270], speed: 560, kind: 'bullet' }, icon: '🔫' }),
  machine_gun_turret: T({ name: 'Machine Gun', category: 'offense', size: [2, 2], hp: [300, 520, 820], build: { stone: 25, iron: 15 }, upgrade: [{ stone: 30, iron: 25 }, { iron: 45, gold: 20 }], blocks: true, turret: { damage: [7, 11, 16], interval: [0.14, 0.12, 0.1], range: [210, 225, 240], speed: 640, kind: 'bullet', spread: 0.08 }, icon: '⚙️' }),
  sniper_turret: T({ name: 'Sniper Turret', category: 'offense', size: [2, 2], hp: [240, 400, 650], build: { iron: 25, stone: 20, gold: 20 }, upgrade: [{ iron: 35, gold: 30 }, { iron: 55, gold: 60 }], blocks: true, turret: { damage: [75, 120, 190], interval: [1.6, 1.4, 1.2], range: [520, 560, 600], speed: 1300, kind: 'bullet' }, icon: '🎯' }),
  flame_turret: T({ name: 'Flame Turret', category: 'offense', size: [2, 2], hp: [280, 480, 760], build: { iron: 20, stone: 20, gold: 30 }, upgrade: [{ iron: 30, gold: 40 }, { iron: 50, gold: 80 }], blocks: true, turret: { damage: [9, 14, 22], interval: [0.22, 0.2, 0.18], range: [120, 135, 150], speed: 380, kind: 'flame' }, icon: '🔥' }),

  generator: T({ name: 'Generator', category: 'utility', size: [2, 2], hp: [220, 380, 600], build: { iron: 20, stone: 15 }, upgrade: [{ iron: 30, stone: 20 }, { iron: 45, gold: 25 }], blocks: true, generator: { gold: [1, 2, 3], every: 6 }, icon: '🔋' }),
  storage: T({ name: 'Storage', category: 'utility', size: [2, 2], hp: [300, 500, 800], build: { wood: 30, stone: 20 }, upgrade: [{ wood: 40, stone: 30 }, { stone: 60, iron: 20 }], blocks: true, icon: '📦' }),
  crafting_station: T({ name: 'Crafting Station', category: 'utility', size: [2, 2], hp: [250, 420, 680], build: { wood: 40, stone: 20, iron: 10 }, upgrade: [{ iron: 30, stone: 30 }, { iron: 50, gold: 40 }], blocks: true, icon: '🛠️' }),
  repair_station: T({ name: 'Repair Station', category: 'utility', size: [2, 2], hp: [250, 420, 680], build: { stone: 30, iron: 20 }, upgrade: [{ iron: 30, stone: 20 }, { iron: 45, gold: 30 }], blocks: true, repairer: { hps: [4, 8, 14], radius: 170 }, icon: '🔧' }),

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
/** Repair costs half of the build cost, scaled by missing health (at least 1 of the first resource). */
export function repairCost(type, hp, maxHp) {
  const missing = 1 - hp / maxHp;
  if (missing <= 0) return null;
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
