/**
 * What a pet does in a match (looks are in cosmetics.js: PETS). Every pet is equally strong, so which one follows
 * you is only a matter of taste. Pets can't be hurt, and they never touch other players.
 */
export const PET = {
  fetch: 230, // loot lying this close to you is brought to you...
  speed: 430, // ...at this pace (there and back again)
  fetchPause: 0.5,
  reach: 160, // zombies this close to you (and in sight) get bitten or zapped
  strikeEvery: 1.6,
  strikeDelay: 0.32, // from the jump (or the beep) to the hit
  damage: 10, // plus a share of what the zombie can take, so it still helps in late waves
  share: 0.04,
  most: 30,
  slow: 0.55, // and it holds the zombie back for a moment
  slowFor: 0.8,
};

/** How hard a pet hits a zombie with this much health when unhurt. */
export const petDamage = (maxHp) => Math.min(PET.most, PET.damage + maxHp * PET.share);

/** Small loot that zombies sometimes leave behind: walk over it, or let your pet fetch it. `w`: how often, `n`: how much. */
export const DROPS = {
  ammo: { icon: 'ammo', w: 36, n: 10 },
  wood: { icon: 'wood', w: 17, n: 8 },
  stone: { icon: 'stone', w: 14, n: 6 },
  iron: { icon: 'iron', w: 10, n: 3 },
  gold: { icon: 'gold', w: 3, n: 1 },
  medkit: { icon: 'medkit', w: 16, n: 20 },
};
export const DROP_KINDS = Object.keys(DROPS);
export const DROP = { seconds: 30, most: 40, take: 26, chance: 0.12, by: { brute: 0.5, raider: 0.4, shielder: 0.25, boss: 1 }, boss: 5 };

/** Draw what a zombie leaves behind with a number from 0 to 1. */
export function rollDrop(r) {
  let left = r * DROP_KINDS.reduce((a, k) => a + DROPS[k].w, 0);
  return DROP_KINDS.find((k) => (left -= DROPS[k].w) < 0) ?? 'ammo';
}
