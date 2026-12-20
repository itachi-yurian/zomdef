/** Zombie archetypes. speed in units/s, times in seconds. `hp`/`dmg` are scaled per wave. */
export const ZOMBIES = {
  walker:   { id: 0, name: 'Walker',   hp: 60,  speed: 55,  radius: 12, reach: 16, dmg: 8,  bDmg: 6,   interval: 1.0, aggro: 260, gold: 2,  xp: 5,  cost: 1,   color: '#8fbf6a' },
  runner:   { id: 1, name: 'Runner',   hp: 38,  speed: 120, radius: 11, reach: 15, dmg: 7,  bDmg: 3,   interval: 0.7, aggro: 460, gold: 3,  xp: 7,  cost: 1.6, color: '#d8a24a', prefersWeak: true },
  brute:    { id: 2, name: 'Brute',    hp: 420, speed: 46,  radius: 17, reach: 22, dmg: 26, bDmg: 80,  interval: 1.4, aggro: 220, gold: 10, xp: 25, cost: 6,   color: '#8a5fb0' },
  exploder: { id: 3, name: 'Exploder', hp: 45,  speed: 88,  radius: 12, reach: 16, dmg: 0,  bDmg: 0,   interval: 1,   aggro: 380, gold: 4,  xp: 10, cost: 2.5, color: '#e5603a', explode: { radius: 75, dmg: 70, bDmg: 260, fuse: 0.9, trigger: 44 } },
  boss:     { id: 4, name: 'Boss',     hp: 3500, speed: 50, radius: 30, reach: 34, dmg: 40, bDmg: 120, interval: 1.6, aggro: 520, gold: 150, xp: 220, cost: 60, color: '#b02a3c' },
  // New types go at the END: snapshots send the type as an index into ZOMBIE_BY_ID.
  crawler:  { id: 5, name: 'Crawler',  hp: 22,  speed: 135, radius: 9,  reach: 13, dmg: 5,  bDmg: 2,   interval: 0.6, aggro: 420, gold: 1,  xp: 4,  cost: 0.8, color: '#a3b86a' },
  // Takes only `shield.mult` damage from the front (within `shield.arc` radians of where it faces). Explosions ignore the shield.
  shielder: { id: 6, name: 'Shielder', hp: 150, speed: 50,  radius: 14, reach: 18, dmg: 14, bDmg: 20,  interval: 1.1, aggro: 300, gold: 6,  xp: 14, cost: 3.5, color: '#6f8fa6', shield: { arc: 1.1, mult: 0.25 } },
  // Bursts into `split.count` crawlers when killed.
  splitter: { id: 7, name: 'Splitter', hp: 110, speed: 62,  radius: 15, reach: 19, dmg: 12, bDmg: 14,  interval: 1.0, aggro: 300, gold: 5,  xp: 12, cost: 4,   color: '#b56fb8', split: { into: 'crawler', count: 3, hpMult: 0.8 } },
};
export const ZOMBIE_BY_ID = Object.keys(ZOMBIES);

/** Boss variants cycle every 10 waves after wave 20. */
export const BOSS_VARIANTS = [
  { name: 'Plaguelord', abilities: ['slam', 'summon'], tint: '#7a2a8a' },
  { name: 'Juggernaut', abilities: ['charge', 'slam'], tint: '#b02a3c' },
  { name: 'Spitter Queen', abilities: ['spit', 'summon'], tint: '#2a8a5a' },
];
export const BOSS_ABILITY = {
  slam: { cooldown: 6, windup: 1.0, radius: 120, dmg: 40, bDmg: 160 },
  summon: { cooldown: 14, count: 4 },
  charge: { cooldown: 7, duration: 0.8, speedMult: 4.2, dmg: 35, bDmg: 150 },
  spit: { cooldown: 2.6, speed: 340, dmg: 22, bDmg: 40, range: 520 },
};
