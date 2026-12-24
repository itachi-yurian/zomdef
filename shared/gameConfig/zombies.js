/**
 * Zombie archetypes. `kbRes` scales the knockback a hit gives (big ones barely budge). speed in units/s, times in seconds. `hp`/`dmg` are scaled per wave.
 * `gold` is the AVERAGE gold a kill is worth: it builds up per player and pays out in whole coins,
 * so a walker gives a coin only every twenty kills or so. Gold is meant to be rare.
 */
export const ZOMBIES = {
  walker:   { id: 0, name: 'Walker',   hp: 70,  speed: 58,  radius: 12, kbRes: 1, reach: 16, dmg: 9,  bDmg: 7,   interval: 1.0, aggro: 280, gold: 0.05, xp: 4,  cost: 1,   color: '#8fbf6a' },
  runner:   { id: 1, name: 'Runner',   hp: 44,  speed: 124, radius: 11, kbRes: 1.15, reach: 15, dmg: 8,  bDmg: 4,   interval: 0.7, aggro: 480, gold: 0.08, xp: 6,  cost: 1.6, color: '#d8a24a', prefersWeak: true },
  brute:    { id: 2, name: 'Brute',    hp: 480, speed: 48,  radius: 17, kbRes: 0.35, reach: 22, dmg: 28, bDmg: 90,  interval: 1.4, aggro: 240, gold: 0.5,  xp: 22, cost: 6,   color: '#8a5fb0' },
  exploder: { id: 3, name: 'Exploder', hp: 50,  speed: 90,  radius: 12, kbRes: 1, reach: 16, dmg: 0,  bDmg: 0,   interval: 1,   aggro: 400, gold: 0.1,  xp: 9,  cost: 2.5, color: '#e5603a', explode: { radius: 78, dmg: 75, bDmg: 280, fuse: 0.85, trigger: 44 } },
  boss:     { id: 4, name: 'Boss',     hp: 3200, speed: 52, radius: 30, kbRes: 0.08, reach: 34, dmg: 42, bDmg: 130, interval: 1.6, aggro: 560, gold: 8,    xp: 200, cost: 60, color: '#b02a3c' },
  // New types go at the END: snapshots send the type as an index into ZOMBIE_BY_ID.
  crawler:  { id: 5, name: 'Crawler',  hp: 26,  speed: 138, radius: 9, kbRes: 1.3,  reach: 13, dmg: 6,  bDmg: 2,   interval: 0.6, aggro: 440, gold: 0.04, xp: 3,  cost: 0.8, color: '#a3b86a' },
  // Takes only `shield.mult` damage from the front (within `shield.arc` radians of where it faces). Explosions ignore the shield.
  shielder: { id: 6, name: 'Shielder', hp: 170, speed: 52,  radius: 14, kbRes: 0.6, reach: 18, dmg: 15, bDmg: 22,  interval: 1.1, aggro: 320, gold: 0.25, xp: 12, cost: 3.5, color: '#6f8fa6', shield: { arc: 1.1, mult: 0.25 } },
  // Bursts into `split.count` crawlers when killed.
  splitter: { id: 7, name: 'Splitter', hp: 120, speed: 64,  radius: 15, kbRes: 0.8, reach: 19, dmg: 13, bDmg: 15,  interval: 1.0, aggro: 320, gold: 0.2,  xp: 10, cost: 4,   color: '#b56fb8', split: { into: 'crawler', count: 3, hpMult: 0.8 } },
  // Keeps its distance and spits acid.
  spitter:  { id: 8, name: 'Spitter',  hp: 75,  speed: 70,  radius: 12, kbRes: 1, reach: 15, dmg: 6,  bDmg: 6,   interval: 1.0, aggro: 420, gold: 0.15, xp: 9,  cost: 2.8, color: '#6fcf5a', ranged: { range: 340, keep: 210, interval: 2.3, speed: 300, dmg: 12, bDmg: 18, kind: 'spit', spread: 0.05 } },
  // Screams to make every zombie around it faster for a while.
  screamer: { id: 9, name: 'Screamer', hp: 95,  speed: 74,  radius: 12, kbRes: 1, reach: 15, dmg: 7,  bDmg: 5,   interval: 1.0, aggro: 360, gold: 0.3,  xp: 12, cost: 3.2, color: '#d9d2c4', scream: { range: 300, radius: 280, cooldown: 8, haste: 1.45, duration: 4 } },
  // Leaps at you from a distance.
  leaper:   { id: 10, name: 'Leaper',  hp: 70,  speed: 96,  radius: 11, kbRes: 1, reach: 15, dmg: 14, bDmg: 6,   interval: 0.8, aggro: 440, gold: 0.12, xp: 8,  cost: 2.2, color: '#c9773a', leap: { min: 90, max: 240, cooldown: 4, duration: 0.35, speedMult: 4.5, dmg: 18 } },
  // Not a zombie: a hostile armed human from a raiding party. Shoots players, survivors and buildings.
  raider:   { id: 11, name: 'Raider',  hp: 170, speed: 82,  radius: 12, kbRes: 0.7, reach: 16, dmg: 10, bDmg: 20,  interval: 0.9, aggro: 520, gold: 1,    xp: 20, cost: 5,   color: '#c0392b', human: true, ranged: { range: 420, keep: 220, interval: 0.85, speed: 720, dmg: 9, bDmg: 14, kind: 'bullet', spread: 0.08, burst: 3 } },
  // --- one special zombie per world (themes.js): they only come where they live ---
  // Frostbiter: its hits chill you, and it bursts into an icy ring when it dies (CHILL: slower legs for a moment).
  freezer:  { id: 12, name: 'Frostbiter', hp: 110, speed: 62, radius: 13, kbRes: 0.8, reach: 17, dmg: 9, bDmg: 12, interval: 1.1, aggro: 340, gold: 0.2, xp: 11, cost: 3, color: '#7cc4ee', chill: { radius: 92 } },
  // Burrower: stopped by a building it digs under it and comes up on the other side.
  digger:   { id: 13, name: 'Burrower', hp: 130, speed: 66,  radius: 13, kbRes: 0.8, reach: 17, dmg: 13, bDmg: 20,  interval: 1.0, aggro: 340, gold: 0.25, xp: 12, cost: 3.4, color: '#c08a4a', dig: { cooldown: 7, dig: 0.8, under: 1.3, range: 250, radius: 42, dmg: 12, bDmg: 0 } },
  // Hazmat: its suit bursts when it dies and leaves a cloud of poison gas for a while.
  toxic:    { id: 14, name: 'Hazmat',   hp: 115, speed: 60,  radius: 13, kbRes: 0.8, reach: 17, dmg: 9,  bDmg: 10,  interval: 1.0, aggro: 340, gold: 0.2,  xp: 11, cost: 3.2, color: '#c3d633', gas: { radius: 84, seconds: 6, every: 0.5, dmg: 3.2 } },
  // Drowned: struck down it falls into the mud and gets up again, once, with a part (`hp`) of its health. Hit it while it lies there.
  drowned:  { id: 15, name: 'Drowned',  hp: 120, speed: 60, radius: 13, kbRes: 0.75, reach: 17, dmg: 11, bDmg: 16, interval: 1.05, aggro: 340, gold: 0.25, xp: 13, cost: 3.6, color: '#6fa38a', rise: { wait: 2.6, hp: 0.5 } },
  // Cinder: its hits set you on fire (BURN), and when it falls apart it does that to everybody around it.
  cinder:   { id: 16, name: 'Cinder',   hp: 125, speed: 72, radius: 13, kbRes: 0.8, reach: 17, dmg: 8,  bDmg: 16, interval: 1.0, aggro: 380, gold: 0.25, xp: 14, cost: 3.6, color: '#ff7a2a', fire: { radius: 84 } },
};
/** Chilled by a Frostbiter: this much slower on foot for this long. */
export const CHILL = Object.freeze({ mult: 0.72, seconds: 2 });
export const ZOMBIE_BY_ID = Object.keys(ZOMBIES);

/**
 * Boss variants. Waves 5, 15, 25... cycle the first three; every 10th wave brings one of the
 * big bosses (index 3+), each with a signature attack of its own and more health.
 */
export const BOSS_VARIANTS = [
  { name: 'Plaguelord', abilities: ['slam', 'summon'], tint: '#7a2a8a' },
  { name: 'Juggernaut', abilities: ['charge', 'slam'], tint: '#b02a3c' },
  { name: 'Spitter Queen', abilities: ['spit', 'summon'], tint: '#2a8a5a' },
  // big bosses (every 10th wave)
  { name: 'Gravedigger', abilities: ['burrow', 'summon'], tint: '#8a6a44', big: true, hp: 1.35, attack: 'Digs underground and bursts out under you' },
  { name: 'Inferno Titan', abilities: ['firering', 'slam'], tint: '#c2410c', big: true, hp: 1.4, attack: 'Throws rings of fire all around it' },
  { name: 'Bone Colossus', abilities: ['boulders', 'charge'], tint: '#bfb6a0', big: true, hp: 1.5, attack: 'Hurls boulders: get out of the red circles' },
  { name: 'Storm Howler', abilities: ['nova', 'howl'], tint: '#3b6fd8', big: true, hp: 1.45, attack: 'Shock nova: stand close to it or far away' },
];
export const BIG_BOSSES = BOSS_VARIANTS.map((v, i) => (v.big ? i : -1)).filter((i) => i >= 0);
export const BOSS_ABILITY = {
  slam: { cooldown: 6, windup: 1.0, radius: 120, dmg: 40, bDmg: 160 },
  summon: { cooldown: 14, count: 4 },
  charge: { cooldown: 7, duration: 0.8, speedMult: 4.2, dmg: 35, bDmg: 150 },
  spit: { cooldown: 2.6, speed: 340, dmg: 22, bDmg: 40, range: 520 },
  // signature attacks of the big bosses
  burrow: { cooldown: 9, dig: 0.9, under: 1.4, radius: 110, dmg: 45, bDmg: 140, min: 160 },
  firering: { cooldown: 5.5, count: 16, speed: 230, range: 420, dmg: 18, bDmg: 30 },
  boulders: { cooldown: 5, count: 3, delay: 1.3, radius: 72, dmg: 38, bDmg: 120, spread: 90, range: 560 },
  nova: { cooldown: 7, windup: 1.4, inner: 95, outer: 270, dmg: 42, bDmg: 60 },
  howl: { cooldown: 12, count: 5, type: 'runner' },
};
