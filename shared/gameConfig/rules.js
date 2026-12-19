// Tunable gameplay rules. Everything a designer may want to balance lives here (or in the
// neighbouring config files); the simulation code contains no magic numbers.
export const RES = ['wood', 'stone', 'iron', 'gold'];

export const RULES = Object.freeze({
  startResources: { wood: 120, stone: 60, iron: 0, gold: 0 },
  baseResourceCap: 400, // per resource (gold uncapped)
  storageCapPerLevel: 250,

  buildRange: 380, // max distance between a player and the thing they build/upgrade/repair
  interactRange: 70,
  craftRange: 220, // must be this close to an owned Crafting Station to buy weapons/ammo

  coreHp: 2000,
  nestNoBuildRadius: 130,

  // two-stage death
  downedSeconds: 20,
  reviveSeconds: 3,
  reviveRange: 46,
  reviveHpFraction: 0.5,
  respawnSeconds: 8,
  respawnHpFraction: 0.6,
  respawnGoldPenalty: 25, // taken from the (team) pool on respawn, if available
  invulnAfterRespawnSeconds: 3,

  // waves
  firstPrepSeconds: 40,
  prepSeconds: 25,
  maxZombies: 150, // active zombies per match (also overridable via server config)
  waveClearGold: [10, 2], // base, per wave

  nodeHp: { tree: 150, rock: 200, iron: 260 },
  nodeRespawnSeconds: { tree: 45, rock: 90, iron: 150, loot: 120 },
  nodeFinalBonus: { tree: 6, rock: 6, iron: 4 }, // bonus on the hit that exhausts the node

  resultsLingerSeconds: 15,
  maxPlayerLevel: 30,
});

// --- in-match levelling ------------------------------------------------------
export const xpToNext = (level) => Math.round(40 * level ** 1.5);
export function levelBonuses(level) {
  const l = Math.min(level, RULES.maxPlayerLevel) - 1;
  return { maxHp: 100 + 4 * l, damageMult: 1 + 0.015 * l };
}
