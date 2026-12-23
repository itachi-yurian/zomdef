/**
 * Everything that pays XP in a match, in one place. A kill also pays everybody who fights on the same side, so
 * playing with friends is as good as playing alone; a boss is the work of the whole team and pays everybody in full.
 * What you gather pays by the piece, whatever the tool, and what you build pays once for every spot. Parts of a point
 * add up.
 */
export const XP = Object.freeze({
  match: 10000, // the most you can earn in one match by playing. Events, clan bonuses and challenges come on top.

  // zombies
  kill: 1.33, // times what the zombie is worth (`xp` in zombies.js), and more in later waves
  share: 0.35, // of that for every teammate...
  idle: 60, // ...who has touched the game in the last so many seconds
  boss: 1.25, // a boss pays all of it to every one of them, and this many times as much to whoever brings it down
  versus: { competitive: 2.1, brawl: 1.25 }, // times that in the modes where players fight each other as well
  wave: [8, 2], // for clearing a wave: this, and so much more for each wave
  waveVersus: 3, // times that in Versus

  // gathering and building
  piece: { wood: 0.1, stone: 0.15, iron: 0.5, gold: 2 },
  build: 0.1, // for a piece of material in a building or an upgrade, at least `buildLeast`
  buildLeast: 1,
  crate: 2, wreck: 3,

  // helping
  repair: 0.01, // for a point of health a building gets back
  heal: 0.1, // for a point of health a teammate gets back
  revive: 30, rescue: 25, // a friend back on their feet, a survivor brought home

  // other players (bots pay a part of it: see BOT_SKILLS)
  knockout: { competitive: 150, brawl: 100, bomb: 80 },
  turned: 25, // a player who had turned into a zombie
  again: 0.7, againLeast: 0.1, // beating the same player again pays this much of the time before
  round: { won: 60, lost: 30 }, plant: 30, defuse: 60, // Bomb
  // over quickly, worth less (nobody should let friends win fast matches for XP): seconds until it pays in full
  full: { competitive: 300, round: 30 },
});

/** XP for a zombie of a type worth `worth`, when the wave makes it hit `dmgMult` times as hard. */
export const zombieXp = (worth, dmgMult = 1, mode = 'coop') => worth * XP.kill * (XP.versus[mode] ?? 1) * (1 + (dmgMult - 1) * 0.5);
/** XP for clearing wave `n`. */
export const waveXp = (n, mode = 'coop') => (XP.wave[0] + XP.wave[1] * n) * (mode === 'competitive' ? XP.waveVersus : 1);
/** XP for building something that costs this much. */
export const buildXp = (cost) => Math.max(XP.buildLeast, Object.values(cost).reduce((a, n) => a + n, 0) * XP.build);
