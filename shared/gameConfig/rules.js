// Tunable gameplay rules. Everything a designer may want to balance lives here (or in the
// neighbouring config files); the simulation code contains no magic numbers.
export const RES = ['wood', 'stone', 'iron', 'gold'];
/** What players see. The key stays 'iron' everywhere in the code and the network format. */
export const RES_NAMES = { wood: 'Wood', stone: 'Stone', iron: 'Steel', gold: 'Gold' };

/**
 * Everyone carries their own resources in a bag of slots. A slot holds one stack of one resource;
 * rarer resources stack smaller. Bags are upgraded with resources; each Storage level the team owns
 * adds one slot to everybody's bag. Gold has a pocket of its own: it takes no slots and there is always
 * room for more (the size of its stack only counts in a trade and in the kit of a late start).
 */
export const BAG = Object.freeze({
  stack: { wood: 50, stone: 40, iron: 20, gold: 10 },
  slots: [6, 8, 10, 13, 16], // by bag level
  upgrade: [ // cost to go from level i+1 to i+2
    { wood: 60, stone: 20 },
    { wood: 90, stone: 60, iron: 10 },
    { stone: 110, iron: 35, gold: 4 },
    { iron: 70, gold: 12 },
  ],
  storageSlotsPerLevel: 1,
});
/** What lies in the slots of the bag. */
export const BAG_RES = RES.filter((r) => r !== 'gold');
export const bagSlots = (level, storageLevels = 0) => BAG.slots[Math.min(BAG.slots.length, Math.max(1, level)) - 1] + storageLevels * BAG.storageSlotsPerLevel;
/** Slots a set of amounts fills. */
export function slotsUsed(res, except = null) {
  let n = 0;
  for (const r of BAG_RES) if (r !== except) n += Math.ceil((res[r] ?? 0) / BAG.stack[r]);
  return n;
}
/** How much more of `r` fits into a bag with `slots` slots holding `res`. */
export function bagRoom(res, slots, r) {
  if (!BAG_RES.includes(r)) return Infinity;
  return Math.max(0, (slots - slotsUsed(res, r)) * BAG.stack[r] - (res[r] ?? 0));
}

export const RULES = Object.freeze({
  startResources: { wood: 60, stone: 10, iron: 0, gold: 0 },

  buildRange: 380, // max distance between a player and the thing they build/upgrade/repair
  rowMost: 24, // walls or traps in one stroke
  undoSeconds: 15, // for this long you can take back what you have built, for the full price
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
  respawnGoldPenalty: 2, // taken from your own bag on respawn, if you have it
  invulnAfterRespawnSeconds: 3,

  // waves, with a minute without zombies before each of them: time to loot, farm and build
  firstPrepSeconds: 60,
  latePrepSeconds: 180, // ...and three before the first one of a match that starts at a later wave
  prepSeconds: 60,
  earlySeconds: 3, // everybody has tapped "Start now": this long until the wave
  maxZombies: 170, // active zombies per match (also overridable via server config)
  waveClearGold: [1, 0.2], // base, per wave (each player, rounded down)

  // Wood is easy, stone takes longer, steel is hard work and gold is very rare.
  nodeHp: { tree: 120, rock: 300, iron: 650, gold: 1100 },
  nodeRespawnSeconds: { tree: 40, rock: 100, iron: 220, gold: 480 },
  nodeFinalBonus: { tree: 6, rock: 4, iron: 3, gold: 2 }, // bonus on the hit that exhausts the node
  containerRefillSeconds: 240, // a crate / cupboard you searched has new loot for you after this

  // Hordes: from wave 7, every second wave brings a big group from one direction.
  hordeFirstWave: 7,
  hordeEvery: 2,
  // Raids: a band of hostile humans sometimes joins a wave.
  raidFirstWave: 6,
  raidChance: 0.18,
  // A stranded survivor appears at the start of a wave with this chance.
  survivorChance: 0.05,

  // Playing together against the zombies is gentler than the modes where players fight each other. Factors for how
  // many zombies come, how tough they are and how hard they hit, the same for bosses (on top), how easily a hit
  // infects, and the crystal's health. In the minute before a wave everybody recovers by themselves, and so does the
  // crystal: `heal` / `mend` are the share of the full health per second.
  ease: {
    coop: { count: 0.88, hp: 0.92, dmg: 0.88, bossHp: 0.8, bossDmg: 0.75, infect: 0.7, core: 1.25, heal: 0.02, mend: 0.004 },
    homes: { count: 0.88, hp: 0.92, dmg: 0.88, bossHp: 0.8, bossDmg: 0.75, infect: 0.7, core: 1.25, heal: 0.02, mend: 0.004 },
  },

  // Infection: a zombie hit can infect you. Without an antidote you turn into a zombie and hunt your friends.
  infectChance: 0.06, // per zombie hit (bosses and raiders never infect)
  infectSeconds: 75,
  zombieHpMult: 1.5, // a turned player's health
  zombieSpeed: 1.12,
  zombieSeconds: 120, // a turned player collapses after this long and comes back as a human

  resultsLingerSeconds: 15,
  maxPlayerLevel: 30,
});

// --- in-match levelling ------------------------------------------------------
export const xpToNext = (level) => Math.round(60 * level ** 1.6);
/** Where players fight each other, and in Ranked, a level alone makes nobody stronger: only your class and your skills do (see hasClasses). */
const EVEN_MODES = new Set(['competitive', 'brawl', 'bomb']);
export const isEven = (mode, ranked = false) => !!ranked || EVEN_MODES.has(mode);
/** The zombies' health grows a little slower there instead: by this share for every wave. */
export const EVEN_RELIEF = 0.015;
/** What a level is good for in a match: health, and damage (your turrets, traps and mines hit harder, too). */
export function levelBonuses(level, even = false) {
  const l = even ? 0 : Math.min(level, RULES.maxPlayerLevel) - 1;
  return { maxHp: 100 + 4 * l, damageMult: 1 + 0.015 * l };
}

// ---- Stages: start a wave match from a wave you have already cleared --------------------------------
/** Modes played in waves, where you can pick the starting wave (stage). */
export const STAGE_MODES = new Set(['coop', 'homes', 'competitive']);
export const MAX_STAGE = 200;
/** Waves you may start from: 1 up to the best wave you have cleared. */
export const stageCap = (bestCleared) => Math.max(1, Math.min(MAX_STAGE, Math.floor(Number(bestCleared) || 0)));
/** Clamp a requested start wave to what someone who cleared `bestCleared` may pick. */
export const clampStage = (stage, bestCleared) => Math.max(1, Math.min(stageCap(bestCleared), Math.floor(Number(stage) || 1)));

/**
 * What you start with when you skip ahead to wave `stage`: a bigger bag and the materials a team
 * would roughly have gathered by then, so a late start is playable without being free.
 */
export function stageKit(stage) {
  const k = Math.max(0, Math.floor(stage) - 1);
  const bagLv = Math.min(BAG.slots.length, 1 + Math.floor(k / 4));
  const want = { wood: 60 + 60 * k, stone: 10 + 40 * k, iron: 12 * k, gold: 4 * k };
  const res = { wood: 0, stone: 0, iron: 0, gold: 0 };
  // as many stacks as the bag has slots, gold's among them, dealt out in turn so there is some of everything
  for (let stacks = bagSlots(bagLv), more = true; more;) {
    more = false;
    for (const r of RES) {
      const add = Math.min(BAG.stack[r], want[r] - res[r]);
      if (add > 0 && stacks > 0) { res[r] += add; stacks--; more = true; }
    }
  }
  return { bagLv, res };
}
